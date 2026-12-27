"use client";

import { addLoanDocument } from "@/lib/actions/money";
import { useAct } from "./forms/kit";
import { FileChip, Upload } from "./forms/upload";
import { RecordMenu } from "./record-menu";

export function LoanDocs({
  loanId,
  docs,
}: {
  loanId: string;
  docs: { id: string; path: string; name: string }[];
}) {
  const { act } = useAct();

  return (
    <div className="space-y-2 px-5 pb-5">
      {docs.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-2">
          <FileChip path={d.path} name={d.name} />
          <RecordMenu name={d.name} del={{ t: "doc", id: d.id }} />
        </div>
      ))}
      <Upload label="Add a document" onDone={(u) => act(() => addLoanDocument(loanId, u))} />
    </div>
  );
}
