import "server-only";
import { campaignDaily } from "./source";
import { metaWeekly } from "./live-meta";
import { lastCompleteWeek, previousWeek, formatWeekLabel, type WeekRange } from "./week";
import { kvGet, kvSet } from "./kv";
import {
  windsorConfigured,
  fetchGoogleKeywordsRange,
  fetchGoogleKeywordLiveLeadsRange,
} from "../adapters/windsor-rest";
import { NAME_TO_ACCT, MARKET } from "./real/build";
import type { AcctCode } from "./real/snapshot";
import type { CurrencyCode, Market } from "../domain/types";
import { MARKETS } from "../domain/accounts";

/**
 * Weekly Performance (last complete Mon–Sun vs the week before) for the AU / UK / NZ tabs.
 *
 *  • Google campaigns — aggregated from the daily warehouse (real per-day data, native currency).
 *  • Google keywords  — pulled live from Windsor for each week (keyword grain isn't in the daily
 *                       warehouse); cached per-week in app_kv. Google view only.
 *  • Meta campaigns   — pulled live for the exact weeks (`metaWeekly`); scoped to tracked funnels.
 *
 * Every row carries BOTH weeks (`cur`/`prev`) so the UI can show a week-over-week delta on each
 * tile and cell. "Live leads" is a Google-only conversion action (null on Meta rows).
 */

export type WChannel = "google" | "meta";

export interface WMetrics {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  /** Google only; null for Meta. */
  liveLeads: number | null;
}

export interface WeeklyRow {
  id: string;
  name: string;
  channel: WChannel;
  /** Google campaign type / Meta funnel / (keywords) owning campaign. */
  type: string;
  cur: WMetrics;
  prev: WMetrics;
}

export interface WeeklyMarketData {
  market: Market["code"];
  marketName: string;
  currency: CurrencyCode;
  campaigns: WeeklyRow[];
  /** Google keyword rows (empty off Google / when unavailable). */
  keywords: WeeklyRow[];
  metaAvailable: boolean;
}

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  prevLabel: string;
  markets: WeeklyMarketData[];
  metaBuiltAt: string | null;
  googleThrough: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
const emptyMetrics = (): WMetrics => ({ spend: 0, impressions: 0, clicks: 0, conversions: 0, liveLeads: 0 });

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

// ---- Google keywords (Windsor, cached per week) ------------------------------

const KW_KEY = "google-keywords-weekly";

interface KeywordsCache {
  weekStart: string;
  prevStart: string;
  builtAt: string;
  byMarket: Record<string, WeeklyRow[]>;
}

async function googleKeywordsWeekly(range: WeekRange, prev: WeekRange): Promise<Record<string, WeeklyRow[]>> {
  const cached = await kvGet<KeywordsCache | null>(KW_KEY, null);
  if (cached && cached.weekStart === range.start && cached.prevStart === prev.start) return cached.byMarket;
  if (!windsorConfigured()) return cached?.byMarket ?? {};

  const pulled = await withTimeout(
    Promise.all([
      fetchGoogleKeywordsRange(range.start, range.end),
      fetchGoogleKeywordsRange(prev.start, prev.end),
      fetchGoogleKeywordLiveLeadsRange(range.start, range.end),
      fetchGoogleKeywordLiveLeadsRange(prev.start, prev.end),
    ]),
    25_000
  ).catch(() => null);
  if (!pulled) return cached?.byMarket ?? {};

  const [curKw, prevKw, curLL, prevLL] = pulled;
  const llKey = (acct: string, campaign: string, kw: string) => `${acct}|${campaign}|${kw}`;
  const curLLMap = new Map<string, number>();
  for (const r of curLL) {
    const acct = NAME_TO_ACCT[r.account_name];
    if (!acct) continue;
    const k = llKey(acct, r.campaign ?? "", r.keyword_text ?? "");
    curLLMap.set(k, (curLLMap.get(k) ?? 0) + (Number(r.conversions) || 0));
  }
  const prevLLMap = new Map<string, number>();
  for (const r of prevLL) {
    const acct = NAME_TO_ACCT[r.account_name];
    if (!acct) continue;
    const k = llKey(acct, r.campaign ?? "", r.keyword_text ?? "");
    prevLLMap.set(k, (prevLLMap.get(k) ?? 0) + (Number(r.conversions) || 0));
  }

  const byKey = new Map<string, WeeklyRow & { _market: string }>();
  const ensure = (acct: AcctCode, campaign: string, kw: string, match: string): WeeklyRow & { _market: string } => {
    const market = MARKET[acct];
    const id = `${acct}|${campaign}|${kw}`;
    let row = byKey.get(id);
    if (!row) {
      row = {
        id,
        name: kw,
        channel: "google",
        type: campaign,
        cur: emptyMetrics(),
        prev: emptyMetrics(),
        _market: market,
      };
      byKey.set(id, row);
    }
    void match;
    return row;
  };

  for (const r of curKw) {
    const acct = NAME_TO_ACCT[r.account_name];
    if (!acct || !r.keyword_text) continue;
    const row = ensure(acct, r.campaign ?? "", r.keyword_text, r.keyword_match_type ?? "");
    row.cur.spend = round2(row.cur.spend + (Number(r.spend) || 0));
    row.cur.impressions += Number(r.impressions) || 0;
    row.cur.clicks += Number(r.clicks) || 0;
    row.cur.conversions += Number(r.conversions) || 0;
  }
  for (const r of prevKw) {
    const acct = NAME_TO_ACCT[r.account_name];
    if (!acct || !r.keyword_text) continue;
    const row = ensure(acct, r.campaign ?? "", r.keyword_text, r.keyword_match_type ?? "");
    row.prev.spend = round2(row.prev.spend + (Number(r.spend) || 0));
    row.prev.impressions += Number(r.impressions) || 0;
    row.prev.clicks += Number(r.clicks) || 0;
    row.prev.conversions += Number(r.conversions) || 0;
  }

  const byMarket: Record<string, WeeklyRow[]> = {};
  for (const row of byKey.values()) {
    const acct = row.id.split("|")[0];
    const campaign = row.type;
    row.cur.liveLeads = round1(curLLMap.get(llKey(acct, campaign, row.name)) ?? 0);
    row.prev.liveLeads = round1(prevLLMap.get(llKey(acct, campaign, row.name)) ?? 0);
    const m = row._market;
    const { _market, ...clean } = row;
    void _market;
    (byMarket[m] ??= []).push(clean);
  }
  for (const m of Object.keys(byMarket)) byMarket[m].sort((a, b) => b.cur.spend - a.cur.spend);

  const fresh: KeywordsCache = { weekStart: range.start, prevStart: prev.start, builtAt: new Date().toISOString(), byMarket };
  try {
    await kvSet(KW_KEY, fresh);
  } catch {
    // best-effort cache write
  }
  return byMarket;
}

