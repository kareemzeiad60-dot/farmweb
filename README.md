# Fieldwise

A farm workspace for crops, apiary, livestock, equipment, finance and farm management. It is a static web app
(plain HTML/CSS/JS + Tailwind) that stores data in the browser, or in Supabase when signed in.

## Project layout

```
index.html                 landing page: About / Plans / Privacy Policy / Terms / Contact (the site root)
app.html                   the app itself (loads the scripts below in order)
about.html                 redirect to index.html, so old links keep working
src/
  config/                  supabase-config.js, modules.js (nav groups), regions.js,
                           site.js (operator, contact email, plans shown on about.html)
  data/
    db-schema.js           table layout for every resource (single source of truth for the SQL)
    resources/             list columns + form fields, one file per module
  state/                   defaults.js (profile/region defaults), state.js (DOM refs + shared state),
                           permissions.js (what each role may do)
  services/                records-db.js (record <-> table row mapping), xlsx.js (Excel writer), store.js,
                           auto-backup.js (automatic per-farm backups: browser and cloud),
                           reminders.js (overdue and upcoming items),
                           auth.js, farms.js, team.js, weather.js, holidays.js, location.js, supabase.js
  ui/                      navigation, dashboard, list, form, help, farm-profile, team, my-tasks,
                           equipment (warranty / service logic), render, chrome
  actions/                 records.js (save / delete / import / JSON backup), excel.js, team.js, tasks.js
  utils/helpers.js
  main.js                  event wiring and app start
styles/                    app.css + tailwind.css (base), vercel.css (look and motion layer, loaded last),
                           tailwind.input.css, about.css (landing page)
supabase/migrations/       001_core.sql, 002_domain_tables.sql, 003_migrate_legacy_records.sql,
                           004_team_invitations.sql, 005_equipment.sql, 006_farm_backups.sql, 007_farm_plans.sql, 008_billing.sql, 009_performance.sql
scripts/generate-sql.js    generates 002 and 003 from src/data/db-schema.js
samples/                   example workspace export (importable JSON)
tests/                     node:test unit tests
```

The files in `src/` are classic scripts that share one global scope, so **order matters**: when you
add a file, add its `<script>` tag to `app.html` in the right place (config, data, state, services,
ui, actions, main).

## Run locally

```
python3 -m http.server 8000     # or: npx serve
```

Open http://localhost:8000 for the landing page; the app is at http://localhost:8000/app.html.
Without Supabase the app works from browser storage.

## Database (Supabase)

Run the files in `supabase/migrations/` in order in the Supabase SQL editor:

1. `001_core.sql` – farms, members, profiles, the legacy `farm_records` table, helper functions, RLS.
2. `002_domain_tables.sql` – one real table per resource (`crop_fields`, `crops`, `bee_hives`,
   `animals`, `financial_records`, `tasks`, ...), with foreign keys, indexes and RLS.
3. `003_migrate_legacy_records.sql` – copies existing rows from `farm_records` into the new tables and
   prints a legacy-vs-new row count. It does not modify or drop `farm_records`; drop it yourself once
   the counts match and you have checked the app.

4. `004_team_invitations.sql` – invitations, member roles and linking workers to accounts (see below).

5. `005_equipment.sql` – the `equipment` and `equipment_services` tables (see below).

6. `006_farm_backups.sql` – `farm_backups`: full copies of a farm kept in the database, for the optional
   cloud backups (see *Automatic browser backups* below). Hand-written, not generated.

7. `007_farm_plans.sql` – `farms.plan` (`free` or `pro`): where a farm's records are kept (see *Plans* below).
   **Read its header before running it: every existing farm becomes `free`.** Hand-written, not generated.

8. `008_billing.sql` – paid periods (`farms.plan_expires_at`), `farm_payments`, and the functions the payment webhook
   uses (see *Payments* below). Hand-written, not generated.

