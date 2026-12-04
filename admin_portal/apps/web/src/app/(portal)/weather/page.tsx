import { PageHeader } from "@/components/ui/PageHeader";
import { IntegrationPending } from "@/components/ui/states";

export default function Page() {
  return (
    <div className="space-y-4">
      <PageHeader title="Weather & Alerts" />
      <IntegrationPending title="Integration pending" description="No weather provider is configured on the backend." />
    </div>
  );
}
