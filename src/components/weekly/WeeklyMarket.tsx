"use client";

import { useMemo, useState } from "react";
import {
  DollarSign,
  Eye,
  MousePointerClick,
  Percent,
  Target,
  UserCheck,
  Coins,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { computeDelta, formatInt, formatMoney, formatPercent, safeRatio, type Delta } from "@/lib/metrics/format";
import type { MetricKey } from "@/lib/metrics/dictionary";
import type { CurrencyCode } from "@/lib/domain/types";
import type { WChannel, WMetrics, WeeklyRow, WeeklyMarketData } from "@/lib/data/weekly";

type Filter = "all" | WChannel;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "google", label: "Google" },
  { key: "meta", label: "Meta" },
];

const CHANNEL_COLOR: Record<WChannel, string> = { google: "#2563eb", meta: "#7c3aed" };
const MARKET_ACCENT: Record<string, string> = { AU: "#2563eb", UK: "#7c3aed", NZ: "#0d9488" };

type Kind = "money" | "int" | "pct";

interface Def {
  tile: string | null;
  col: string;
  key: MetricKey;
  kind: Kind;
  live?: boolean;
  accent: string;
  Icon: LucideIcon;
  get: (m: WMetrics) => number | null;
}

const DEFS: Def[] = [
  { tile: "Total Spend", col: "Spend", key: "spend", kind: "money", accent: "#4f46e5", Icon: DollarSign, get: (m) => m.spend },
  { tile: "Impressions", col: "Impr.", key: "impressions", kind: "int", accent: "#0284c7", Icon: Eye, get: (m) => m.impressions },
  { tile: "Clicks", col: "Clicks", key: "clicks", kind: "int", accent: "#0891b2", Icon: MousePointerClick, get: (m) => m.clicks },
  { tile: "CTR", col: "CTR", key: "ctr", kind: "pct", accent: "#7c3aed", Icon: Percent, get: (m) => safeRatio(m.clicks, m.impressions) },
  { tile: null, col: "Conv.", key: "conversions", kind: "int", accent: "#0d9488", Icon: Target, get: (m) => m.conversions },
  { tile: "Cost / Conversion", col: "Cost / Conv.", key: "cpl", kind: "money", accent: "#b45309", Icon: Target, get: (m) => safeRatio(m.spend, m.conversions) },
  { tile: "Live Leads", col: "Live Leads", key: "live_leads", kind: "int", live: true, accent: "#059669", Icon: UserCheck, get: (m) => m.liveLeads },
  { tile: "Cost / Live Lead", col: "Cost / Live Lead", key: "cpll", kind: "money", live: true, accent: "#e11d48", Icon: Coins, get: (m) => safeRatio(m.spend, m.liveLeads ?? 0) },
];

const tint = (hex: string, pct: number) => `color-mix(in srgb, ${hex} ${pct}%, white)`;

function fmt(kind: Kind, v: number | null, currency: CurrencyCode): string {
  return kind === "money" ? formatMoney(v, currency) : kind === "int" ? formatInt(v) : formatPercent(v);
}

function sumMetrics(rows: WeeklyRow[], side: "cur" | "prev"): WMetrics {
  return rows.reduce<WMetrics>(
    (a, r) => {
      const m = r[side];
      a.spend += m.spend;
      a.impressions += m.impressions;
      a.clicks += m.clicks;
      a.conversions += m.conversions;
      a.liveLeads = (a.liveLeads ?? 0) + (m.liveLeads ?? 0);
      return a;
    },
    { spend: 0, impressions: 0, clicks: 0, conversions: 0, liveLeads: 0 }
  );
}

const TONE: Record<Delta["tone"], { fg: string; bg: string }> = {
  good: { fg: "var(--lv-success)", bg: "#16a34a" },
  bad: { fg: "var(--lv-danger)", bg: "#dc2626" },
  neutral: { fg: "var(--lv-secondary)", bg: "#64748b" },
};

