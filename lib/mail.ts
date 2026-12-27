import "server-only";
import nodemailer from "nodemailer";
import { APP_NAME } from "@/lib/config";

/** Any SMTP service works. For Gmail: smtp.gmail.com, port 465, your address and an App Password. */
const smtp = () => ({
  host: process.env.SMTP_HOST ?? "", port: Number(process.env.SMTP_PORT || 465), user: process.env.SMTP_USER ?? "",
  pass: (process.env.SMTP_PASS ?? "").replace(/\s/g, ""), // Google shows App Passwords with spaces
});
export const mailConfigured = () => { const s = smtp(); return !!(s.host && s.user && s.pass); };

const page = (heading: string, code: string | null, lines: string[]) => `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#1d2033"><p style="margin:0 0 20px;font-weight:bold">${APP_NAME}</p><h1 style="font-size:20px;margin:0 0 12px">${heading}</h1>${code ? `<p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:20px 0">${code}</p>` : ""}${lines.map((l) => `<p style="font-size:14px;line-height:1.5;margin:0 0 10px">${l}</p>`).join("")}</div>`;

/** `lines` are written by the app. Never pass text typed by a visitor. */
export async function sendMail(to: string, subject: string, heading: string, code: string | null, lines: string[]) {
  const s = smtp(), local = s.host === "localhost" || s.host === "127.0.0.1";
  const transport = nodemailer.createTransport({
    host: s.host, port: s.port, secure: s.port === 465, requireTLS: s.port !== 465 && !local, ignoreTLS: local,
    auth: { user: s.user, pass: s.pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  });
  await transport.sendMail({ from: { name: APP_NAME, address: process.env.SMTP_FROM || s.user }, to: { name: "", address: to }, subject, text: [heading, code, ...lines].filter(Boolean).join("\n\n"), html: page(heading, code, lines) });
}