9. `009_performance.sql` – an index and read policies that keep big farms fast (see *Load test*). Hand-written.

Needs PostgreSQL 15+ (current Supabase projects). Every table has `farm_id`; links between tables use
composite foreign keys `(farm_id, id)`, so a record can never point into another farm. Owners,
managers and workers can edit; viewers are read-only. Values the app has no column for are kept in the
`extra` jsonb column.

## Teams and roles

A farm can have several people. Roles (`farm_members.role`):

| Role    | Farm data | Team                                                       |
|---------|-----------|------------------------------------------------------------|
| owner   | edit      | invite managers / workers / viewers, change roles, remove  |
| manager | edit      | invite workers / viewers, remove workers / viewers         |
| worker  | edit      | – (sees "My tasks")                                        |
| viewer  | read-only | –                                                          |

Any non-owner can leave a farm. The rules are enforced in the database (RLS policies and the
functions in `004_team_invitations.sql`); the interface only hides what a role cannot do.

**Invitations.** On the Team page a manager enters an email and a role. No email is sent: the person
signs up or signs in with that address, confirms it, and the invitation appears at the top of the
app to accept or decline. Invitations expire after 14 days. Email confirmation must be on in Supabase
(Authentication → Providers → Email), otherwise nobody can accept an invitation, by design: an
unconfirmed address could be claimed by someone else.

**Workers.** `farm_workers.user_id` links a worker record to a login. Accepting an invitation links
an existing worker record with the same email, or creates one for the Worker role. Managers can
change the link on the Team page. Linked workers see their tasks under "My tasks".

## Equipment

Tractors, machinery, implements, vehicles and tools, with warranty and service tracking
(Equipment section in the sidebar; it can be switched off in Farm profile → modules).

- **Equipment** – make, model, serial number, purchase details, status, engine hours and warranty.
  The list shows a warranty badge (Active / Expires in N days within 60 days / Expired) and the
  next service (Due in N days within 30 days / Overdue).
- **Service Log** – one row per service: type, date, hours, cost, who did it and the next service
  due (by date and/or engine hours). Status *Scheduled* plans a future service. "Log service" on an
  equipment row opens the form with that machine selected.
- **Next service** = the earliest of the scheduled services and the "next due" date of the most
  recent completed service. It is overdue by date, or by hours once the equipment's engine hours
  reach the "next service at" reading. Retired equipment is not tracked.
- Equipment needing service shows under "Needs attention" in the list and on the dashboard card.
- Deleting equipment also deletes its service log.

Before `005_equipment.sql` is run the app keeps working and the Equipment pages stay empty; saving
shows which file to run.

### Changing the schema

Edit `src/data/db-schema.js` (and the resource definition in `src/data/resources/`), then:

```
npm run generate:sql
```

Write any change to an already-deployed database as a new numbered migration instead of editing 002.

## CSS

```
npm install
npm run build:css      # regenerates styles/tailwind.css (commit the result)
```

## Tests

```
npm test
```

Unit tests cover the record <-> row mapping; jsdom end-to-end tests run the real app against a fake
Supabase client (data loading and saving, roles, invitations, My tasks). The SQL itself was verified
on PostgreSQL (migrations 001-004, RLS and the team functions) but those checks are not part of
`npm test`.

## Exporting and backing up data

The account menu (top right) has:

- **Export to Excel** – everything the farm has in Fieldwise, as one `.xlsx` workbook:
  - **Summary** (sections and record counts) and **Farm details**: name, size, address, location, weather region,
    country, currency, organic, working hours per day and week, active and hidden modules, plan, where the records
    are kept, who exported it and when.
  - One sheet per section that has records, with **every field**. Relations show names instead of ids (a crop's
    field, a service's machine), dates are real Excel dates, money has a number format, and each sheet has a frozen
    header row, filters and *Created* / *Updated* columns. Equipment adds *Warranty status*, *Next service*,
    *Service records* and *Total service cost*; crop fields add the number of crops.
  - **Finance summary** (total income, expenses, net, and totals per category), **Reminders** (what is overdue or due
    in the next 30 days) and, for the owner and managers of a synced farm, **Team** (members and pending invitations).
  Every list page also has an **Export to Excel** button for just that section (header-only when it is empty). The
  download button at
  the bottom of the sidebar does the same as the menu item. Anyone who can see the data can export it.
- **Download a backup** – everything in one JSON file that can be restored later.
- **Restore from a backup** – loads such a JSON file.
- **Move this browser's records to your account** – shown when signed in; copies records you saved in this
  browser before creating an account.

The workbook is built in the browser by `src/services/xlsx.js` (no library, nothing is uploaded). Text is
always written as text cells, so a value such as `=1+1` can never run as a formula in Excel.

### Automatic browser backups

Open **Browser backups** in the account menu (`#/backups`). For the current farm (the local workspace in local
mode, or each cloud farm when signed in) the app keeps the last 10 copies in the browser's IndexedDB, apart from
the live data in localStorage:

- one copy of how the farm looked **before your first change in a session**,
- one **automatic copy** about 15 seconds after you stop changing records, at most every 5 minutes,
- a copy **before every restore**, so a restore can itself be undone,
- **Back up now** for a copy of your own.

**Browser or cloud.** When signed in, the Backups page lets each person choose where copies are kept: **this
browser only** (the default) or **this browser and the cloud**. Cloud copies are saved to the `farm_backups` table
(migration `006`), so they survive a cleared browser and can be restored from another device. Every member of the
farm can see and download them, people who can edit the farm save them, owners and managers delete them, and the
newest 10 are kept (a database trigger removes older ones). Without migration 006 the app says which file to run
and keeps working with browser copies. In local mode the page suggests signing in for cloud copies. To switch the
cloud option off for everyone, for example for a plan without it, set `cloudBackupsAvailable = false` in
`src/config/backup.js`.

Each copy can be restored, downloaded as a JSON file (named like `fieldwise-backup-green-valley-2026-12-08.json`)
or deleted. Restoring puts the records of the copy back and replaces the current version of each one; records
added after the copy are kept, the same as **Restore from a backup**. Viewers can download copies but not restore
them. A switch on the page turns automatic copies off. The code is in `src/services/auto-backup.js` and
`src/ui/backups.js`.

**Knowing where the data is.** The top bar always says where records are kept ("Saved in this browser" in local
mode, "Synced to your account" when signed in) and the time of the last saved change. The Backups page adds a
**Data safety** card: where the records live, the last saved change, the latest copy in the browser, the latest
backup file downloaded, and whether the browser has agreed not to clear this site's data ("Back up now" asks it
to). In local mode, where the browser holds the only copy, the dashboard shows a **Keep a safe copy** reminder
when records exist and no backup file was downloaded for 14 days; "Remind me later" hides it for 7 days.

These copies live in the browser only: clearing the site's data removes them, and private windows may not allow
them. Download a file now and then for a copy that survives. The profile and region settings are not part of the
backup file.

## Plans: where records are kept

| | Free | Paid (`pro`) |
|---|---|---|
| Records | in this browser only | saved to your account (cloud sync) |
| Teams, invitations, tasks assigned to people | no | yes |
| Cloud backup copies | no | yes |
| Browser backups, backup files, reminders, Arabic | yes | yes |

The plan belongs to the farm (`farms.plan`, migration `007`). A signed-in person on a free farm still has an account
(sign-in, farm name, farm profile and weather settings stay there), but the **records** of the farm are saved in the
browser, one copy per farm, and never sent to the database. What each plan includes is in `src/config/plans.js`.

