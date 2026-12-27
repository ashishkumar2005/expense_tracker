import type { Finance } from "./finance/types";
/** Everyone who can appear on an entry, once each. */
export const peopleOf = (f: Pick<Finance, "parties" | "members">) => { const m = new Map<string, string>(); for (const x of [...f.parties, ...f.members]) if (!m.has(x.name.toLowerCase())) m.set(x.name.toLowerCase(), x.name); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
export const formatTime = (t: string | null) => { if (!t) return ""; const h = +t.slice(0, 2); return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "am" : "pm"}`; };
