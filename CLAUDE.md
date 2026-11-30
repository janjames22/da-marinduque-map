# CLAUDE.md

Guidance for Claude Code in this repository.

## What this is

The DA Marinduque Intervention Map is a web GIS for DA interventions across Marinduque's 218 barangays. It's built with React 19, Vite, TypeScript, Leaflet and Zustand. It runs on Supabase (Postgres with PostGIS, Auth, Storage, Realtime and the `admin-users` Edge Function) and is hosted on Netlify.

**Read [`STATUS.md`](STATUS.md) first.** It has the current state, the open items and the work log. The spec is [`docs/spec/DA-Marinduque-Intervention-Map-Spec.md`](docs/spec/DA-Marinduque-Intervention-Map-Spec.md).

## Layout

- `src/app/`: the app shell, sign-in (`auth/`), routes, the sidebar and top bar (`shell/`), and the CSS design tokens
- `src/modules/intervention-map/`: everything specific to interventions, such as `map/`, `edit/`, `dashboard/`, `records/`, `import/`, `export/`, `reports/` and `admin/`
- `src/modules/intervention-map/data/store.ts`: the `DataStore` interface. Screens talk only to the store, never to Supabase directly. A local store (`local-store.ts`) and a Supabase store (`supabase-store.ts`) both implement it and pass the same tests.
- `supabase/migrations/`: numbered SQL migrations. Who may do what, the QA flags and the audit log are enforced in the database. `supabase/functions/` holds the Edge Function.
- `scripts/`: tsx tools for seeding, migrating, backups, users, deploys and the bundle check
- `tests/`: Vitest unit tests. `e2e/`: Playwright tests in local mode. `e2e-live/`: Playwright tests against the real project.
- `docs/`, `design/` (tokens and canvas source), `data/source/` (the RAED seed CSV)

## Commands

```
npm run dev              # app against the real Supabase project (needs .env.local)
npm run build:local-seed # once, before dev:local and test:e2e
npm run dev:local        # local mode: sample data in the browser, no database
npm run dev:demo         # demo build with made-up names
npm run typecheck
npm test                 # Vitest
npx vitest run tests/export.test.ts
npm run test:e2e         # Playwright, desktop at 1440 px and mobile
npx playwright test e2e/roads.spec.ts
npm run build            # tsc, vite build, then scripts/check-bundle.ts
```

`npm run test:live` and `npm run test:e2e:live` **touch the real database**. They make temporary `e2e-test-` accounts and records, then remove them. Only run them when asked.

## Rules

- **Before every commit,** run `npm run typecheck` and `npm test`. Also run `npm run build` when the build could be affected.
- **Update `STATUS.md` in the same commit,** then push right away. Branch names, `--no-ff` merges and commit message style are in `STATUS.md` → "How we commit and push".
- **Never edit an applied migration.** A database change goes in a new numbered file. `STATUS.md` says which one was applied last.
- **Never commit or print secrets.** `.env.local` stays ignored. Server-only keys (`SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL`) never get a `VITE_` prefix, because `VITE_` values are built into the website.
- **Beneficiary names are private.** `data/local/`, `backups/` and `exports/` are gitignored. The demo site uses only made-up data and reads no settings files.
- **SQL is always parameterized.** Values go in as `$1` parameters, and names built in SQL use `format('%I', …)` over fixed lists. Never build SQL by joining strings.
- **Any future webhook checks its signature** (HMAC with a secret, compared in constant time) before it reads the body or acts on it.
- **Security work is tracked in [`docs/SECURITY-PLAN.md`](docs/SECURITY-PLAN.md).** Keep its table current.
- **Don't deploy to production** (`npm run deploy`) unless the owner asks. Use `npm run deploy:preview` for a draft.
- **Office name:** screens say "Intervention Map" with "Provincial Agriculture Office Marinduque" underneath. Report PDFs keep the full "Department of Agriculture – Provincial Agriculture Office, Marinduque" header.
- **Write docs the way the repo does:** plain English, short sentences, and absolute dates.

## More

- Setup, deploying and backups: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- Tests and debugging: [`docs/testing/TESTING-AND-DEBUGGING.md`](docs/testing/TESTING-AND-DEBUGGING.md)
- UI/UX roadmap and design brief: [`docs/UI-UX-ROADMAP.md`](docs/UI-UX-ROADMAP.md), [`docs/DESIGN-BRIEF.md`](docs/DESIGN-BRIEF.md)
- User guide: [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md)
