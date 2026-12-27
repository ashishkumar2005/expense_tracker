import "server-only";
import path from "node:path";
import PDF from "pdfkit";
import { APP_NAME, APP_TAGLINE } from "./config";
import { formatDate, formatMonth, todayIST } from "./finance/dates";
import { inr } from "./finance/money";
import type { Account } from "./finance/khata";
import { formatTime } from "./people";
import type { TxnRow } from "./data";
import type { Category, Fund, Loan, Repayment } from "./finance/types";
import type { Report } from "./report";

const INK = "#1b1e2e";
const SOFT = "#5b6176";
const LINE = "#e3e5ec";
const BRAND = "#4355c7";
const BLUE = "#5cc98a";
const ORANGE = "#e2645e";
const L = 44;
const W = 595.28 - 88;
const BOTTOM = 780;
const font = (n: string) => path.join(process.cwd(), "assets", "fonts", n);

class Sheet {
  d = new PDF({
    size: "A4",
    margin: 0,
    bufferPages: true,
    info: { Title: APP_NAME, Producer: APP_NAME },
  });
  y = 44;
  constructor() {
    this.d
      .registerFont("r", font("Inter-Regular.otf"))
      .registerFont("b", font("Inter-SemiBold.otf"))
      .registerFont("hr", font("Devanagari-400Regular.ttf"))
      .registerFont("hb", font("Devanagari-600SemiBold.ttf"));
  }
  text(
    s: string,
    x: number,
    y: number,
    o: {
      size?: number;
      bold?: boolean;
      color?: string;
      width?: number;
      align?: "left" | "right" | "center";
      clip?: boolean;
    } = {},
  ) {
    const f = (/[\u0900-\u097F]/.test(s) ? "h" : "") + (o.bold ? "b" : "r");
    this.d
      .font(f)
      .fontSize(o.size ?? 9)
      .fillColor(o.color ?? INK);

    if (o.clip && o.width)
      while (s.length > 1 && this.d.widthOfString(s) > o.width)
        s = s.replace(/…$/, "").slice(0, -1).trimEnd() + "…";

    this.d.text(s, x, y, { width: o.width, align: o.align, lineBreak: !o.clip });

    return this;
  }
  room(h: number) {
    if (this.y + h > BOTTOM) {
      this.d.addPage();
      this.y = 44;
      return true;
    }

    return false;
  }
  head(t: string, rows = 0) {
    this.room(rows && rows <= 10 ? 56 + 18 * (rows + 1) : 74);
    this.y += 14;
    this.text(t, L, this.y, { size: 12, bold: true });
    this.y += 20;
  }
  para(s: string, o: { size?: number; color?: string; indent?: number } = {}) {
    const w = W - (o.indent ?? 0);
    this.d.font(/[\u0900-\u097F]/.test(s) ? "hr" : "r").fontSize(o.size ?? 9.5);
    const h = this.d.heightOfString(s, { width: w });
    this.room(h + 4);
    this.text(s, L + (o.indent ?? 0), this.y, { ...o, size: o.size ?? 9.5, width: w });
    this.y += h + 5;
  }
  table(cols: { t: string; w: number; r?: boolean }[], rows: string[][]) {
    const line = (c: string[], bold: boolean, color: string) => {
      let x = L;
      cols.forEach((k, i) => {
        this.text(c[i] ?? "", x, this.y + 4, {
          size: 8.5,
          bold,
          color,
          width: k.w * W - 8,
          align: k.r ? "right" : "left",
          clip: true,
        });

        x += k.w * W;
      });

      this.y += 18;
      this.d
        .moveTo(L, this.y)
        .lineTo(L + W, this.y)
        .lineWidth(0.5)
        .strokeColor(LINE)
        .stroke();
    };
    const top = () =>
      line(
        cols.map((c) => c.t),
        true,
        SOFT,
      );
    this.room(54);
    top();
    for (const r of rows) {
      if (this.room(18)) top();
      line(r, false, INK);
    }
  }
  async finish(): Promise<Buffer> {
    const { count } = this.d.bufferedPageRange();
    for (let i = 0; i < count; i++) {
      this.d.switchToPage(i);
      this.text(`${APP_NAME}. Generated ${formatDate(todayIST())} from recorded entries.`, L, 806, {
        size: 7.5,
        color: SOFT,
        width: 360,
        clip: true,
      });

      this.text(`Page ${i + 1} of ${count}`, L + W - 100, 806, {
        size: 7.5,
        color: SOFT,
        width: 100,
        align: "right",
        clip: true,
      });
    }

    const out: Buffer[] = [];
    this.d.on("data", (x: Buffer) => out.push(x));
    const end = new Promise<void>((r) => this.d.on("end", r));
    this.d.end();
    await end;

    return Buffer.concat(out);
  }
  brand(title: string, sub: string) {
    this.d.roundedRect(L, 40, 26, 26, 6).fill(BRAND);
    this.text("₹", L, 45, { size: 14, bold: true, color: "#fff", width: 26, align: "center" });
    this.text(APP_NAME, L + 34, 41, { size: 11, bold: true });
    this.text(APP_TAGLINE, L + 34, 55, { size: 8, color: SOFT });
    this.text(title, L, 88, { size: 20, bold: true });
    this.text(sub, L, 114, { size: 10, color: SOFT, width: W });
    this.y = 140;
  }
  boxes(items: [string, string][]) {
    const n = 4;
    const w = (W - (n - 1) * 8) / n;
    items.forEach(([k, v], i) => {
      if (i % n === 0) {
        if (i) this.y += 50;
        this.room(50);
      }

      const x = L + (i % n) * (w + 8);
      this.d.roundedRect(x, this.y, w, 42, 5).lineWidth(0.7).strokeColor(LINE).stroke();
      this.text(k, x + 9, this.y + 8, { size: 7.5, color: SOFT, width: w - 14, clip: true });
      this.text(v, x + 9, this.y + 21, { size: 11.5, bold: true, width: w - 14, clip: true });
    });

    this.y += 52;
  }
}