/** Cron-friendly warmer for the weekly keyword cache. */
export async function refreshGoogleKeywordsWeekly(): Promise<void> {
  const range = lastCompleteWeek();
  await googleKeywordsWeekly(range, previousWeek(range));
}

// ---- report ------------------------------------------------------------------

export async function buildWeeklyReport(now: Date = new Date()): Promise<WeeklyReport> {
  const range = lastCompleteWeek(now);
  const prev = previousWeek(range);

  // ---- Google campaigns: aggregate the daily warehouse for both weeks ----
  const rows = campaignDaily();
  let googleThrough: string | null = null;
  // market -> campaignId -> { name, type, cur, prev }
  const gByMarket = new Map<string, Map<string, WeeklyRow>>();
  const bump = (m: WMetrics, r: (typeof rows)[number]) => {
    m.spend = round2(m.spend + r.spend);
    m.impressions += r.impressions;
    m.clicks += r.clicks;
    m.conversions += r.conversions;
    m.liveLeads = round1((m.liveLeads ?? 0) + (r.liveLeads ?? 0));
  };

  for (const r of rows) {
    if (r.channel !== "google_ads") continue;
    if (r.date > (googleThrough ?? "")) googleThrough = r.date;
    const inCur = r.date >= range.start && r.date <= range.end;
    const inPrev = r.date >= prev.start && r.date <= prev.end;
    if (!inCur && !inPrev) continue;
    let byCamp = gByMarket.get(r.market);
    if (!byCamp) gByMarket.set(r.market, (byCamp = new Map()));
    let c = byCamp.get(r.campaignId);
    if (!c) {
      byCamp.set(
        r.campaignId,
        (c = { id: r.campaignId, name: r.campaignName, channel: "google", type: r.campaignType, cur: emptyMetrics(), prev: emptyMetrics() })
      );
    }
    bump(inCur ? c.cur : c.prev, r);
  }

  // ---- Meta campaigns (real, both weeks) + Google keywords (Windsor, both weeks) ----
  const [meta, keywordsByMarket] = await Promise.all([metaWeekly(range, prev), googleKeywordsWeekly(range, prev)]);

  const metaByMarket = new Map<string, WeeklyRow[]>();
  if (meta) {
    for (const c of meta.campaigns) {
      const row: WeeklyRow = {
        id: c.id,
        name: c.name,
        channel: "meta",
        type: c.funnel,
        cur: { spend: round2(c.cur.spend), impressions: c.cur.impressions, clicks: c.cur.clicks, conversions: c.cur.conversions, liveLeads: null },
        prev: { spend: round2(c.prev.spend), impressions: c.prev.impressions, clicks: c.prev.clicks, conversions: c.prev.conversions, liveLeads: null },
      };
      (metaByMarket.get(c.market) ?? metaByMarket.set(c.market, []).get(c.market)!).push(row);
    }
  }

  const markets: WeeklyMarketData[] = MARKETS.map((m: Market) => {
    const google = [...(gByMarket.get(m.code)?.values() ?? [])];
    const metaRows = metaByMarket.get(m.code) ?? [];
    return {
      market: m.code,
      marketName: m.name,
      currency: m.currency,
      campaigns: [...google, ...metaRows].sort((a, b) => b.cur.spend - a.cur.spend),
      keywords: keywordsByMarket[m.code] ?? [],
      metaAvailable: meta !== null,
    };
  });

  return {
    weekStart: range.start,
    weekEnd: range.end,
    weekLabel: formatWeekLabel(range),
    prevLabel: formatWeekLabel(prev),
    markets,
    metaBuiltAt: meta?.builtAt ?? null,
    googleThrough,
  };
}
