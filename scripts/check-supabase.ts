// Checks the settings of the hosted project that the migrations can't set, and that the data is as
// expected. Reads only. Prints no keys and no record data.
//
// With SUPABASE_ACCESS_TOKEN in .env.local (a personal access token from Account > Access Tokens), it
// also reads the project's Auth settings through the Management API (docs/SECURITY-PLAN.md, items 4,
// 11 and 14). Without one, it lists them to check by hand.
//
// Usage: npm run check:supabase
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { appUrl, connectDb, loadEnv, projectUrl, publicKey, run } from './lib/env';

type Result = { check: string; result: 'ok' | 'PROBLEM' | 'note'; detail: string };

run(async () => {
  loadEnv();
  const results: Result[] = [];
  const add = (check: string, passed: boolean, detail: string) => results.push({ check, result: passed ? 'ok' : 'PROBLEM', detail });

  const settings = await fetch(`${projectUrl()}/auth/v1/settings`, { headers: { apikey: publicKey() } });
  if (settings.ok) {
    const body = (await settings.json()) as { disable_signup?: boolean; external?: { email?: boolean } };
    add('Public sign-ups are off', body.disable_signup === true, body.disable_signup ? '' : 'Authentication > Sign In / Providers: turn off "Allow new users to sign up"');
    add('Email and password sign-in is on', body.external?.email === true, '');
  } else {
    add('Reading auth settings', false, `HTTP ${settings.status}. Check the URL and publishable key.`);
  }

  // A browser's preflight needs no login, and says whether the function is there at all.
  const usersFunction = await fetch(`${projectUrl()}/functions/v1/admin-users`, { method: 'OPTIONS' }).catch(() => null);
  add('The Users page function is deployed', usersFunction?.ok === true, usersFunction?.ok ? '' : 'Run npm run deploy:functions');
  const otherSite = await fetch(`${projectUrl()}/functions/v1/admin-users`, { method: 'OPTIONS', headers: { origin: 'https://example.com' } }).catch(() => null);
  const answersAnySite = otherSite?.headers.get('access-control-allow-origin');
  add('The Users page function only answers the map\'s own site', !answersAnySite, answersAnySite ? `It answers ${answersAnySite}. Run npm run deploy:functions` : '');

  await checkAuthConfig(add, (check, detail) => results.push({ check, result: 'note', detail }));

  const visitor = createClient(projectUrl(), publicKey(), { auth: { persistSession: false } });
  for (const table of ['interventions', 'interventions_v', 'audit_log', 'profiles', 'barangays']) {
    const { data, error } = await visitor.from(table).select('*').limit(1);
    add(`A visitor can't read ${table}`, Boolean(error) || data?.length === 0, error ? '' : 'The request ran. Check that it returned nothing.');
  }
  const { error: rpcError } = await visitor.rpc('member_names');
  add('A visitor can\'t call the app functions', Boolean(rpcError), '');

  const { data: bucket } = visitor.storage.from('intervention-photos').getPublicUrl('nothing.jpg');
  const photo = await fetch(bucket.publicUrl);
  add('Photos have no public address', !photo.ok, `HTTP ${photo.status}`);

  const db = await connectDb();
  try {
    const one = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
    const { rows: applied } = await db.query<{ file: string }>('select file from private.schema_migrations order by file');
    const expected = readdirSync(resolve(import.meta.dirname, '..', 'supabase', 'migrations')).filter((file) => file.endsWith('.sql'));
    const missing = expected.filter((file) => !applied.some((row) => row.file === file));
    add('Migrations applied', missing.length === 0, missing.length > 0 ? `Run npm run db:migrate. Missing: ${missing.join(', ')}` : applied.map((row) => row.file).join(', '));

    add('Every table has row-level security', (await one(`select count(*)::int as n from pg_tables where schemaname = 'public' and not rowsecurity`)) === 0, '');
    add('The photo bucket is private', (await one(`select count(*)::int as n from storage.buckets where id = 'intervention-photos' and not public`)) === 1, '');
    add('218 barangays', (await one('select count(*)::int as n from public.barangays')) === 218, '');

    const records = await one('select count(*)::int as n from public.interventions');
    add('Records loaded', records >= 199, `${records} records`);

    const admins = await one(`select count(*)::int as n from public.profiles where role = 'admin' and deactivated_at is null`);
    results.push({ check: 'At least one Admin', result: admins > 0 ? 'ok' : 'note', detail: `${admins} active. Add the first with npm run users.` });
  } finally {
    await db.end();
  }

  if (!appUrl()) results.push({ check: 'APP_URL', result: 'note', detail: 'Not set yet, so invite links go to the project\'s Site URL.' });

  const app = appUrl();
  if (app) {
    const site = await fetch(app, { method: 'HEAD' }).catch(() => null);
    add('The site sends HSTS', Boolean(site?.headers.get('strict-transport-security')), site ? '' : `Could not reach ${app}`);
  }

  console.table(results);
  if (results.some((result) => result.result === 'PROBLEM')) process.exitCode = 1;
});

// What the Management API calls each Auth setting, and what it should be.
interface AuthConfig {
  disable_signup?: boolean;
  mailer_autoconfirm?: boolean;
  mailer_secure_email_change_enabled?: boolean;
  password_min_length?: number;
  password_hibp_enabled?: boolean;
  rate_limit_email_sent?: number;
  mfa_totp_enroll_enabled?: boolean;
}

async function checkAuthConfig(add: (check: string, passed: boolean, detail: string) => void, note: (check: string, detail: string) => void) {
  const manual = [
    ['Email confirmation is on', 'Authentication > Sign In / Providers > Email: "Confirm email" on'],
    ['Secure email change is on', 'Authentication > Sign In / Providers > Email: "Secure email change" on'],
    ['Passwords are at least 8 characters', 'Authentication > Sign In / Providers > Email: minimum password length 8'],
    ['Leaked passwords are refused', 'Authentication > Sign In / Providers > Email: "Prevent use of leaked passwords" on'],
  ];
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!token) {
    for (const [check, where] of manual) note(check, `Check by hand: ${where}. Or add SUPABASE_ACCESS_TOKEN to check it here.`);
    return;
  }
  const ref = new URL(projectUrl()).hostname.split('.')[0];
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
  if (!response?.ok) {
    add('Reading the Auth settings', false, `HTTP ${response?.status ?? 'no answer'}. Check SUPABASE_ACCESS_TOKEN.`);
    return;
  }
  const config = (await response.json()) as AuthConfig;
  add(manual[0][0], config.mailer_autoconfirm === false, config.mailer_autoconfirm === false ? '' : manual[0][1]);
  add(manual[1][0], config.mailer_secure_email_change_enabled === true, config.mailer_secure_email_change_enabled ? '' : manual[1][1]);
  add(manual[2][0], (config.password_min_length ?? 0) >= 8, `${config.password_min_length ?? 'unknown'}. ${(config.password_min_length ?? 0) >= 8 ? '' : manual[2][1]}`.trim());
  add(manual[3][0], config.password_hibp_enabled === true, config.password_hibp_enabled ? '' : `${manual[3][1]} (a paid plan setting)`);
  add('Public sign-ups are off (Management API)', config.disable_signup === true, '');
  note('Emails an hour', `${config.rate_limit_email_sent ?? 'unknown'}. 30 is plenty for invites and resets (Authentication > Rate Limits).`);
  note('Two-step sign-in (TOTP)', config.mfa_totp_enroll_enabled ? 'On. Admins can add it to their account.' : 'Off. Consider turning it on for Admins (Authentication > Multi-Factor).');
}