export async function reportPdf(r: Report, only?: "insights"): Promise<Buffer> {
  const s = new Sheet();
  const t = r.totals;
  s.brand(
    only ? "Financial insights" : r.title,
    only
      ? `Based on records up to ${formatDate(todayIST())}`
      : r.period + (r.labels.length ? `. ${r.labels.join(", ")}` : ""),
  );

  const insights = () => {
    if (!r.insightsAsked) return;
    if (!only) s.head("Insights");
    if (!r.insights.length) s.para("There is not enough recorded data for suggestions yet.");
    r.insights.forEach((x) => {
      s.para("•  " + x);
    });

    s.para(
      "Estimates based on your own records. This is educational guidance, not professional financial, tax, legal or investment advice.",
      { size: 8, color: SOFT },
    );
  };
  if (only) {
    insights();
    return s.finish();
  }

  s.boxes([
    ["Total income", inr(t.income)],
    ["Total expenses", inr(t.expense)],
    ["Net savings", inr(t.net)],
    ["Savings rate", t.income ? `${Math.round((t.net / t.income) * 100)}%` : "No income"],
    ["Personal spending", inr(t.personal)],
    ["Family spending", inr(t.family)],
    ["Moved to savings goals", inr(t.saved)],
    ["Loan principal repaid", inr(t.principalPaid)],
    ...(r.position
      ? ([
          ["Net worth", inr(r.position.netWorth)],
          ["Available cash", inr(r.position.cash)],
          ["Owed to you", inr(r.position.receivable)],
          ["You owe", inr(r.position.liabilities)],
        ] as [string, string][])
      : []),
  ]);

  if (r.series.some((x) => x.income || x.expense)) {
    s.head("Income and expenses");
    s.room(150);
    const max = Math.max(...r.series.flatMap((x) => [x.income, x.expense]), 1);
    const h = 100;
    const y0 = s.y + h;
    const step = W / r.series.length;
    const bw = Math.min(14, step * 0.32);
    s.d
      .moveTo(L, y0)
      .lineTo(L + W, y0)
      .lineWidth(0.7)
      .strokeColor(LINE)
      .stroke();

    r.series.forEach((x, i) => {
      const c = L + step * (i + 0.5);
      if (x.income)
        s.d.rect(c - bw - 0.75, y0 - (x.income / max) * h, bw, (x.income / max) * h).fill(BLUE);

      if (x.expense)
        s.d.rect(c + 0.75, y0 - (x.expense / max) * h, bw, (x.expense / max) * h).fill(ORANGE);

      s.text(x.label, c - step / 2, y0 + 5, {
        size: 7,
        color: SOFT,
        width: step,
        align: "center",
        clip: true,
      });
    });

    s.text(`Highest bar: ${inr(max)}`, L + W - 160, s.y - 16, {
      size: 7.5,
      color: SOFT,
      width: 160,
      align: "right",
      clip: true,
    });

    s.y = y0 + 20;
    s.d.rect(L, s.y, 7, 7).fill(BLUE);
    s.text("Income", L + 11, s.y - 1, { size: 8, color: SOFT });
    s.d.rect(L + 58, s.y, 7, 7).fill(ORANGE);
    s.text("Expenses", L + 69, s.y - 1, { size: 8, color: SOFT });
    s.y += 14;
  }

  if (r.categories.length) {
    s.head("Spending by category");
    const max = r.categories[0].value;
    r.categories.forEach((c) => {
      s.room(18);
      s.text(c.name, L, s.y + 2, { size: 8.5, width: 130, clip: true });
      s.d.rect(L + 138, s.y + 3, Math.max(1, (c.value / max) * 190), 8).fill(ORANGE);
      s.text(inr(c.value), L + 335, s.y + 2, {
        size: 8.5,
        bold: true,
        width: 80,
        align: "right",
        clip: true,
      });

      s.text(`${Math.round((c.value / t.expense) * 100)}%`, L + 418, s.y + 2, {
        size: 8.5,
        color: SOFT,
        width: 30,
        align: "right",
        clip: true,
      });

      s.text(c.prev ? `was ${inr(c.prev)}` : "", L + 452, s.y + 2, {
        size: 7,
        color: SOFT,
        width: 56,
        align: "right",
        clip: true,
      });

      s.y += 17;
    });
  }

  s.head(`Compared with ${r.prevLabel}`, 3);
  s.table(
    [
      { t: "", w: 0.34 },
      { t: "This period", w: 0.22, r: true },
      { t: "Earlier", w: 0.22, r: true },
      { t: "Change", w: 0.22, r: true },
    ],
    (
      [
        ["Income", t.income, r.prev.income],
        ["Expenses", t.expense, r.prev.expense],
        ["Net savings", t.net, r.prev.net],
      ] as const
    ).map(([k, a, b]) => [k, inr(a), inr(b), inr(a - b, { sign: true })]),
  );

  if (r.type === "yearly") {
    s.head("Month by month", r.series.length);
    s.table(
      [
        { t: "Month", w: 0.25 },
        { t: "Income", w: 0.25, r: true },
        { t: "Expenses", w: 0.25, r: true },
        { t: "Net", w: 0.25, r: true },
      ],
      r.series.map((x) => [x.label, inr(x.income), inr(x.expense), inr(x.income - x.expense)]),
    );
  }

  if (r.members.length) {
    s.head("Spending by family member", r.members.length);
    s.table(
      [
        { t: "Member", w: 0.6 },
        { t: "Spent", w: 0.4, r: true },
      ],
      r.members.map((m) => [m.name, inr(m.value)]),
    );
  }

  if (r.budgets.length) {
    s.head("Budget performance", r.budgets.length);
    s.table(
      [
        { t: "Budget", w: 0.36 },
        { t: "Limit", w: 0.18, r: true },
        { t: "Spent", w: 0.18, r: true },
        { t: "Left", w: 0.16, r: true },
        { t: "Used", w: 0.12, r: true },
      ],
      r.budgets.map((b) => [
        b.name + (b.scope === "all" ? "" : ` (${b.scope})`),
        inr(b.amount),
        inr(b.spent),
        inr(b.left),
        `${Math.round(b.used * 100)}%`,
      ]),
    );
  }

  if (r.worth.length) {
    s.head("Net worth and health score", r.worth.length);
    s.table(
      [
        { t: "Month end", w: 0.4 },
        { t: "Net worth", w: 0.35, r: true },
        { t: "Health score", w: 0.25, r: true },
      ],
      r.worth.map((x) => [
        formatMonth(x.month),
        inr(x.netWorth),
        x.score == null ? "No data" : String(x.score),
      ]),
    );
  }

  if (r.loans.length) {
    s.head("Loans", r.loans.length);
    s.table(
      [
        { t: "Loan", w: 0.3 },
        { t: "With", w: 0.24 },
        { t: "Kind", w: 0.12 },
        { t: "Original", w: 0.17, r: true },
        { t: "Outstanding", w: 0.17, r: true },
      ],
      r.loans.map((l) => [
        l.title,
        l.counterparty,
        l.direction === "given" ? "Given" : "Taken",
        inr(l.principal),
        inr(l.st.outstanding),
      ]),
    );
  }

  if (r.repayments.length) {
    s.head("Loan repayments", r.repayments.length);
    s.table(
      [
        { t: "Date", w: 0.16 },
        { t: "Loan", w: 0.28 },
        { t: "Kind", w: 0.12 },
        { t: "Principal", w: 0.15, r: true },
        { t: "Interest", w: 0.14, r: true },
        { t: "Total", w: 0.15, r: true },
      ],
      r.repayments.map((x) => [
        formatDate(x.paid_on),
        x.loan,
        x.direction === "given" ? "Received" : "Paid",
        inr(x.principal_component),
        inr(x.interest_component + x.charges_component),
        inr(x.amount),
      ]),
    );
  }

  insights();
  if (r.transactions.length) {
    s.head(`Transactions (${r.transactions.length})`);
    s.table(
      [
        { t: "Date", w: 0.15 },
        { t: "Title", w: 0.33 },
        { t: "Category", w: 0.22 },
        { t: "Method", w: 0.14 },
        { t: "Amount", w: 0.16, r: true },
      ],
      r.transactions.map((x) => [
        formatDate(x.txn_date),
        x.title,
        x.category_name ??
          (x.type === "income" || x.type === "expense" ? "No category" : "Not income or spending"),
        x.payment_method,
        inr(x.cash_effect, { sign: true }),
      ]),
    );
  } else {
    s.head("Transactions");
    s.para("No transactions in this period.");
  }

  return s.finish();
}

