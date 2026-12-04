import { PageHeader } from "@/components/ui/PageHeader";
import { IntegrationPending } from "@/components/ui/states";

export default function Page() {
  return (
    <div className="space-y-4">
      <PageHeader title="Crop Intelligence" />
      <IntegrationPending title="Integration pending" description="No crop-intelligence data source is connected. Nothing is shown rather than invented values." />
    </div>
  );
}
