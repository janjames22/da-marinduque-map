// Puts the Edge Function behind the Users page on the project in .env.local. Supabase gives a function
// the project's keys itself, so none of them are sent from here.
//
// The first time, sign the Supabase command line in once: npx supabase@3 login
//
// It also sets the function's ALLOWED_ORIGINS secret: the sites that may call it and that email links
// may lead back to. That's APP_URL, the local dev server, and any extra addresses in ALLOWED_ORIGINS
// in .env.local, comma-separated (docs/SECURITY-PLAN.md, item 2).
//
// Usage: npm run deploy:functions
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { appUrl, loadEnv, projectUrl, run } from './lib/env';

// The dev server, vite preview, and the live tests' server (playwright.live.config.ts).
const DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:4173', 'http://localhost:5177'];

function allowedOrigins(app: string | undefined, extra: string | undefined): string[] {
  const listed = [app, ...(extra ?? '').split(','), ...DEV_ORIGINS]
    .map((entry) => entry?.trim())
    .filter((entry): entry is string => Boolean(entry))
    .map((entry) => new URL(entry).origin);
  return [...new Set(listed)];
}

const ROOT = resolve(import.meta.dirname, '..');

run(async () => {
  loadEnv();
  const ref = new URL(projectUrl()).hostname.split('.')[0];
  if (!appUrl()) console.warn('APP_URL is not set, so only the local dev server can use the Users page. Set it and deploy again.');
  const origins = allowedOrigins(appUrl(), process.env.ALLOWED_ORIGINS).join(',');
  const secret = spawnSync('npx', ['-y', 'supabase@3', 'secrets', 'set', `ALLOWED_ORIGINS=${origins}`, `--remote=${ref}`, '--yes'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true,
  });
  if (secret.status !== 0) {
    throw new Error('The ALLOWED_ORIGINS secret was not set. If it says you need to sign in, run: npx supabase@3 login');
  }
  console.log(`ALLOWED_ORIGINS: ${origins}`);
  const result = spawnSync('npx', ['-y', 'supabase@3', 'functions', 'deploy', 'admin-users', `--remote=${ref}`, '--no-verify-jwt', '--use-api', '--yes'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true,
  });
  if (result.status !== 0) {
    throw new Error('The function was not deployed. If it says you need to sign in, run: npx supabase@3 login');
  }
  console.log('\nDeployed. Check it with: npm run check:supabase');
});
