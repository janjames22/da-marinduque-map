# Testing and debugging

How to check the Intervention Map before a change goes out, and where to look when something breaks. Setup and deploying are in [`OPERATIONS.md`](../OPERATIONS.md). Its [When something goes wrong](../OPERATIONS.md#when-something-goes-wrong) table covers the messages people see on the site.

## Running the tests

| Command | What it checks | Needs |
|---|---|---|
| `npm run typecheck` | TypeScript across the project | Nothing |
| `npm test` | Unit tests in `tests/` (Vitest) | Nothing |
| `npm run test:e2e` | Browser tests in `e2e/` (Playwright), run at 1440 px | Nothing, as they use local mode |
| `npm run build` | The production build, then `scripts/check-bundle.ts` (nothing private, first-load size budget) | `.env.local` |
| `npm run build:demo` | The demo build, checked with `--demo` | Nothing |
| `npm run test:live` | What each role can and can't do on the real Supabase project | `.env.local` |
| `npm run test:e2e:live` | 18 browser tests against the real project, `e2e-live/` | `.env.local` |

Before every commit, run `npm run typecheck` and `npm test`. Run `npm run build` too when the build could be affected.

**The live tests touch the real database.** They make temporary `e2e-test-` accounts and records, then remove them. Run them when nobody is encoding, and choose **Stop opening on this** for a default view first. See [Proving it works](../OPERATIONS.md#proving-it-works).

**Running one test.** Name a file, or filter by name:

```
npx vitest run tests/export.test.ts
npx playwright test e2e/roads.spec.ts
npx playwright test -g "a plain move needs no reason"
```

**Known flaky test:** "a workbook is read under the site's security rules" fails if a run crosses midnight, because it reads the date once at the start. Run it again.

## Debugging locally

| Command | Use it for |
|---|---|
| `npm run dev` | The app against the real Supabase project |
| `npm run dev:local` | Local mode, with sample data in the browser and no database. Use it for changes to how screens look |
| `npm run dev:phone` | Local mode on your network (`--host`). Open the address it prints on a phone on the same Wi-Fi |
| `npm run dev:demo` | The demo site's build, with made-up names |

When something looks wrong:

1. **Open the browser's developer tools** (F12). The **Console** shows script errors. The **Network** tab shows failed requests to Supabase, with their status and response.
2. **For a page that breaks while drawing,** open **Details** on the "Something went wrong on this page" message. It names the error.
3. **For a failed Playwright test,** open the report with `npx playwright show-report`. The traces and screenshots are in `test-results/`. `npx playwright test --headed --debug` steps through a test in a visible browser.
4. **For data problems,** check the row in Supabase's Table Editor, and the audit log page in the app.
5. **Before going live,** try the change on a draft with `npm run deploy:preview`. Drafts are free, but each production deploy costs Netlify credits.

## Debugging email

Invites and password resets go out through Gmail SMTP. Setup is in [Invite emails](../OPERATIONS.md#invite-emails). If one doesn't arrive:

1. **Check spam** and mark the message as not spam.
2. **Check Supabase:** Authentication > Logs for a send error. Authentication > Rate Limits should be at least 30 emails an hour.
3. **Check the SMTP settings:** host `smtp.gmail.com`, port `587`, and the Gmail address as the sender and username. A changed Google password cancels the app password, so make a new one.
4. **If the link opens the wrong site,** check `APP_URL` and Supabase's Site URL and Redirect URLs.
5. **As a fallback,** use **Get a new link** on the person's row and send it to them privately.

## Adding a DMARC TXT record

DMARC tells receiving mail servers what to do with mail that claims to be from your domain but fails its checks. Gmail and Yahoo expect it from senders, and it keeps mail out of spam.

### Today: no record to add

The map sends from a `@gmail.com` address, and both sites are on `netlify.app`. **The office has no domain whose DNS it controls, so there is nowhere to add a DMARC record.** Google owns gmail.com's DNS and already publishes its DMARC record. Mail sent through `smtp.gmail.com` passes Google's own SPF, DKIM and DMARC checks, so nothing needs doing now.

### When the office gets its own domain

If the office gets a domain, such as `pao-marinduque.gov.ph`, and sends from it with a provider like Brevo (see [Invite emails](../OPERATIONS.md#invite-emails)), set these up in order at the domain's DNS host. **DMARC only passes once SPF or DKIM passes for the same domain**, so add it last.

1. **SPF:** one TXT record on the root of the domain (`@`) that lists who may send. The provider gives the exact value. For Brevo it is:

   | Type | Host/Name | Value |
   |---|---|---|
   | TXT | `@` | `v=spf1 include:spf.brevo.com ~all` |

   A domain can have only one SPF record. If one exists, add the `include:` to it.

2. **DKIM:** the CNAME or TXT records the provider shows under its domain settings. Copy them exactly, then press the provider's verify button.

3. **DMARC:** start in monitoring mode:

   | Type | Host/Name | Value | TTL |
   |---|---|---|---|
   | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc-reports@<your-domain>; fo=1` | 3600 |

   - `p=none` only reports and blocks nothing.
   - `rua=` is where the daily reports go. Use a mailbox someone reads, or a free report reader.
   - `fo=1` asks for a report on any failed check.
   - Some DNS hosts want the full name `_dmarc.<your-domain>` rather than `_dmarc`.

4. **Tighten it** after 2 to 4 weeks of clean reports. Change `p=none` to `p=quarantine`, which sends failing mail to spam. A few weeks later change it to `p=reject`, which refuses it.

### Checking the records

DNS changes can take up to a day to show. In PowerShell:

```
Resolve-DnsName -Type TXT _dmarc.<your-domain>
Resolve-DnsName -Type TXT <your-domain>
```

Or `nslookup -type=TXT _dmarc.<your-domain>`. Then send yourself a test invite. In Gmail, open it, choose **⋮ > Show original**, and look for `SPF: PASS`, `DKIM: PASS` and `DMARC: PASS`.

## See also

- [`OPERATIONS.md`](../OPERATIONS.md): setup, deploying, backups and restoring
- [`USER-GUIDE.md`](../USER-GUIDE.md): the guide for PAO and MAO staff
- [`STATUS.md`](../../STATUS.md): what's built, what's live, and the open items