- **Existing farms.** Running `007` makes every existing farm `free`. The first time such a farm is opened in a
  browser, the records already in the account are **copied once** to that browser (nothing is deleted from the
  database) and from then on they are no longer synced. Every team member's browser gets its own copy and the copies
  drift apart. To keep a farm in the cloud, set it to paid in the SQL editor:
  `update public.farms set plan = 'pro' where id = '<farm id>';`
- **Who can change a plan.** Only someone using the SQL editor or the service role. A database trigger stops the app's
  API from changing it, and makes every farm created from the app `free`.
- **Not run yet.** Until `007` is run the app keeps every farm in the cloud, as before.
- **Payments are not connected.** Paid plans are not sold yet. When they are, the payment system should set `plan`.
- **What the database enforces.** Today only cloud backups (`farm_backups`) require a paid farm in the database. For
  cloud sync, teams and invitations the limit is applied by the app, so someone using the database API directly could
  still write records. Enforce it in the database (row-level security on the record tables) when payments go live.
- Records saved in the browser stay there after signing out. On a shared computer, clear the site's data.

## Payments (Paymob)

A farm owner pays for a **paid period** of one month or one year, in Egyptian pounds, on Paymob's page (card or mobile
wallet). Open **Plan and billing** in the account menu (`#/billing`). Prices are set in two places that must match:
`supabase/functions/_shared/billing.mjs` (what is charged, in piastres) and `src/config/billing.js` (what is shown);
`tests/billing.test.js` fails if they differ. Current prices: 199 EGP a month, 1,990 EGP a year. **Change them to your own.**

How it works:

1. The app calls the `create-checkout` Edge Function with the farm id and the period. The function checks that the
   caller owns the farm, takes the price from its own table (the browser sends no amount), saves a `pending` row in
   `farm_payments`, creates a Paymob *intention* and returns the checkout link. The app opens it.
2. The person pays on Paymob and comes back to `app.html?payment=return#/billing`. The app waits (up to about a minute)
   for the plan to change.
3. Paymob calls the `paymob-webhook` function. It checks the HMAC signature, that the payment is known, and that the
   amount and currency are the ones saved; then `apply_farm_payment` marks the payment paid and sets
   `plan = 'pro'` and `plan_expires_at` (one month or one year after the later of now and the current end date). The
   database function does nothing the second time it is called for the same payment, so a repeated callback is safe.
4. The farm syncs to the account while `plan_expires_at` is in the future. After it, the farm is free again: the app
   continues from the copy of the records that a paid farm also keeps in each browser, and nothing is deleted from
   the account. When a farm becomes paid, the app loads its records from the account and offers to upload the ones that
   were only in the browser.

Set up (about 20 minutes):

1. In Paymob (Egypt): note the **secret key** and **public key** (Settings → Developers), create a card integration
   (and a mobile-wallet one if you want wallets) and note their **integration ids**, and note the **HMAC secret**.
   Start in **test mode** with test keys and test integration ids.
2. Run `supabase/migrations/008_billing.sql` (after 001-007).
3. Set the secrets and deploy the functions with the Supabase CLI:
   ```
   supabase secrets set PAYMOB_SECRET_KEY=... PAYMOB_PUBLIC_KEY=... PAYMOB_HMAC_SECRET=... \
     PAYMOB_INTEGRATION_IDS=1234,5678 APP_URL=https://your-site.example
   supabase functions deploy create-checkout
   supabase functions deploy paymob-webhook --no-verify-jwt
   ```
   (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.)
4. In the Paymob dashboard set the *Transaction processed callback* of the integration to
   `https://<project-ref>.supabase.co/functions/v1/paymob-webhook`. The app also sends this address with every payment.
5. Pay with a Paymob **test card** from a test farm and check: the payment row becomes `paid`, the farm shows the end
   date, and the topbar says "Synced to your account". Only then switch to live keys and ids.

What is tested and what is not: the signature check, the callback and checkout handlers, the amount and currency
checks, the owner-only rule, the SQL functions (on real PostgreSQL) and the app's pages are tested without Paymob.
**Nothing here has been run against Paymob itself**: the request and callback formats follow Paymob's published
documentation, so run the test-mode payment in step 5 before taking real money.