function DeltaPill({ delta, className }: { delta: Delta | null; className?: string }) {
  if (!delta) return <span className={cn("text-[11px] text-muted", className)}>—</span>;
  const { fg, bg } = TONE[delta.tone];
  const Icon = delta.abs === 0 ? Minus : delta.abs > 0 ? ArrowUpRight : ArrowDownRight;
  const label = delta.pct === null ? "n/a" : `${delta.pct > 0 ? "+" : ""}${(delta.pct * 100).toFixed(1)}%`;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tnum", className)}
      style={{ color: fg, background: tint(bg, 13) }}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}

export function WeeklyMarket({ data, prevLabel }: { data: WeeklyMarketData; prevLabel: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const cur = data.currency;
  const accent = MARKET_ACCENT[data.market] ?? "#2563eb";

  const rows = useMemo(
    () => (filter === "all" ? data.campaigns : data.campaigns.filter((c) => c.channel === filter)),
    [data.campaigns, filter]
  );
  const showLive = filter === "google";
  const showKeywords = filter === "google";

  const totals = useMemo(() => ({ cur: sumMetrics(rows, "cur"), prev: sumMetrics(rows, "prev") }), [rows]);
  const metaMissing = !data.metaAvailable && filter !== "google";
  const tiles = DEFS.filter((d) => d.tile && (!d.live || showLive));

  // channel split (All view)
  const split = useMemo(() => {
    const g = data.campaigns.filter((c) => c.channel === "google").reduce((s, c) => s + c.cur.spend, 0);
    const m = data.campaigns.filter((c) => c.channel === "meta").reduce((s, c) => s + c.cur.spend, 0);
    return { g, m, total: g + m };
  }, [data.campaigns]);

  return (
    <div>
      {/* channel toggle */}
      <div className="mb-2 inline-flex gap-1 rounded-xl border border-[var(--lv-border)] bg-canvas p-1">
        {FILTERS.map((f) => {
          const on = filter === f.key;
          return (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              aria-pressed={on}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
                on ? "bg-white shadow-[0_1px_2px_rgb(15_23_42_/_0.08)] ring-1 ring-[var(--lv-border)]" : "text-secondary hover:bg-white/60 hover:text-ink"
              )}
              style={on ? { color: accent } : undefined}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      <p className="mb-4 text-[12px] text-muted">vs previous week · {prevLabel}</p>

      {metaMissing && (
        <p className="mb-4 rounded-lg border border-[var(--lv-border)] bg-canvas px-3 py-2 text-[12px] text-secondary">
          Live Meta data for this week is temporarily unavailable — figures show Google only. It refreshes on the next sync.
        </p>
      )}

      {/* metric tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {tiles.map((d) => {
          const v = d.get(totals.cur);
          const delta = computeDelta(d.key, v, d.get(totals.prev));
          const Icon = d.Icon;
          return (
            <div
              key={d.col}
              className="rounded-xl border p-4"
              style={{ borderColor: tint(d.accent, 32), background: tint(d.accent, 5) }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-lg"
                  style={{ background: tint(d.accent, 16), color: d.accent }}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-secondary">{d.tile}</span>
              </div>
              <div className="mt-3 text-[27px] font-bold leading-none tnum text-ink">{fmt(d.kind, v, cur)}</div>
              <div className="mt-2.5">
                <DeltaPill delta={delta} />
              </div>
            </div>
          );
        })}
      </div>

      {/* channel split bar (All) */}
      {filter === "all" && split.total > 0 && (
        <div className="mt-4 rounded-xl border border-[var(--lv-border)] bg-card p-4">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="font-semibold text-ink">Spend by channel</span>
            <span className="tnum text-muted">{formatMoney(split.total, cur)}</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-canvas">
            <div style={{ width: `${(split.g / split.total) * 100}%`, background: CHANNEL_COLOR.google }} />
            <div style={{ width: `${(split.m / split.total) * 100}%`, background: CHANNEL_COLOR.meta }} />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
            <SplitLegend color={CHANNEL_COLOR.google} label="Google" value={formatMoney(split.g, cur)} pct={(split.g / split.total) * 100} />
            <SplitLegend color={CHANNEL_COLOR.meta} label="Meta" value={formatMoney(split.m, cur)} pct={(split.m / split.total) * 100} />
          </div>
        </div>
      )}

      {/* campaigns */}
      <MetricsTable title="Campaigns" rows={rows} currency={cur} showLive={showLive} kind="campaign" topN={4} accent={accent} />

      {/* keywords (Google only) */}
      {showKeywords && (
        <MetricsTable title="Top Keywords" rows={data.keywords} currency={cur} showLive kind="keyword" topN={10} accent={accent} />
      )}
    </div>
  );
}

function SplitLegend({ color, label, value, pct }: { color: string; label: string; value: string; pct: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      <span className="font-medium text-ink">{label}</span>
      <span className="tnum text-secondary">{value}</span>
      <span className="tnum text-muted">· {pct.toFixed(0)}%</span>
    </span>
  );
}

function MetricsTable({
  title,
  rows,
  currency,
  showLive,
  kind,
  topN,
  accent,
}: {
  title: string;
  rows: WeeklyRow[];
  currency: CurrencyCode;
  showLive: boolean;
  kind: "campaign" | "keyword";
  topN: number;
  accent: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const cols = DEFS.filter((d) => !d.live || showLive);
  const visible = showAll ? rows : rows.slice(0, topN);
  const hidden = rows.length - visible.length;
  const maxSpend = Math.max(1, ...rows.map((r) => r.cur.spend));

  return (
    <div className="mt-6">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="h-4 w-1 rounded-full" style={{ background: accent }} />
        <span className="text-[14px] font-semibold text-ink">{title}</span>
      </div>
      <div className="overflow-x-auto lv-scroll rounded-xl border border-[var(--lv-border)] bg-card">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[var(--lv-border)] bg-canvas/60 text-[11px] uppercase tracking-wide text-secondary">
              <th className="px-4 py-2.5 text-left font-semibold">{kind === "keyword" ? "Keyword" : "Campaign"}</th>
              {cols.map((d) => (
                <th key={d.col} className="px-4 py-2.5 text-right font-semibold">
                  {d.col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr
                key={`${r.channel}-${r.id}`}
                className={cn("border-b border-[var(--lv-border)] align-top last:border-0", i % 2 ? "bg-canvas/30" : "")}
              >
                <td className="px-4 py-2.5" style={{ minWidth: 220 }}>
                  <div className="flex items-center gap-2">
                    <ChannelBadge channel={r.channel} />
                    <span className="truncate font-medium text-ink">{r.name}</span>
                  </div>
                  {kind === "keyword" && <div className="mt-0.5 pl-1 text-[11px] text-muted">{r.type}</div>}
                  <div className="mt-1.5 h-1 w-full max-w-[160px] overflow-hidden rounded-full bg-canvas">
                    <div style={{ width: `${(r.cur.spend / maxSpend) * 100}%`, background: CHANNEL_COLOR[r.channel] }} className="h-full rounded-full" />
                  </div>
                </td>
                {cols.map((d) => {
                  const v = d.get(r.cur);
                  const delta = computeDelta(d.key, v, d.get(r.prev));
                  return (
                    <td key={d.col} className="px-4 py-2.5 text-right">
                      <div className="font-semibold tnum text-ink">{fmt(d.kind, v, currency)}</div>
                      <div className="mt-1 flex justify-end">
                        <DeltaPill delta={delta} />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={cols.length + 1} className="px-4 py-6 text-center text-[13px] text-muted">
                  {kind === "keyword" ? "No keyword data for this week." : "No campaigns spent in this market last week."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {hidden > 0 && !showAll && (
        <button
          onClick={() => setShowAll(true)}
          className="mt-3 rounded-md border border-[var(--lv-border)] px-3 py-1.5 text-[13px] font-medium text-secondary hover:bg-canvas"
        >
          Show all {rows.length} {kind === "keyword" ? "keywords" : "campaigns"}
        </button>
      )}
      {showAll && rows.length > topN && (
        <button
          onClick={() => setShowAll(false)}
          className="mt-3 rounded-md border border-[var(--lv-border)] px-3 py-1.5 text-[13px] font-medium text-secondary hover:bg-canvas"
        >
          Show top {topN}
        </button>
      )}
    </div>
  );
}

function ChannelBadge({ channel }: { channel: WChannel }) {
  const color = CHANNEL_COLOR[channel];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
      style={{ color, background: tint(color, 14) }}
    >
      {channel === "google" ? "Google" : "Meta"}
    </span>
  );
}
