import { PageHeader } from "@/components/ui/PageHeader";
import { PanelTabs } from "@/components/ui/PanelTabs";
import { WeeklyMarket } from "@/components/weekly/WeeklyMarket";
import { hydrateLiveData } from "@/lib/data/source";
import { buildWeeklyReport } from "@/lib/data/weekly";

export const dynamic = "force-dynamic";

export default async function WeeklyPage() {
  await hydrateLiveData();
  const report = await buildWeeklyReport();

  return (
    <div>
      <PageHeader
        title="Weekly Performance"
        subtitle={`${report.weekLabel} · last complete Monday to Sunday`}
      />
      <PanelTabs
        tabs={report.markets.map((m) => ({
          key: m.market,
          label: m.marketName,
          panel: <WeeklyMarket data={m} />,
        }))}
      />
    </div>
  );
}
