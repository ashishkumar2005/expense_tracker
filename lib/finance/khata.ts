// Balance = what you gave minus what you got. Payments settle the oldest dues first.
import { addDays, diffDays, type ISODate } from "./dates";
import { loanState } from "./loan";
import { round2, sum } from "./money";
import type { Finance, KhataEntry, Party, PaymentMethod } from "./types";

export type Side = "get" | "give";

export interface Piece {
  party_id: string;
  name: string;
  phone: string;
  side: Side;
  left: number;
  original: number;
  date: ISODate;
  due: ISODate | null;
  source: "khata" | "loan";
  ref: string;
  title: string;
  category_id: string | null;
  method: PaymentMethod;
}

export interface Line {
  id: string;
  date: ISODate;
  time: string | null;
  direction: "gave" | "got";
  amount: number;
  balance: number;
  note: string;
  category_id: string | null;
  method: PaymentMethod;
  due: ISODate | null;
  entry: KhataEntry | null;
  loan_id: string | null;
  mode: KhataEntry["mode"] | "loan";
}

export interface Account {
  party: Party;
  balance: number;
  pieces: Piece[];
  lines: Line[];
  gave: number;
  got: number;
  last: ISODate | null;
  overdue: number;
  nextDue: ISODate | null;
  settled: boolean;
}

type Src = Pick<Finance, "parties" | "khata" | "loans" | "repayments" | "today">;

const byTime = (
  a: { date: ISODate; time: string | null },
  b: { date: ISODate; time: string | null },
) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "");

function openEntries(entries: KhataEntry[], p: Party): Piece[] {
  const total = (d: "gave" | "got") =>
    sum(entries.filter((e) => e.direction === d).map((e) => e.amount));
  const net = round2(total("gave") - total("got"));
  if (!net) return [];
  const side: Side = net > 0 ? "get" : "give";
  const dir = net > 0 ? "gave" : "got";
  let paid = total(dir === "gave" ? "got" : "gave");
  const out: Piece[] = [];
  for (const e of entries
    .filter((x) => x.direction === dir)
    .sort(
      (a, b) =>
        (a.due_date ?? a.entry_date).localeCompare(b.due_date ?? b.entry_date) ||
        a.entry_date.localeCompare(b.entry_date) ||
        a.created_at.localeCompare(b.created_at),
    )) {
    const used = Math.min(paid, e.amount);
    const left = round2(e.amount - used);
    paid = round2(paid - used);
    if (left > 0)
      out.push({
        party_id: p.id,
        name: p.name,
        phone: p.phone,
        side,
        left,
        original: e.amount,
        date: e.entry_date,
        due: e.due_date,
        source: "khata",
        ref: e.id,
        title: e.notes || (dir === "gave" ? "You gave" : "You got"),
        category_id: e.category_id,
        method: e.payment_method,
      });
  }

  return out;
}

export function accountOf(f: Src, party: Party): Account {
  const entries = f.khata.filter((e) => e.party_id === party.id);
  const key = party.name.toLowerCase();
  const loans = f.loans.filter(
    (l) => l.party_type === "person" && l.counterparty.toLowerCase() === key,
  );
  const pieces = openEntries(entries, party);
  const lines: Omit<Line, "balance">[] = entries.map((e) => ({
    id: e.id,
    date: e.entry_date,
    time: e.entry_time,
    direction: e.direction,
    amount: e.amount,
    note: e.notes,
    category_id: e.category_id,
    method: e.payment_method,
    due: e.due_date,
    entry: e,
    loan_id: null,
    mode: e.mode,
  }));
  for (const l of loans) {
    const given = l.direction === "given";
    const reps = f.repayments.filter((r) => r.loan_id === l.id);
    const st = loanState(l, reps, f.today);
    const opening = round2(l.principal - l.prior_principal_paid);
    if (opening > 0)
      lines.push({
        id: l.id,
        date: l.start_date,
        time: null,
        direction: given ? "gave" : "got",
        amount: opening,
        note: l.title,
        category_id: null,
        method: l.payment_method,
        due: l.end_date,
        entry: null,
        loan_id: l.id,
        mode: "loan",
      });

    for (const r of reps)
      if (r.principal_component > 0)
        lines.push({
          id: r.id,
          date: r.paid_on,
          time: null,
          direction: given ? "got" : "gave",
          amount: r.principal_component,
          note: `${l.title}: principal returned`,
          category_id: null,
          method: r.payment_method,
          due: null,
          entry: null,
          loan_id: l.id,
          mode: "loan",
        });

    if (st.outstanding > 0) {
      let left = st.outstanding;
      const add = (amount: number, due: ISODate | null) => {
        const x = round2(Math.min(left, amount));
        if (x > 0) {
          pieces.push({
            party_id: party.id,
            name: party.name,
            phone: party.phone,
            side: given ? "get" : "give",
            left: x,
            original: l.principal,
            date: l.start_date,
            due,
            source: "loan",
            ref: l.id,
            title: l.title,
            category_id: null,
            method: l.payment_method,
          });

          left = round2(left - x);
        }
      };
      for (const r of st.rows)
        if (r.status !== "paid") add(Math.min(r.principal, r.amount - r.paid), r.date);

      if (left > 0) add(left, st.rows.length ? st.rows.at(-1)!.date : l.end_date);
    }
  }

  lines.sort(byTime);
  let bal = 0;
  const withBalance: Line[] = lines.map((l) => ({
    ...l,
    balance: (bal = round2(bal + (l.direction === "gave" ? l.amount : -l.amount))),
  }));
  const late = pieces.filter((p) => p.due && p.due < f.today);
  const dues = pieces
    .map((p) => p.due)
    .filter((d): d is ISODate => !!d)
    .sort();

  return {
    party,
    balance: bal,
    pieces,
    lines: withBalance,
    gave: sum(lines.filter((l) => l.direction === "gave").map((l) => l.amount)),
    got: sum(lines.filter((l) => l.direction === "got").map((l) => l.amount)),
    last: lines.at(-1)?.date ?? null,
    overdue: sum(late.map((p) => p.left)),
    nextDue: dues[0] ?? null,
    settled: lines.length > 0 && bal === 0 && !pieces.length,
  };
}