export async function receiptPdf(r: Repayment, l: Loan, outstanding: number, user: string) {
  const s = new Sheet();
  const given = l.direction === "given";
  s.brand("Repayment receipt", `Receipt no. ${String(r.receipt_no).padStart(6, "0")}`);
  s.y += 8;
  s.table(
    [
      { t: "Detail", w: 0.4 },
      { t: "", w: 0.6, r: true },
    ],
    [
      ["Date", formatDate(r.paid_on)],
      ["Received from", given ? l.counterparty : user],
      ["Paid to", given ? user : l.counterparty],
      ["Loan", l.title],
      ["Payment method", r.payment_method],
      ["Principal", inr(r.principal_component, { exact: true })],
      ["Interest", inr(r.interest_component, { exact: true })],
      ["Charges", inr(r.charges_component, { exact: true })],
      ["Principal outstanding after this payment", inr(outstanding, { exact: true })],
    ],
  );

  s.y += 18;
  s.text("Total amount", L, s.y + 6, { size: 11, color: SOFT });
  s.text(inr(r.amount, { exact: true }), L, s.y, {
    size: 22,
    bold: true,
    width: W,
    align: "right",
  });

  s.y += 44;
  if (r.notes) s.para(`Notes: ${r.notes}`);
  s.para(
    "A personal record created from entries in this app. It is not an official receipt from a bank or lender.",
    { size: 8, color: SOFT },
  );

  return s.finish();
}

