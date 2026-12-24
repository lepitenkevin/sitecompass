# Sitecompass

Sitecompass is a technical SEO auditor for public websites. It crawls up to 1,000 pages per audit and shows what to fix, which URLs are affected, and how site health changes across audits.

Built with Next.js 16, Tailwind CSS 4, and Supabase PostgreSQL.

## Features

- Review a site health score, prioritized issues, and suggested fixes.
- Filter findings by severity, search crawled URLs or titles, and filter pages by health status.
- Compare audit results over time and export the full page inventory as CSV.
- Run larger audits in a background worker and track progress from the dashboard.

## Run locally

Use Node.js 22 or later and npm.

```sh
git clone https://github.com/lepitenkevin/sitecompass.git
cd sitecompass
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The dashboard opens with a sample report. Choose **New audit** and enter a public URL to run a live audit of up to 5, 10, or 20 pages. Without Supabase credentials, completed audits are saved in the browser.

## Connect Supabase

1. Create a Supabase project and apply the [database migrations](supabase/migrations) in filename order. Run the SQL in the Supabase SQL editor or use `npx supabase db push --remote` from a linked checkout.
2. Copy [.env.example](.env.example) to `.env.local` and set both values below.
3. Restart the app. New reports are saved to Supabase, and **Audit history** loads them for the current browser workspace. Access to that history depends on the browser's workspace cookie.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SECRET_KEY` | Your Supabase server-side secret key |

Keep `.env.local` in your local workspace. Use your hosting provider's environment settings for production.

## Run large audits

With Supabase configured, run the worker from the project directory in a separate terminal.

```sh
npm run crawl:worker
```

Choose **100**, **500**, or **1,000** pages in **New audit**. Jobs are queued in Supabase and run one at a time. The worker keeps running when you close the dashboard. When you return, you can see progress or open the saved report.

The page limit is a maximum. A run can finish sooner if it exhausts discoverable URLs or reaches the 45-minute time limit. If the worker stops unexpectedly, a running worker can reclaim the job and restart the crawl after the lease expires.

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
