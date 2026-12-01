import { PageHeader } from "@/components/ui/PageHeader";
import { PanelTabs } from "@/components/ui/PanelTabs";
import { WeeklyMarket } from "@/components/weekly/WeeklyMarket";
import { hydrateLiveData } from "@/lib/data/source";
import { buildWeeklyReport } from "@/lib/data/weekly";

export const dynamic = "force-dynamic";
// Cold cache does live Windsor keyword + Meta pulls for two weeks; give it headroom.
export const maxDuration = 60;

export default async function WeeklyPage() {
  await hydrateLiveData();
  const report = await buildWeeklyReport();

  return (
    <div>
      <PageHeader title="Weekly Performance" subtitle={report.weekLabel} />
      <PanelTabs
        tabs={report.markets.map((m) => ({
          key: m.market,
          label: m.marketName,
          panel: <WeeklyMarket data={m} prevLabel={report.prevLabel} />,
        }))}
      />
    </div>
  );
}
