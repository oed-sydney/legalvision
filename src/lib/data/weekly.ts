import "server-only";
import { campaignDaily } from "./source";
import { metaWeekly } from "./live-meta";
import { lastCompleteWeek, formatWeekLabel, type WeekRange } from "./week";
import type { CurrencyCode, Market } from "../domain/types";
import { MARKETS } from "../domain/accounts";

/**
 * Weekly Performance (last complete Mon–Sun) data for the AU / UK / NZ tabs.
 *
 *  • Google — aggregated from the daily warehouse (real per-day data, native currency).
 *  • Meta   — pulled live for the exact week (`metaWeekly`); the warehouse's Meta rows are the
 *             distributed snapshot and can't give a true single week. Scoped to tracked funnels.
 *
 * "Live leads" is a Google-only conversion action, so Meta rows carry null for it (the UI drops
 * those tiles/columns off Google views). Totals are derived client-side from `campaigns` so the
 * channel toggle (Google / Meta / All) can recompute without a round-trip.
 */

export type WChannel = "google" | "meta";

export interface WeeklyCampaignRow {
  id: string;
  name: string;
  channel: WChannel;
  /** Google campaign type, or Meta funnel. */
  type: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  /** Google only; null for Meta. */
  liveLeads: number | null;
}

export interface WeeklyMarketData {
  market: Market["code"];
  marketName: string;
  currency: CurrencyCode;
  campaigns: WeeklyCampaignRow[];
  /** false when the live Meta pull was unavailable for this week. */
  metaAvailable: boolean;
}

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  markets: WeeklyMarketData[];
  metaBuiltAt: string | null;
  /** Latest Google day present in the warehouse (freshness note). */
  googleThrough: string | null;
}

interface Agg {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  liveLeads: number;
}
const emptyAgg = (): Agg => ({ spend: 0, impressions: 0, clicks: 0, conversions: 0, liveLeads: 0 });

export async function buildWeeklyReport(now: Date = new Date()): Promise<WeeklyReport> {
  const range: WeekRange = lastCompleteWeek(now);

  // ---- Google: aggregate the daily warehouse for the week, per market × campaign ----
  const rows = campaignDaily();
  let googleThrough: string | null = null;
  const gByMarket = new Map<string, Map<string, { name: string; type: string; agg: Agg }>>();

  for (const r of rows) {
    if (r.channel !== "google_ads") continue;
    if (r.date > (googleThrough ?? "")) googleThrough = r.date;
    if (r.date < range.start || r.date > range.end) continue;
    let byCamp = gByMarket.get(r.market);
    if (!byCamp) gByMarket.set(r.market, (byCamp = new Map()));
    let c = byCamp.get(r.campaignId);
    if (!c) byCamp.set(r.campaignId, (c = { name: r.campaignName, type: r.campaignType, agg: emptyAgg() }));
    c.agg.spend += r.spend;
    c.agg.impressions += r.impressions;
    c.agg.clicks += r.clicks;
    c.agg.conversions += r.conversions;
    c.agg.liveLeads += r.liveLeads ?? 0;
  }

  // ---- Meta: real last-week pull (may be unavailable) ----
  const meta = await metaWeekly(range);
  const metaByMarket = new Map<string, WeeklyCampaignRow[]>();
  if (meta) {
    for (const c of meta.campaigns) {
      const list = metaByMarket.get(c.market) ?? [];
      list.push({
        id: c.id,
        name: c.name,
        channel: "meta",
        type: c.funnel,
        spend: round2(c.spend),
        impressions: c.impressions,
        clicks: c.clicks,
        conversions: c.conversions,
        liveLeads: null,
      });
      metaByMarket.set(c.market, list);
    }
  }

  const markets: WeeklyMarketData[] = MARKETS.map((m) => {
    const google: WeeklyCampaignRow[] = [...(gByMarket.get(m.code)?.entries() ?? [])].map(([id, c]) => ({
      id,
      name: c.name,
      channel: "google",
      type: c.type,
      spend: round2(c.agg.spend),
      impressions: Math.round(c.agg.impressions),
      clicks: Math.round(c.agg.clicks),
      conversions: round2(c.agg.conversions),
      liveLeads: round1(c.agg.liveLeads),
    }));
    const metaRows = metaByMarket.get(m.code) ?? [];
    return {
      market: m.code,
      marketName: m.name,
      currency: m.currency,
      campaigns: [...google, ...metaRows].sort((a, b) => b.spend - a.spend),
      metaAvailable: meta !== null,
    };
  });

  return {
    weekStart: range.start,
    weekEnd: range.end,
    weekLabel: formatWeekLabel(range),
    markets,
    metaBuiltAt: meta?.builtAt ?? null,
    googleThrough,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
