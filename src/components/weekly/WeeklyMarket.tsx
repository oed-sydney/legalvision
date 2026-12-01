"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { computeDelta, formatInt, formatMoney, formatPercent, safeRatio } from "@/lib/metrics/format";
import type { MetricKey } from "@/lib/metrics/dictionary";
import type { CurrencyCode } from "@/lib/domain/types";
import { DeltaBadge } from "@/components/ui/DeltaBadge";
import type { WChannel, WMetrics, WeeklyRow, WeeklyMarketData } from "@/lib/data/weekly";

type Filter = "all" | WChannel;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "google", label: "Google" },
  { key: "meta", label: "Meta" },
];

type Kind = "money" | "int" | "pct";

interface Def {
  tile: string | null; // null = table column only (no KPI tile)
  col: string;
  key: MetricKey;
  kind: Kind;
  live?: boolean; // Google-only (Live Leads family)
  get: (m: WMetrics) => number | null;
}

const DEFS: Def[] = [
  { tile: "Total Spend", col: "Spend", key: "spend", kind: "money", get: (m) => m.spend },
  { tile: "Impressions", col: "Impr.", key: "impressions", kind: "int", get: (m) => m.impressions },
  { tile: "Clicks", col: "Clicks", key: "clicks", kind: "int", get: (m) => m.clicks },
  { tile: "CTR", col: "CTR", key: "ctr", kind: "pct", get: (m) => safeRatio(m.clicks, m.impressions) },
  { tile: null, col: "Conv.", key: "conversions", kind: "int", get: (m) => m.conversions },
  { tile: "Cost / Conversion", col: "Cost / Conv.", key: "cpl", kind: "money", get: (m) => safeRatio(m.spend, m.conversions) },
  { tile: "Live Leads", col: "Live Leads", key: "live_leads", kind: "int", live: true, get: (m) => m.liveLeads },
  { tile: "Cost / Live Lead", col: "Cost / Live Lead", key: "cpll", kind: "money", live: true, get: (m) => safeRatio(m.spend, m.liveLeads ?? 0) },
];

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

export function WeeklyMarket({ data, prevLabel }: { data: WeeklyMarketData; prevLabel: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const cur = data.currency;

  const rows = useMemo(
    () => (filter === "all" ? data.campaigns : data.campaigns.filter((c) => c.channel === filter)),
    [data.campaigns, filter]
  );
  const showLive = filter === "google"; // Live-lead metrics are Google-only
  const showKeywords = filter === "google";

  const totals = useMemo(() => ({ cur: sumMetrics(rows, "cur"), prev: sumMetrics(rows, "prev") }), [rows]);
  const metaMissing = !data.metaAvailable && filter !== "google";

  const tiles = DEFS.filter((d) => d.tile && (!d.live || showLive));

  return (
    <div>
      {/* channel toggle */}
      <div className="mb-2 inline-flex gap-1 rounded-xl border border-[var(--lv-border)] bg-canvas p-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              filter === f.key
                ? "bg-white text-primary shadow-[0_1px_2px_rgb(15_23_42_/_0.08)] ring-1 ring-[var(--lv-border)]"
                : "text-secondary hover:bg-white/60 hover:text-ink"
            )}
          >
            {f.label}
          </button>
        ))}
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
          return (
            <div
              key={d.col}
              className="rounded-[10px] border border-[var(--lv-border)] bg-card p-4 shadow-[0_1px_2px_rgb(15_23_42_/_0.06)]"
            >
              <div className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-secondary">{d.tile}</div>
              <div className="mt-1.5 text-[24px] font-bold leading-none tnum text-ink">{fmt(d.kind, v, cur)}</div>
              <div className="mt-2">
                <DeltaBadge delta={delta} />
              </div>
            </div>
          );
        })}
      </div>

      {/* campaigns */}
      <MetricsTable title="Campaigns" rows={rows} currency={cur} showLive={showLive} kind="campaign" topN={4} />

      {/* keywords (Google only) */}
      {showKeywords && (
        <MetricsTable title="Top Keywords" rows={data.keywords} currency={cur} showLive kind="keyword" topN={10} />
      )}
    </div>
  );
}

function MetricsTable({
  title,
  rows,
  currency,
  showLive,
  kind,
  topN,
}: {
  title: string;
  rows: WeeklyRow[];
  currency: CurrencyCode;
  showLive: boolean;
  kind: "campaign" | "keyword";
  topN: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const cols = DEFS.filter((d) => !d.live || showLive);
  const visible = showAll ? rows : rows.slice(0, topN);
  const hidden = rows.length - visible.length;

  return (
    <div className="mt-6">
      <div className="mb-2 text-[13px] font-semibold text-ink">{title}</div>
      <div className="overflow-x-auto lv-scroll rounded-[10px] border border-[var(--lv-border)] bg-card">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[var(--lv-border)] text-[11px] uppercase tracking-wide text-secondary">
              <th className="px-4 py-2.5 text-left font-medium">{kind === "keyword" ? "Keyword" : "Campaign"}</th>
              {cols.map((d) => (
                <th key={d.col} className="px-4 py-2.5 text-right font-medium">
                  {d.col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={`${r.channel}-${r.id}`} className="border-b border-[var(--lv-border)] last:border-0 align-top">
                <td className="px-4 py-2.5">
                  {kind === "keyword" ? (
                    <div>
                      <div className="font-medium text-ink">{r.name}</div>
                      <div className="text-[11px] text-muted">{r.type}</div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <ChannelBadge channel={r.channel} />
                      <span className="font-medium text-ink">{r.name}</span>
                    </div>
                  )}
                </td>
                {cols.map((d) => {
                  const v = d.get(r.cur);
                  const delta = computeDelta(d.key, v, d.get(r.prev));
                  return (
                    <td key={d.col} className="px-4 py-2.5 text-right">
                      <div className="tnum text-ink">{fmt(d.kind, v, currency)}</div>
                      <DeltaBadge delta={delta} className="justify-end text-[11px]" />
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
  const isG = channel === "google";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        isG
          ? "bg-[color-mix(in_srgb,var(--lv-primary)_12%,transparent)] text-primary"
          : "bg-[color-mix(in_srgb,var(--lv-purple)_14%,transparent)] text-[var(--lv-purple)]"
      )}
    >
      {isG ? "Google" : "Meta"}
    </span>
  );
}