export async function transactionsPdf(
  r: {
    rows: TxnRow[];
    count: number;
    income: number;
    expense: number;
    money_in: number;
    money_out: number;
  },
  labels: string[],
  title: string,
  fund?: Fund,
) {
  const s = new Sheet();
  s.brand(title, labels.join(". "));
  s.boxes(
    fund
      ? [
          ["Total received", inr(fund.received)],
          ["Total spent", inr(fund.spent)],
          ["Remaining balance", inr(fund.received - fund.spent)],
          ["Entries", String(r.count)],
        ]
      : [
          ["Income", inr(r.income)],
          ["Expenses", inr(r.expense)],
          ["All money in", inr(r.money_in)],
          ["All money out", inr(r.money_out)],
        ],
  );

  s.head(`Entries (${r.count})`);
  if (r.rows.length < r.count)
    s.para(`The newest ${r.rows.length} are listed. Download the CSV for all of them.`);

  if (!r.rows.length) s.para("No transactions match.");
  else
    s.table(
      [
        { t: "Date", w: 0.19 },
        { t: "Title", w: 0.27 },
        { t: "Category", w: 0.17 },
        { t: "Person", w: 0.12 },
        { t: "Mode", w: 0.11 },
        { t: "Amount", w: 0.14, r: true },
      ],
      r.rows.map((x) => [
        `${formatDate(x.txn_date)} ${formatTime(x.txn_time)}`,
        x.title,
        x.category_name ?? "",
        x.person || x.member_name || "",
        x.payment_method,
        inr(x.cash_effect, { sign: true }),
      ]),
    );

  s.y += 6;
  s.para(
    "Amounts with + came in and with \u2212 went out. Loan principal, khata and savings transfers are not income or spending.",
    { size: 8, color: SOFT },
  );

  return s.finish();
}

