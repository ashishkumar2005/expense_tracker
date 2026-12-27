import "server-only";
export const bad = (error: string, status = 400) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
/** Blocks other websites from sending requests with the user's session. */
export const sameOrigin = (r: Request) => { const o = r.headers.get("origin"); try { return !!o && new URL(o).host === (r.headers.get("x-forwarded-host") ?? r.headers.get("host")); } catch { return false; } };
export const download = (body: BodyInit, type: string, name: string) => new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
/** CSV cells. Text that a spreadsheet would run as a formula is neutralised. */
export const csv = (rows: (string | number | null)[][]) => "\uFEFF" + rows.map((r) => r.map((c) => { if (typeof c === "number") return String(c); const s = (c ?? "").replace(/^([=+\-@\t\r])/, "'$1"); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");
