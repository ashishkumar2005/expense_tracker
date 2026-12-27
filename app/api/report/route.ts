import { csv, download } from "@/lib/http";
import { reportPdf } from "@/lib/pdf";
import { buildReport, txnRows } from "@/lib/report";
import { reportXlsx } from "@/lib/xlsx";

export const maxDuration = 60;

export async function GET(request: Request) {
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const only = sp.only === "insights";
  const r = await buildReport(only ? { ...sp, insights: "1" } : sp);
  const bytes = (b: Buffer) => new Uint8Array(b);
  if (only)
    return download(
      bytes(await reportPdf(r, "insights")),
      "application/pdf",
      `insights-${r.to}.pdf`,
    );

  if (sp.format === "xlsx")
    return download(
      bytes(await reportXlsx(r)),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      `${r.slug}.xlsx`,
    );

  if (sp.format === "csv")
    return download(
      csv([
        [r.title],
        ["Period", r.period],
        ...(r.labels.length ? [["Filters", r.labels.join(", ")]] : []),
        ["Total income", r.totals.income],
        ["Total expenses", r.totals.expense],
        ["Net savings", r.totals.net],
        [],
        ["Category", "Spent"],
        ...r.categories.map((c) => [c.name, c.value]),
        [],
        ...txnRows(r.transactions),
      ]),
      "text/csv; charset=utf-8",
      `${r.slug}.csv`,
    );

  return download(bytes(await reportPdf(r)), "application/pdf", `${r.slug}.pdf`);
}
