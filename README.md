# Sitecompass

Sitecompass is a technical SEO auditor for public websites. It crawls up to 1,000 pages per audit and shows what to fix, which URLs are affected, and how site health changes across audits.

Built with Next.js 16, Tailwind CSS 4, and Supabase PostgreSQL.

## Test account

Try Sitecompass with the test account. [Open the login page](https://sitecompass-eta.vercel.app/login)

- **Username** `test`
- **Password** `test123456789`

## Features

- Review a site health score, prioritized issues, and suggested fixes.
- Filter findings by severity, search crawled URLs or titles, and filter pages by health status.
- Compare audit results over time and export the full page inventory as CSV.
- Create an account with a username and password to save multiple sites and view each site's audit history across devices.
- View activity across all saved projects and compare keyword positions over time.
- Run larger audits in a background worker that saves progress as it crawls.

## Run locally

Use Node.js 22 or later and npm.

```sh
git clone https://github.com/lepitenkevin/sitecompass.git
cd sitecompass
npm ci
npm run dev
```

Open the [public home page](http://localhost:3000) to see the available services and getting-started steps. After configuring Supabase, choose **Get started** to create an account or **Sign in** to open an existing account. The dashboard at `/dashboard` and the audit API require a signed-in account. Choose **New audit** and enter a public URL to run a live audit of up to 5, 10, or 20 pages.

## Connect Supabase

1. Create a Supabase project and apply the [database migrations](supabase/migrations) in filename order. Run the SQL in the Supabase SQL editor or use `npx supabase db push --remote` from a linked checkout.
2. Copy [.env.example](.env.example) to `.env.local` and set the three values below.
3. Restart the app. Reports and crawl progress are saved to the signed-in account.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SECRET_KEY` | Your Supabase server-side secret key |
| `SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable key for password sign-in |

Keep `.env.local` in your local workspace. Use your hosting provider's environment settings for production.

## Create an account

On the sign-in page, choose **Create an account** and set a username and password. Use **Add site** to save a website and the **Saved sites** menu to switch between reports, audit history, and crawl progress.

Select a saved site in **Site Audit** and choose **Delete site** to permanently remove its audit and position history and cancel its queued or running audits.

Accounts use Supabase Auth's password sign-in and work on the Supabase Free plan within its usage limits. Keep the Supabase Email provider enabled for password authentication. Sitecompass generates an internal login address and sends no email. Users should save their password because email recovery is unavailable.

## Track keyword positions

Open **Position Tracking** and select a project. In **Manual positions**, enter a keyword, its position, and the date. Save another observation on a different date to see the change.

To import average positions, export the Search results report from Google Search Console. Extract and upload the English `Queries.csv` file and choose the export's end date. Use comparable date ranges and filters for each snapshot. [Search Console export instructions](https://support.google.com/webmasters/answer/12919797?hl=en)

Each source has its own history. Saving the same keyword, source, and date replaces that observation. New positions come from manual entries and CSV imports.

Use **Overview** to select a snapshot, see average position and ranking bands, and compare keyword movement with the previous recorded date. Movement uses keywords present on both dates. **Keywords** opens the entry form, CSV import, and recent history for individual keywords.

## Run large audits

With Supabase configured, run the worker from the project directory in a separate terminal.

```sh
npm run crawl:worker
```

Choose **100**, **500**, or **1,000** pages in **New audit**. Jobs are queued in Supabase and run one at a time. The worker keeps running when you close the dashboard. When you return, you can see progress or open the saved report.

The page limit is a maximum. A run can finish sooner if it exhausts discoverable URLs or reaches the 45-minute time limit. If a worker stops, the next worker can resume from the last saved checkpoint. Different saved sites can each have a job in the queue.

## Audit scope

The crawler respects `robots.txt` and follows links in server-rendered HTML on the input host and its `www` alias. It checks HTTP failures, missing or duplicate titles, title length, missing meta descriptions, missing or multiple H1 headings, missing image alt attributes, and `noindex` directives.

The health score starts at 100. Errors, warnings, and notices carry weights of 18, 8, and 4. The app divides the weighted total by the number of crawled pages, rounds it, subtracts it from 100, and floors the score at zero.

## Production

```sh
npm run typecheck
npm run build
npm run start
```

Run `npm run crawl:worker` as a separate process with the same Supabase environment variables to process large audits.
