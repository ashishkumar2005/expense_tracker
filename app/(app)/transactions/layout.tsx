import { PageHead } from "@/components/ui/bits";
import { OpenButton } from "@/components/forms/host";
import { Tabs } from "@/components/tabs";

export default function L({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHead title="Transactions">
        <OpenButton variant="outline" req={{ kind: "txn", type: "income" }}>
          Add income
        </OpenButton>
        <OpenButton req={{ kind: "txn", type: "expense" }}>Add expense</OpenButton>
      </PageHead>
      <Tabs
        items={[
          ["/transactions", "History"],
          ["/transactions/scheduled", "Scheduled"],
        ]}
      />
      {children}
    </>
  );
}
