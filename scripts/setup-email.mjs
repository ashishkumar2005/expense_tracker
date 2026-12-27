// Asks for the Gmail address and App Password, checks them with Gmail, saves them in .env.local and sends a test email.
// On Windows a copied App Password is picked up from the clipboard, so nothing needs to be typed.
// The password goes only to Gmail and to .env.local on this computer. It is never printed.
import { exec, execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import nodemailer from "nodemailer";

const FILE = ".env.local", PAGE = "https://myaccount.google.com/apppasswords";
if (!existsSync(FILE)) { console.log("There is no .env.local here. Copy .env.example to .env.local, add the Supabase keys, then run this again."); process.exit(1); }
const read = (k) => (readFileSync(FILE, "utf8").match(new RegExp(`^${k}=[^\\S\\r\\n]*(.*)$`, "m"))?.[1] ?? "").trim();
function save(values) {
  let s = readFileSync(FILE, "utf8"); const nl = s.includes("\r\n") ? "\r\n" : "\n";
  for (const [k, v] of Object.entries(values)) {
    const line = new RegExp(`^${k}=[^\\r\\n]*`, "m");
    s = line.test(s) ? s.replace(line, () => `${k}=${v}`) : `${s}${s && !s.endsWith("\n") ? nl : ""}${k}=${v}${nl}`;
  }
  writeFileSync(FILE, s);
}
/** The copied text, only when it looks exactly like a Gmail App Password: four groups of four letters. */
function copied() {
  try { const t = (process.env.SETUP_CLIPBOARD ?? (process.platform === "win32" ? execSync('powershell -NoProfile -Command "Get-Clipboard -Raw"', { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] }) : "")).trim(); return /^[a-z]{4}(\s?[a-z]{4}){3}$/.test(t) ? t.replace(/\s/g, "") : ""; } catch { return ""; }
}
let hide = false;
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true }), write = rl._writeToOutput.bind(rl);
rl._writeToOutput = (t) => { if (!hide) write(t); };
rl.on("close", () => process.exit(process.exitCode ?? 0));
const ask = (q, secret = false) => new Promise((done) => { hide = false; rl.question(q, (a) => { if (secret) { hide = false; process.stdout.write("\n"); } done(a.trim()); }); hide = secret; });

const host = read("SMTP_HOST") || "smtp.gmail.com", port = Number(read("SMTP_PORT") || 465), gmail = host === "smtp.gmail.com", local = host === "localhost";
console.log(`\nSmart Finance: email setup\n\n1. Create an App Password named Smart Finance on this page:\n   ${PAGE}\n   If the page is not available, turn on 2-Step Verification first:\n   https://myaccount.google.com/security\n2. Copy the 16 letters and come back here.\n`);
let clip = copied();
if (process.platform === "win32" && gmail && !clip) exec(`start "" "${PAGE}"`);

for (;;) {
  const old = read("SMTP_USER"), ready = !!(clip && old), user = ready ? old.toLowerCase() : ((await ask(old ? `Gmail address (press Enter for ${old}): ` : "Gmail address: ")) || old).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) { console.log("That is not a full email address.\n"); continue; }
  if (ready) console.log(`Using the App Password you copied, with ${user}.`);
  const pass = ready ? clip : (await ask("App Password (hidden while you paste, then press Enter): ", true)).replace(/\s/g, "");
  clip = ""; // tried once. If it is refused, ask instead
  if (gmail && !/^[a-z]{16}$/i.test(pass)) { console.log(`An App Password has exactly 16 letters. This had ${pass.length} characters. Your normal Gmail password will not work.\n`); continue; }
  const mail = nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465 && !local, ignoreTLS: local, auth: { user, pass }, connectionTimeout: 15000 });
  console.log("Checking...");
  try { await mail.verify(); } catch (e) {
    if (e.code === "EAUTH") { console.log("The login was refused. Check that the address is the account where you made the App Password, then try again.\n"); continue; }
    console.log(`Could not reach ${host}: ${e.message}\nCheck the internet connection and run this again. Nothing was saved.`); process.exitCode = 1; break;
  }
  save({ SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASS: pass });
  console.log("OK     Login works. Saved in .env.local");
  try { await mail.sendMail({ from: { name: "Smart Finance", address: user }, to: user, subject: "Smart Finance email is working", text: "This is a test. Sign-up codes will now be sent from this address." }); console.log(`OK     Test email sent to ${user}. Check the inbox, and Spam too.`); }
  catch (e) { console.log(`FAILED The test email was not sent: ${e.message}`); process.exitCode = 1; }
  console.log("\nLast step: if the app is running, stop it with Ctrl+C. Then start it with: npm run dev\n"); break;
}
rl.close();
