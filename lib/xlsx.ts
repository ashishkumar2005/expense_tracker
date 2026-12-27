import "server-only";
import writeXlsxFile from "write-excel-file/node";
import { APP_NAME } from "./config";
import type { Report } from "./report";
import { txnRows } from "./report";

const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';

type Cell = {
  value?: string | number | Date;
  type?: unknown;
  format?: string;
  fontWeight?: "bold";
  backgroundColor?: string;
  align?: "right";
} | null;

const t = (value: string | null, bold = false): Cell =>
  value ? { value, type: String, ...(bold ? { fontWeight: "bold" as const } : {}) } : null;

const m = (value: number): Cell => ({
  value,
  type: Number,
  format: value < 0 ? '"-₹"#,##0.00;"-₹"#,##0.00' : INR,
});

const h = (x: string[]): Cell[] =>
  x.map((value) => ({ value, type: String, fontWeight: "bold", backgroundColor: "#e8edfd" }));

const d = (iso: string): Cell => ({
  value: new Date(iso + "T00:00:00Z"),
  type: Date,
  format: "dd mmm yyyy",
});

export async function reportXlsx(r: Report): Promise<Buffer> {
  const T = r.totals;
  const sheets: { sheet: string; data: Cell[][]; columns: { width: number }[] }[] = [];
  const add = (sheet: string, data: Cell[][], w: number[]) =>
    sheets.push({ sheet, data, columns: w.map((width) => ({ width })) });
  add(
    "Summary",
    [
      [t(`${APP_NAME}: ${r.title}`, true)],
      [t(r.period + (r.labels.length ? ` (${r.labels.join(", ")})` : ""))],
      [],
      h(["", "This period", "Earlier period"]),
      ...(
        [
          ["Total income", T.income, r.prev.income],
          ["Total expenses", T.expense, r.prev.expense],
          ["Net savings", T.net, r.prev.net],
          ["Personal spending", T.personal, r.prev.personal],
          ["Family spending", T.family, r.prev.family],
          ["Moved to savings goals", T.saved, r.prev.saved],
          ["Loan principal repaid", T.principalPaid, r.prev.principalPaid],
        ] as const
      ).map(([k, a, b]) => [t(k), m(a), m(b)]),
      ...(r.position
        ? [
            [],
            h(["Position", "Amount"]),
            ...(
              [
                ["Available cash", r.position.cash],
                ["Savings", r.position.savings],
                ["Owed to you", r.position.receivable],
                ["Total assets", r.position.assets],
                ["Total liabilities", r.position.liabilities],
                ["Net worth", r.position.netWorth],
              ] as const
            ).map(([k, a]) => [t(k), m(a)]),
          ]
        : []),
    ],
    [30, 20, 20],
  );

  add(
    "Categories",
    [
      h(["Category", "Spent", "Earlier period"]),
      ...r.categories.map((c) => [t(c.name), m(c.value), m(c.prev)]),
    ],
    [28, 18, 18],
  );

  add(
    r.type === "yearly" ? "Months" : "Periods",
    [
      h(["Period", "Income", "Expenses", "Net"]),
      ...r.series.map((x) => [
        t(x.label),
        m(x.income),
        m(x.expense),
        m(Math.round((x.income - x.expense) * 100) / 100),
      ]),
    ],
    [16, 18, 18, 18],
  );

  if (r.budgets.length)
    add(
      "Budgets",
      [
        h(["Budget", "Group", "Limit", "Spent", "Left"]),
        ...r.budgets.map((b) => [t(b.name), t(b.scope), m(b.amount), m(b.spent), m(b.left)]),
      ],
      [28, 12, 18, 18, 18],
    );

  if (r.worth.length)
    add(
      "Net worth",
      [
        h(["Month", "Net worth", "Health score"]),
        ...r.worth.map((x) => [
          d(x.month),
          m(x.netWorth),
          x.score == null ? null : { value: x.score, type: Number },
        ]),
      ],
      [16, 20, 14],
    );

  if (r.loans.length)
    add(
      "Loans",
      [
        h(["Loan", "With", "Direction", "Original", "Outstanding", "Interest rate %", "Started"]),
        ...r.loans.map((l) => [
          t(l.title),
          t(l.counterparty),
          t(l.direction === "given" ? "Given" : "Taken"),
          m(l.principal),
          m(l.st.outstanding),
          l.interest_rate == null ? null : { value: l.interest_rate, type: Number },
          d(l.start_date),
        ]),
      ],
      [26, 22, 12, 18, 18, 15, 14],
    );

  if (r.repayments.length)
    add(
      "Repayments",
      [
        h(["Date", "Loan", "Direction", "Principal", "Interest", "Charges", "Total"]),
        ...r.repayments.map((x) => [
          d(x.paid_on),
          t(x.loan),
          t(x.direction === "given" ? "Received" : "Paid"),
          m(x.principal_component),
          m(x.interest_component),
          m(x.charges_component),
          m(x.amount),
        ]),
      ],
      [14, 26, 12, 16, 16, 16, 16],
    );

  if (r.insights.length)
    add(
      "Insights",
      [
        h(["Insight"]),
        ...r.insights.map((x) => [t(x)]),
        [t("Estimates from your own records. Educational guidance, not professional advice.")],
      ],
      [130],
    );

  const [head, ...body] = txnRows(r.transactions);
  add(
    "Transactions",
    [
      h(head as string[]),
      ...body.map((row) =>
        row.map((c, i) => (i === 0 ? d(c as string) : typeof c === "number" ? m(c) : t(c))),
      ),
    ],
    [14, 34, 18, 22, 16, 16, 16, 12, 16, 18, 34, 10, 20],
  );

  return (await writeXlsxFile(sheets as never).toBuffer()) as Buffer;
}
