# Smart Finance

A money manager for you and your family. It keeps income, spending, loans, khata (who owes whom), budgets and savings in one place, in Indian rupees.

**Live app: [dashboardexpense-tracker.vercel.app](https://dashboardexpense-tracker.vercel.app)**

You need only a username and password to sign up. Save the recovery code you are shown, because it is the only way to reset a forgotten password.

[![Login page with a sample ledger beside the login form](docs/screenshots/login.png)](https://dashboardexpense-tracker.vercel.app/login)

## Screenshots

All figures and names below are sample data.

**Dashboard:** net worth, health score, and money in and out

![Dashboard](docs/screenshots/dashboard.png)

| Transactions | Khata Book |
|---|---|
| ![Transactions list with search, filters and export](docs/screenshots/transactions.png) | ![Khata Book with balances and reminders for each person](docs/screenshots/khata.png) |
| **Loans** | **Reports** |
| ![Loans with repayments and upcoming EMIs](docs/screenshots/loans.png) | ![Monthly report with PDF, Excel and CSV export](docs/screenshots/reports.png) |
| **Financial Health** | **Dark mode** |
| ![Financial health score over 12 months](docs/screenshots/health.png) | ![Dashboard in dark mode](docs/screenshots/dashboard-dark.png) |

**On a phone**

<p>
  <img src="docs/screenshots/mobile-login.png" alt="Login page on a phone" width="260">
  <img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="260">
</p>

## What it does

- **Transactions:** record income and expenses, search and filter them, and export to CSV or PDF.
- **Khata Book:** one running balance for each person, with due dates and ready-to-send WhatsApp and SMS reminders.
- **Loans:** money you gave or took, EMI schedules, interest, repayments and overdue alerts. A loan calculator is included.
- **Funds, budgets and goals:** set money aside, limit spending by month and follow savings targets.
- **Net worth and financial health:** what you own and owe, with a score out of 100 and what to improve.
- **Family:** share only the entries you choose with people you invite.
- **Reports and calendar:** weekly, monthly, yearly or custom reports in PDF, Excel or CSV, and a calendar of what is due.
- **Advisor:** answers questions from your own records. Connecting an AI service is optional.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Supabase (PostgreSQL and sign-in), Recharts and Vercel.

## Set up (about 10 minutes)

You need Node.js 20.9 or newer and a free Supabase account.

```bash
git clone https://github.com/ashishkumar2005/expense_tracker.git
cd expense_tracker
```

1. **Create a project** at [supabase.com](https://supabase.com).
2. **Create the database.** In the project, open SQL Editor and run these two files, in this order, each in its own query: `0001_schema.sql` and `0002_khata_funds.sql`, both in `supabase/migrations`. They create every table, rule and the private documents bucket.
   Already using an older version? Run only the files you have not run yet. Your records are kept.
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
| Khata: you gave, you got | down, up | same | no |
| Khata: goods or service on credit | same | down (taken) or up (given) | yes |
| Khata: old balance | same | changes | no |
| Interest and charges | down, up | down, up | yes |
| Move money to or from a goal or asset | down, up | same | no |

- Database triggers write the ledger rows for loans. Editing or deleting a repayment recalculates the balance, status and cash in one database transaction.
- **EMI loans** use the periodic rate (yearly rate / 12 for monthly). The last instalment absorbs rounding. A prepayment keeps the EMI and shortens the loan.
- **Loans without instalments** accrue daily, on actual days / 365. Compound interest is added at each chosen interval.
- **Existing loans:** enter the principal already repaid, and turn off "Add this money to my cash" if your balance already includes it.
- **Credit cards:** an expense paid by card lowers cash on the day you record it. Add a card balance under Net Worth only for spending you have not recorded.
- **Khata Book:** each person has one balance: what you gave minus what you got. Payments settle the oldest due first. Loans with people show in their khata as read-only lines, and bank loans stay on the Loans page. With a period chosen, the cards show what is still unpaid on entries dated in that period.
- **Funds** are labels on money you already have, so they never add to cash or net worth. A fund cannot spend more than it received.
- **People:** the name on an entry decides the person. New names are saved, and renaming someone updates every entry. People with history cannot be deleted.
- Averages in advice and the health score are rounded to whole rupees. Balances and reports are exact to the paisa.

## Colours

| Meaning | Colour |
|---|---|
| Positive or negative balance | Dark green, dark red |
| Money in (income, received, you will get) | Light green |
| Money out (expense, paid, you will give) | Light red |
| Due within 7 days | Amber |
| Overdue | Solid dark red badge |
| Settled | Grey |

They are set once in `app/globals.css`. Use `Flow` for movements, `Money` for balances and `dueBadge` for dates.

The health score method is in `lib/finance/health.ts` and on the Financial Health page.

## Privacy

- Row-level security on every table limits each account to its own rows. Session cookies cannot be read by page scripts.
- Family access is off until you invite someone and they accept. They see only entries marked Family and not private. Loans, khata, funds, savings, budgets and net worth are never shared.
- With an AI service set, nothing is sent until the user agrees. Then each question goes with monthly totals, balances, loan names and terms, goals and the score. Transactions, notes, people you lent to and documents are never sent.
- Rupee figures in an AI reply that are not in the records are flagged below the answer.

## Where things are

| Folder | Contents |
|---|---|
| `supabase/migrations` | Database schema, triggers and security rules |
| `lib/finance` | All calculations, as pure functions |
| `lib/actions` | Server actions: every write is validated here and again in the database |
| `app/(app)` | The 16 pages |
| `app/api` | Downloads, uploads and the advisor chat |
| `components/forms` | Entry forms |
| `tests` | Calculation and database tests |

## Known limits

- One currency, INR.
- Reminders are in-app only, and refresh when the app is opened or something is changed.
- The JSON backup is for safekeeping. There is no restore button.
- Attachments can be up to 4 MB.