Limits: paid periods **do not renew by themselves** (the app warns 14 days before the end); refunds and
chargebacks are handled by hand in Paymob and, if needed, with an `update` on `farms.plan_expires_at` in the SQL editor
(the webhook logs a reversal but does not change the plan); receipts come from Paymob; a farm set to `pro` by hand with
no end date is never charged. Only the owner can pay.

## Load test

The load-test kit (`scripts/load-test/`) builds fake data and measures. One run on PostgreSQL 16 with the real migrations
`001`-`008`, **7,000 users, 14,000 farms, 30,000 memberships and 4.3 million records (1.3 GB)**, including 30 farms of
about 60,000 records and one of about 280,000. Everything ran on one shared virtual CPU with 4 GB of memory, so the numbers
are for comparing before and after, not what Supabase will do. Row security was on, as the app uses it.

| | Before | After (migration `009` and paging) |
|---|---|---|
| Load one farm of 25,000 records | 3.3 s | 72 ms |
| Load one farm of 220,000 records | **210 s** | 2.7 s |
| Open a farm, 10 to 100 people at once | 20 opens a second | **370 opens a second** |
| List page with 20,000 records in the browser | tab crashed | 127 ms |
| Excel export of 220,000 records | failed (call stack overflow) | 4 s, 6.3 MB |

What was wrong, and the fix:

- **Row security ran a function for every row**, and the list of a person's farms read every farm in the database.
  Read policies now use `farm_id in (select my_farm_ids())`, worked out once per query (`009`). The checks that nothing else
  changed: for 80 people the rows they see in 6 tables equal what `farm_members` says, 60 people see exactly their farms and
  members, an outsider sees nothing of another farm, and a viewer or outsider still can not write.
- **The paging index lacked `id`**, so each page sorted the whole farm. `009` rebuilds the indexes in the order the app reads.
- **Lists drew every row.** They now show 100 at a time with "Show 100 more" (search, filter and sort start again at the
  top).
- **Excel export spread every row into `Math.max`**, which overflows the stack past about 120,000 rows. A sheet over
  Excel's own limit of 1,048,576 rows is now a clear error.

Other numbers: 2,000 sign-ups (each also creates a farm) take 146 ms; 10,000 records inserted under row security take
250 ms; the trigger keeps at most 10 cloud backups per farm.

Limits to know:

- **Free plan: about 20,000 records per farm.** Browser storage holds about 5 MB; after that the app says "Changes were
  not saved" and the person must export and clean up. This is the reason to move a growing farm to the paid plan.
- **Opening a paid farm still reads every record.** A farm of 220,000 records is 221 requests, which on a real network will
  take far longer than the 2.7 s measured next to the database. Page or search on the server before going much past the tens
  of thousands.
- **Not measured:** Supabase's own limits for your plan (database size, connections, requests), the API layer, network
  time, the Edge Functions and Paymob under load, and sign-in rate limits. Check them in the Supabase dashboard.
- The test creates no real Supabase users: it used a stand-in for the `auth` schema.

## Arabic and right-to-left

Choose the language from the account menu (**العربية / English**). The choice is remembered in the browser; the
first time, an Arabic browser gets Arabic. In Arabic the page is right-to-left (`<html lang="ar" dir="rtl">`),
dates use Arabic month names with Western digits, and Excel exports use Arabic sheet and column names.

The app is written in English and English text is the key. `src/i18n/ar*.js` map it to Arabic, and
`src/i18n/i18n.js` translates the page and everything added to it later (text, placeholders, titles, toasts,
confirm dialogs). A text with no entry is shown in English, so nothing is ever blank. Rules:

- To translate a new text, add `"English text": "النص العربي"`. A key with `{}` is a sentence with other text filled
  in; `{1}`, `{2}` put the parts back in order, and `{1|bare}` drops a leading "ال". Counts that need Arabic number
  words go in `patterns` (see `days()` in `ar-messages.js`).
- Call `tr("...")` for text that is not shown on the page, such as a file name or a notification.
- Put `translate="no"` on an element to keep its text as typed (record names use it where needed).
- `tests/i18n.e2e.test.js` opens every page in Arabic and **fails if English text is left over**, apart from what the
  person typed and a few technical names, so a new English text needs its Arabic entry.
- Layout fixes for right-to-left are in `styles/rtl.css`, under `[dir="rtl"]`.

Not translated yet: the landing page, About, Terms, Privacy and Plans pages (they are separate static pages).

## Reminders

The bell in the top bar shows how many things are overdue or coming up, and `#/reminders` lists them. The dashboard
shows the first five. They are worked out from the records each time (nothing extra is stored):

- tasks that are not complete, by due date (the owner, managers and local mode see all tasks; others see the tasks
  assigned to them),
- equipment services due or overdue (by date or by engine hours) and warranties ending within 60 days,
- expected harvests of crops that are planned or growing,
- planting seasons that are about to start.

The page lets each person choose how far ahead to look (3, 7, 14 or 30 days) and switch on a **browser
notification**: one summary a day and farm, shown when Fieldwise is opened and something is overdue or due today.
The code is in `src/services/reminders.js` and `src/ui/reminders.js`.

Limits: notifications only appear while Fieldwise is open (some phones allow them only from a service worker).
Reminders when the app is closed, by push or email, need a service worker or a server function; they are not part of
this version.

## Landing page, plans and policies

`index.html` is the site root. Visitors see the landing page first (About, Plans, Privacy Policy, Terms
of Use, Contact); "Get started" opens the sign-up form (`app.html?mode=signup`) and "Sign in" opens the
app. Visitors who already have a saved session see a "Dashboard" button instead. To send them straight
to the app, set `autoOpenAppWhenSignedIn: true` in `src/config/site.js`.

E-mail confirmation and invitation links land on the site root (Supabase "Site URL"); the landing page
passes them on to `app.html` with their tokens, so nothing needs to change in Supabase. The old
`about.html` URL redirects to `index.html`. The policy links in the app point at `index.html#privacy`
and `index.html#terms`.

Before sharing the site, open `src/config/site.js` and set `operatorName` and `contactEmail`, and update
`lastUpdated` whenever you change the policies. Edit the `plans` there once you decide on
subscriptions: Fieldwise does not process payments, so the page says nothing is charged yet.

The policy texts are written from what the app actually does (accounts and records in Supabase;
Open-Meteo for weather and place search; Nager.Date for holidays; jsDelivr for the client library;
no analytics or advertising). A test fails if the app starts contacting a new outside host that the
privacy policy does not mention. They are a starting template, not legal advice: have them reviewed
for your country and business before relying on them.

## Look and feel

The landing page follows the system light/dark setting. The app is dark only: `styles/vercel.css` sits
on top of `app.css` and `tailwind.css` and restyles them (black surfaces, hairline borders, white primary
buttons, mono labels) and adds the motion: a short entrance animation when you open a page, stat numbers
that count up (dashboard cards and list summaries), hover and focus transitions, menu and toast
animations. It is skipped for visitors who ask their system for reduced motion.

The count-up (`src/ui/count-up.js`) never changes the number in the page: the real text stays for screen
readers and tests, and a CSS counter draws the 0 to N animation on top. It only runs in browsers that
support animating registered CSS properties, and only when the route changes, so data refreshes do not
replay it. Keep new components on the existing CSS variables so they inherit the look.

## Security notes

- `src/config/supabase-config.js` holds the project URL and the public (publishable) key. That key is
  meant for browsers; access is controlled by Row Level Security. Never put a `service_role` key or a
  GitHub token in this repo.