export function accounts(f: Src): Account[] {
  const lent = new Set(
    f.loans.filter((l) => l.party_type === "person").map((l) => l.counterparty.toLowerCase()),
  );

  return f.parties
    .filter((p) => p.in_khata || lent.has(p.name.toLowerCase()))
    .map((p) => accountOf(f, p));
}

export function khataBalances(f: Pick<Finance, "khata">, at: ISODate) {
  const m = new Map<string, number>();
  for (const e of f.khata)
    if (e.entry_date <= at)
      m.set(
        e.party_id,
        round2((m.get(e.party_id) ?? 0) + (e.direction === "gave" ? e.amount : -e.amount)),
      );

  return {
    get: sum([...m.values()].filter((v) => v > 0)),
    give: sum([...m.values()].filter((v) => v < 0).map((v) => -v)),
  };
}

export const duePieces = (f: Src): Piece[] =>
  accounts(f)
    .flatMap((a) => a.pieces)
    .filter((p) => p.due)
    .sort((a, b) => a.due!.localeCompare(b.due!));

export interface Reminder {
  party_id: string;
  name: string;
  phone: string;
  side: Side;
  amount: number;
  due: ISODate;
  days: number;
}

export function reminders(pieces: Piece[], today: ISODate) {
  const m = new Map<string, Reminder>();
  for (const p of pieces)
    if (p.due) {
      const group = p.due < today ? "late" : p.due;
      const k = `${p.party_id}:${p.side}:${group}`;
      const r = m.get(k);
      if (r) {
        r.amount = round2(r.amount + p.left);
        if (p.due < r.due) {
          r.due = p.due;
          r.days = diffDays(today, p.due);
        }
      } else
        m.set(k, {
          party_id: p.party_id,
          name: p.name,
          phone: p.phone,
          side: p.side,
          amount: p.left,
          due: p.due,
          days: diffDays(today, p.due),
        });
    }

  const all = [...m.values()].sort((a, b) => a.due.localeCompare(b.due) || b.amount - a.amount);
  const week = addDays(today, 7);

  return {
    overdue: all.filter((r) => r.due < today),
    today: all.filter((r) => r.due === today),
    upcoming: all.filter((r) => r.due > today && r.due <= week),
  };
}

export interface KhataFilter {
  from?: ISODate;
  to?: ISODate;
  person?: string;
  category?: string;
  method?: string;
}

const fits = (
  f: KhataFilter,
  x: { date: ISODate; category_id: string | null; method: string; name: string },
) =>
  (!f.from || x.date >= f.from) &&
  (!f.to || x.date <= f.to) &&
  (!f.person || x.name.toLowerCase() === f.person.toLowerCase()) &&
  (!f.category || x.category_id === f.category) &&
  (!f.method || x.method === f.method);

export function khataSummary(f: Src, filter: KhataFilter) {
  const all = accounts(f);
  const pieces = all.flatMap((a) => a.pieces).filter((p) => fits(filter, p));
  const lines = all
    .flatMap((a) => a.lines.map((l) => ({ ...l, name: a.party.name, party_id: a.party.id })))
    .filter((l) => fits(filter, l))
    .sort(byTime);
  const get = sum(pieces.filter((p) => p.side === "get").map((p) => p.left));
  const give = sum(pieces.filter((p) => p.side === "give").map((p) => p.left));
  const late = pieces.filter((p) => p.due && p.due < f.today);

  return {
    accounts: all,
    pieces,
    lines,
    get,
    give,
    net: round2(get - give),
    overdue: sum(late.map((p) => p.left)),
    overdueGet: sum(late.filter((p) => p.side === "get").map((p) => p.left)),
    overduePeople: new Set(late.map((p) => p.party_id)).size,
    gave: sum(lines.filter((l) => l.direction === "gave").map((l) => l.amount)),
    got: sum(lines.filter((l) => l.direction === "got").map((l) => l.amount)),
  };
}

export const dueLabel = (days: number) =>
  days < 0
    ? `${-days} ${days === -1 ? "day" : "days"} overdue`
    : days === 0
      ? "Due today"
      : days === 1
        ? "Due tomorrow"
        : `Due in ${days} days`;

export const waNumber = (phone: string) => {
  const d = phone.replace(/\D/g, "").replace(/^0+(?=\d{10}$)/, "");
  return d.length === 10 ? "91" + d : d;
};

export function reminderText(
  name: string,
  amount: string,
  due: string | null,
  late: boolean,
  from: string,
) {
  return `Hi ${name}, a reminder that ${amount} is pending${due ? (late ? ` and was due on ${due}` : `, due on ${due}`) : ""}. Please pay when you can. Thank you${from ? `, ${from}` : ""}.`;
}
