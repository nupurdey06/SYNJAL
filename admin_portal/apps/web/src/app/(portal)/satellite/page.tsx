import { PageHeader } from "@/components/ui/PageHeader";
import { IntegrationPending } from "@/components/ui/states";

export default function Page() {
  return (
    <div className="space-y-4">
      <PageHeader title="Satellite Monitoring" />
      <IntegrationPending title="Integration pending" description="No satellite data service is connected. Observation records exist in the database but have no API yet." />
    </div>
  );
}