export async function khataPdf(a: Account, user: string, categories: Category[]) {
  const s = new Sheet();
  const to = a.balance;
  const name = a.party.name;
  s.brand(
    "Khata statement",
    `${name}${a.party.phone ? `, ${a.party.phone}` : ""}. Account with ${user}, up to ${formatDate(todayIST())}`,
  );

  s.boxes([
    [`Given to ${name}`, inr(a.gave)],
    [`Received from ${name}`, inr(a.got)],
    [to > 0 ? `${name} owes` : to < 0 ? `${user} owes` : "Balance", inr(Math.abs(to))],
    ["Status", !to ? "Settled / All clear" : a.overdue ? `${inr(a.overdue)} overdue` : "Pending"],
  ]);

  s.head("Entries");
  s.table(
    [
      { t: "Date", w: 0.19 },
      { t: "Details", w: 0.3 },
      { t: "Mode", w: 0.12 },
      { t: "Given", w: 0.13, r: true },
      { t: "Received", w: 0.13, r: true },
      { t: "Balance", w: 0.13, r: true },
    ],
    a.lines.map((l) => [
      `${formatDate(l.date)} ${formatTime(l.time)}`,
      [
        l.note,
        l.mode === "credit" ? "on credit" : l.mode === "opening" ? "old balance" : "",
        categories.find((c) => c.id === l.category_id)?.name,
        l.due ? `due ${formatDate(l.due)}` : "",
      ]
        .filter(Boolean)
        .join(", "),
      l.method,
      l.direction === "gave" ? inr(l.amount) : "",
      l.direction === "got" ? inr(l.amount) : "",
      l.balance ? `${inr(Math.abs(l.balance))} ${l.balance > 0 ? "Dr" : "Cr"}` : "Nil",
    ]),
  );

  s.y += 6;
  s.para(
    `Dr: ${name} owes ${user}. Cr: ${user} owes ${name}. Loans show principal only. Interest is recorded separately.`,
    { size: 8, color: SOFT },
  );

  s.para("A personal record created from entries in this app.", { size: 8, color: SOFT });

  return s.finish();
}
