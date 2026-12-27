# Smart Finance

Family and personal finance manager. Next.js, TypeScript, Tailwind, shadcn-style components, Recharts and Supabase.

## Set up (about 10 minutes)

You need Node.js 20.9 or newer and a free Supabase account.

1. **Create a project** at [supabase.com](https://supabase.com).
2. **Create the database.** In the project, open SQL Editor, paste all of `supabase/migrations/0001_schema.sql` and press Run. It creates every table, rule and the private documents bucket.
3. **Turn off public sign-up.** In Authentication settings, disable "Allow new users to sign up". The app creates accounts itself, so its own sign-up page keeps working.
4. **Add your keys.** Copy `.env.example` to `.env.local` and paste the project URL, anon key and service role key from Project Settings.
5. **Run it.**

```bash
npm install
npm run check:setup
npm run dev
```

Open http://localhost:3000 and create an account. Then set your opening balance in Settings.

## Preview without Supabase

Run `npm run dev` with no Supabase settings and every page opens with read-only sample data, without signing in. This works only on the development server. A production build without its settings shows the setup page.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm test` | Calculation tests |
| `npm run test:db` | Checks ledger rules, privacy and deletion on your Supabase project with three temporary accounts, then removes them |
| `npm run demo:add` | Creates a separate account, `sample_data`, with sample records. Prints its password |
| `npm run demo:remove` | Deletes that account and everything in it |

## Deploy to Vercel

Push the folder to GitHub, import it in Vercel, add the variables from `.env.example` under Environment Variables, and deploy. Finish steps 1 to 3 above first. If you add or change a variable later, redeploy. No other settings are needed.

## Sign-in without email

Supabase Auth needs an email-shaped identity, so each username maps on the server to an address on a domain that receives no mail. Supabase hashes the passwords. At sign-up each person gets a recovery code, shown once and stored only as a hash. It is the only way to reset a forgotten password. Do not change `AUTH_EMAIL_DOMAIN` after people have signed up.

## How money is counted

`transactions` is one ledger of everything that changes available cash. Its `type` separates real income and spending from money that only changes form.

| Event | Cash | Net worth | Income or expense |
|---|---|---|---|
| Income, expense | up, down | up, down | yes |
| Give a loan | down | same | no |
| Take a loan | up | same | no |
| Principal repaid or received | down, up | same | no |
| Interest and charges | down, up | down, up | yes |
| Move money to or from a goal or asset | down, up | same | no |

- Database triggers write the ledger rows for loans. Editing or deleting a repayment recalculates the balance, status and cash in one database transaction.
- **EMI loans** use the periodic rate (yearly rate / 12 for monthly). The last instalment absorbs rounding. A prepayment keeps the EMI and shortens the loan.
- **Loans without instalments** accrue daily, on actual days / 365. Compound interest is added at each chosen interval.
- **Existing loans:** enter the principal already repaid, and turn off "Add this money to my cash" if your balance already includes it.
- **Credit cards:** an expense paid by card lowers cash on the day you record it. Add a card balance under Net Worth only for spending you have not recorded.
- Averages in advice and the health score are rounded to whole rupees. Balances and reports are exact to the paisa.

The health score method is in `lib/finance/health.ts` and on the Financial Health page.

## Privacy

- Row-level security on every table limits each account to its own rows. Session cookies cannot be read by page scripts.
- Family access is off until you invite someone and they accept. They see only entries marked Family and not private. Loans, savings, budgets and net worth are never shared.
- With an AI service set, nothing is sent until the user agrees. Then each question goes with monthly totals, balances, loan names and terms, goals and the score. Transactions, notes, people you lent to and documents are never sent.
- Rupee figures in an AI reply that are not in the records are flagged below the answer.

## Where things are

| Folder | Contents |
|---|---|
| `supabase/migrations` | Database schema, triggers and security rules |
| `lib/finance` | All calculations, as pure functions |
| `lib/actions` | Server actions: every write is validated here and again in the database |
| `app/(app)` | The 14 pages |
| `app/api` | Downloads, uploads and the advisor chat |
| `components/forms` | Entry forms |
| `tests` | Calculation and database tests |

## Known limits

- One currency, INR.
- Reminders are in-app only, and refresh when the app is opened or something is changed.
- The JSON backup is for safekeeping. There is no restore button.
- Attachments can be up to 4 MB.
