# Security plan

| | |
|---|---|
| **Document** | How the Intervention Map is kept safe from attack, item by item |
| **Status** | Built on branch `security-hardening`. Not yet live: see [Going live](#going-live) |
| **Started** | 2026-11-30 |
| **Related** | [`STATUS.md`](../STATUS.md), [`OPERATIONS.md`](OPERATIONS.md), [`testing/TESTING-AND-DEBUGGING.md`](testing/TESTING-AND-DEBUGGING.md) |

## Summary

The owner asked for 18 protections. A read-only audit on 2026-11-30 checked each against the code, and found most already in place:

- **Row-level security** is on for every table.
- **SQL:** every query that's built in code uses `format(%I)` for names and parameters for values.
- **Roles** are enforced by the database, not the screens.
- **Secrets:** the build fails if any secret ends up in the website.
- **Content Security Policy:** only the site's own scripts run.
- **Passwords** are hashed by Supabase Auth.
- **Webhooks:** there are none.

The work below closes the gaps the audit found, in steps S1 to S6. Applying the database migration and the function to the live project is done by the owner, after a backup.

## The 18 items

| # | Item | What was there | What this plan adds | Step | Done |
|---|---|---|---|---|---|
| 1 | Enable RLS | RLS on all tables, policies only for signed-in members, anon gets nothing | The new `function_calls` table has RLS too. `force row level security` is left off on purpose (see below) | S3 | Yes |
| 2 | Tighten CORS | The `admin-users` function answered any site (`*`) | Only the addresses in the `ALLOWED_ORIGINS` secret, and email links lead only back to them. `check:supabase` checks it | S2 | Yes |
| 3 | Parameterized SQL | All dynamic SQL uses `format(%I)` over fixed lists, and scripts pass values as `$1` | A rule in `CLAUDE.md` to keep it that way | S0 | Yes |
| 4 | Verify email address | Accounts are invite only, and the invite link confirms the address | `npm run check:supabase` checks that email confirmation and secure email change are on | S5 | Yes |
| 5 | Keep tokens out of local storage | The login session stayed in `localStorage` | The session is kept in `sessionStorage`, so it ends when the tab closes. Signing out ends it on every device | S1 | Yes |
| 6 | Hide .env files from git | `.gitignore` covers `.env` and `.env.*`, and no env file was ever committed | Nothing needed | – | Yes |
| 7 | Validate form inputs | Number, colour and coordinate checks, but no length limits on text | Length limits in the database and on every text field | S3 | Yes |
| 8 | Protect admin routes | Each page checked the role, and the database refuses anyone else | One shared `RequireRole` guard for the admin and work pages | S1 | Yes |
| 9 | Disable production debugging | No sourcemaps, but `console` calls and raw error text reached users | Production builds drop `console.log` and `debugger`, and screens show plain messages instead of backend errors | S1 | Yes |
| 10 | Server-side API secrets | The secret key is only used by scripts and the Edge Function, and `scripts/check-bundle.ts` blocks it from the website | Nothing needed | – | Yes |
| 11 | Rate-limit requests | Only Supabase Auth's own limits | At most 60 calls a minute per Admin to `admin-users`, counted in the database, and the Auth limits checked | S2, S5 | Yes |
| 12 | Validate file uploads | Photos: type, 10 MB and a private bucket. Imports had no size limit, and a KMZ could unpack to any size | Imports at most 20 MB, KMZ at most 200 files and 50 MB unpacked, and photos checked by their content, not just their name | S4 | Yes |
| 13 | Keep sensitive data out of logs | No tokens or passwords logged | The error screen logs only the message, not the record data. The `function_calls` table records who asked for a sign-in link, never the link | S1, S2 | Yes |
| 14 | Hash passwords securely | Supabase Auth stores bcrypt hashes. The app never sees one | The 8-character minimum and the leaked-password check are checked on the server too | S5 | Yes |
| 15 | Verify webhook signatures | There are no webhooks | A rule in `CLAUDE.md`: any future webhook checks its signature before reading the body | S0 | Yes |
| 16 | Server-side permissions | Roles enforced by RLS and in every database function | Fixes the one gap: an Encoder could attach another record's photo | S3 | Yes |
| 17 | Block cross-site scripting | Every value in popups is escaped, and the CSP only allows the site's own scripts | Images only from the map tile hosts and Supabase, plus HSTS | S1 | Yes |
| 18 | Update dependencies | `npm audit` clean on 2026-11-30, but no automatic checks | Dependabot, and a GitHub check that runs the tests and `npm audit` | S6 | Yes |

## Steps

### S1. Website

- `netlify.toml`:
  - Adds `Strict-Transport-Security`.
  - `img-src` only allows the site itself, Supabase and the two map tile hosts.
- `vite.config.ts`: production builds drop `debugger` and `console.log`, `console.info` and `console.debug`, and publish no sourcemaps.
- `data/supabase-client.ts`: the session is kept in `sessionStorage`. Signing out (`AuthGate.tsx`) ends the session everywhere.
- `overview/PageState.tsx` and `data/supabase-store.ts`: in production, screens show a plain message, not the database's error text.
- `src/app/auth/RequireRole.tsx`: one guard for pages limited to a role.

### S2. The `admin-users` function

- CORS only answers addresses in the `ALLOWED_ORIGINS` secret.
- `redirect_to` has to be one of those addresses too.
- Request bodies are at most 10 KB, and names and emails have length limits.
- Upstream error text is replaced with fixed messages.
- At most 60 calls a minute per Admin, counted in the database (`note_function_call`). The live tests make about 30 in quick succession, so a lower limit would stop them.

### S3. Migration `0015_security.sql`

- Length limits on the text columns.
- A photo row has to point at a file stored under its own record.
- `undismiss_flag` refuses deleted records.
- The table and function behind the S2 rate limit.

### S4. Upload limits

- Imports: at most 20 MB per file. A KMZ may hold at most 200 files and unpack to at most 50 MB.
- Photos: the first bytes have to match JPEG, PNG, WebP or HEIC.

### S5. Auth settings check

When `SUPABASE_ACCESS_TOKEN` is in `.env.local`, `npm run check:supabase` reads the live project's Auth settings and flags any of these as a `PROBLEM`:

- sign-ups are open
- the minimum password length is under 8
- email confirmation is off
- secure email change is off
- leaked-password protection is off

Without the token, it prints them as a list to check by hand.

### S6. Dependencies

- `.github/dependabot.yml` asks for npm updates weekly.
- `.github/workflows/ci.yml` runs the typecheck, the unit tests and `npm audit` on every push.
- `xlsx` comes from the SheetJS CDN, not npm, so Dependabot can't see it. Check https://cdn.sheetjs.com for new versions by hand.

## What this plan doesn't do, and why

- **`force row level security`.** The audit trigger and the database functions run as the table owner on purpose, to write the audit log and the columns nobody may write directly. Forcing the policies on the owner would stop them. Signed-in people never act as the owner, so RLS already applies to everyone who uses the site.

- **Cookies instead of browser storage for the session.** A cookie that scripts can't read needs a server between the browser and Supabase, and this site has none. Keeping the session in `sessionStorage` behind a strict CSP is the practical limit.
- **`style-src 'unsafe-inline'`.** Leaflet places every map element with inline styles, so the map can't work without it. Styles can't run scripts.

## Going live

The website changes go live with `npm run deploy`. The database and function changes need the owner, in this order:

1. `npm run backup`
2. `npm run db:migrate`, which applies `0015_security.sql`
3. `npm run deploy:functions`, with `APP_URL` set in `.env.local`. It sets the `ALLOWED_ORIGINS` secret itself (see [`OPERATIONS.md`](OPERATIONS.md#deploying))
4. `npm run deploy` for the website
5. `npm run check:supabase` (add `SUPABASE_ACCESS_TOKEN` to check the Auth settings) and `npm run test:live`

The function needs the migration first, as it counts each call in the database. Until both are live, the Users page keeps working with the old function.
