"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatInt, formatMoney, formatPercent, safeRatio } from "@/lib/metrics/format";
import type { WChannel, WeeklyMarketData } from "@/lib/data/weekly";

type Filter = "all" | WChannel;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "google", label: "Google" },
  { key: "meta", label: "Meta" },
];

const TOP_N = 4;

export function WeeklyMarket({ data }: { data: WeeklyMarketData }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const cur = data.currency;

  const rows = useMemo(
    () => (filter === "all" ? data.campaigns : data.campaigns.filter((c) => c.channel === filter)),
    [data.campaigns, filter]
  );
  // Live-lead metrics are Google-only — show them solely on the Google view.
  const showLive = filter === "google";

  const totals = useMemo(() => {
    const t = rows.reduce(
      (a, c) => {
        a.spend += c.spend;
        a.impressions += c.impressions;
        a.clicks += c.clicks;
        a.conversions += c.conversions;
        a.liveLeads += c.liveLeads ?? 0;
        return a;
      },
      { spend: 0, impressions: 0, clicks: 0, conversions: 0, liveLeads: 0 }
    );
    return t;
  }, [rows]);

  const visible = showAll ? rows : rows.slice(0, TOP_N);
  const hiddenCount = rows.length - visible.length;

  const tiles: { label: string; value: string }[] = [
    { label: "Total Spend", value: formatMoney(totals.spend, cur) },
    { label: "Impressions", value: formatInt(totals.impressions) },
    { label: "Clicks", value: formatInt(totals.clicks) },
    { label: "CTR", value: formatPercent(safeRatio(totals.clicks, totals.impressions)) },
    { label: "Cost / Conversion", value: formatMoney(safeRatio(totals.spend, totals.conversions), cur) },
  ];
  if (showLive) {
    tiles.push(
      { label: "Live Leads", value: formatInt(totals.liveLeads) },
      { label: "Cost / Live Lead", value: formatMoney(safeRatio(totals.spend, totals.liveLeads), cur) }
    );
  }

  const metaMissing = !data.metaAvailable && filter !== "google";

  return (
    <div>
      {/* channel toggle */}
      <div className="mb-4 inline-flex gap-1 rounded-xl border border-[var(--lv-border)] bg-canvas p-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => {
              setFilter(f.key);
              setShowAll(false);
            }}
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

      {metaMissing && (
        <p className="mb-4 rounded-lg border border-[var(--lv-border)] bg-canvas px-3 py-2 text-[12px] text-secondary">
          Live Meta data for this week is temporarily unavailable — figures show Google only. It refreshes on the next sync.
        </p>
      )}

      {/* metric tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="rounded-[10px] border border-[var(--lv-border)] bg-card p-4 shadow-[0_1px_2px_rgb(15_23_42_/_0.06)]"
          >
            <div className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-secondary">{t.label}</div>
            <div className="mt-1.5 text-[24px] font-bold leading-none tnum text-ink">{t.value}</div>
          </div>
        ))}
      </div>

      {/* campaign table */}
      <div className="mt-6 overflow-x-auto lv-scroll rounded-[10px] border border-[var(--lv-border)] bg-card">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[var(--lv-border)] text-[11px] uppercase tracking-wide text-secondary">
              <th className="px-4 py-2.5 text-left font-medium">Campaign</th>
              <Th>Spend</Th>
              <Th>Impr.</Th>
              <Th>Clicks</Th>
              <Th>CTR</Th>
              <Th>Conv.</Th>
              <Th>Cost / Conv.</Th>
              {showLive && <Th>Live Leads</Th>}
              {showLive && <Th>Cost / Live Lead</Th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <tr key={`${c.channel}-${c.id}`} className="border-b border-[var(--lv-border)] last:border-0">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <ChannelBadge channel={c.channel} />
                    <span className="font-medium text-ink">{c.name}</span>
                  </div>
                </td>
                <Td>{formatMoney(c.spend, cur)}</Td>
                <Td>{formatInt(c.impressions)}</Td>
                <Td>{formatInt(c.clicks)}</Td>
                <Td>{formatPercent(safeRatio(c.clicks, c.impressions))}</Td>
                <Td>{formatInt(c.conversions)}</Td>
                <Td>{formatMoney(safeRatio(c.spend, c.conversions), cur)}</Td>
                {showLive && <Td>{formatInt(c.liveLeads)}</Td>}
                {showLive && <Td>{formatMoney(safeRatio(c.spend, c.liveLeads ?? 0), cur)}</Td>}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={showLive ? 9 : 7} className="px-4 py-6 text-center text-[13px] text-muted">
                  No campaigns spent in this market last week.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {hiddenCount > 0 && !showAll && (
        <button
          onClick={() => setShowAll(true)}
          className="mt-3 rounded-md border border-[var(--lv-border)] px-3 py-1.5 text-[13px] font-medium text-secondary hover:bg-canvas"
        >
          Show all {rows.length} campaigns
        </button>
      )}
      {showAll && rows.length > TOP_N && (
        <button
          onClick={() => setShowAll(false)}
          className="mt-3 rounded-md border border-[var(--lv-border)] px-3 py-1.5 text-[13px] font-medium text-secondary hover:bg-canvas"
        >
          Show top {TOP_N}
        </button>
      )}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-4 py-2.5 text-right font-medium">{children}</th>;
}
function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-2.5 text-right tnum text-secondary">{children}</td>;
}

function ChannelBadge({ channel }: { channel: WChannel }) {
  const isG = channel === "google";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        isG ? "bg-[color-mix(in_srgb,var(--lv-primary)_12%,transparent)] text-primary" : "bg-[color-mix(in_srgb,var(--lv-purple)_14%,transparent)] text-[var(--lv-purple)]"
      )}
    >
      {isG ? "Google" : "Meta"}
    </span>
  );
}
