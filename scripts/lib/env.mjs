import fs from 'node:fs';
import path from 'node:path';

export function loadEnv(root) {
  const envPath = path.join(root, '.env');
  const env = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const i = trimmed.indexOf('=');
      if (i === -1) continue;
      env[trimmed.slice(0, i).trim()] = trimmed.slice(i + 1).trim();
    }
  }
  // Real environment variables (GitHub Actions secrets, shell exports) win,
  // so the same script runs locally from .env and server-side from CI secrets.
  for (const key of Object.keys(env)) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const key of ['KIT_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'SEND_NOW']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return env;
}
