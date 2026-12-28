/**
 * Read-only Vercel KV subscriber count report (prints COUNTS ONLY, never keys/secrets/PII).
 *
 * Usage:
 *   1. vercel login && vercel link
 *   2. vercel env pull .env.vercel.local
 *   3. node scripts/kv-report.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env.vercel.local'));
loadEnvFile(path.resolve(process.cwd(), '.env.local'));

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;

if (!KV_URL || !KV_TOKEN) {
  console.error('Missing KV_REST_API_URL or KV_REST_API_TOKEN.');
  console.error('Run: vercel env pull .env.vercel.local');
  process.exit(1);
}

async function kvCommand(...args) {
  const res = await fetch(KV_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error(`KV REST error: HTTP ${res.status}`);
  }
  const data = await res.json();
  if (data.error) throw new Error('KV REST command failed');
  return data.result;
}

function parseJsonValue(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  const nowMs = Date.now();
  const ONLINE_WINDOW_MS = 15 * 60 * 1000;

  const [licenseKeys, trialKeys, reqKeys, rawConfig, rawLegacyToggle] = await Promise.all([
    kvCommand('KEYS', 'license:*'),
    kvCommand('KEYS', 'trial:*'),
    kvCommand('KEYS', 'req:*'),
    kvCommand('GET', 'config:system'),
    kvCommand('GET', 'config:trial_enabled'),
  ]);

  const lKeys = Array.isArray(licenseKeys) ? licenseKeys : [];
  const tKeys = Array.isArray(trialKeys) ? trialKeys : [];
  const rKeys = Array.isArray(reqKeys) ? reqKeys : [];

  const [licenseVals, trialVals, reqVals] = await Promise.all([
    lKeys.length ? kvCommand('MGET', ...lKeys) : [],
    tKeys.length ? kvCommand('MGET', ...tKeys) : [],
    rKeys.length ? kvCommand('MGET', ...rKeys) : [],
  ]);

  const stats = {
    total_records: 0,
    paid_total: 0,
    paid_active: 0,
    paid_expired: 0,
    paid_suspended: 0,
    paid_pending_review: 0,
    trial_total: 0,
    trial_active: 0,
    trial_expired: 0,
    trial_suspended: 0,
    activated_devices: 0,
    online_now_15m: 0,
    pending_requests: 0,
    config_system: parseJsonValue(rawConfig),
    legacy_trial_enabled: parseJsonValue(rawLegacyToggle),
    generated_at: new Date(nowMs).toISOString(),
  };

  function classify(rec, isTrial) {
    if (!rec) return;
    stats.total_records += 1;
    if (Array.isArray(rec.activated_devices)) {
      stats.activated_devices += rec.activated_devices.length;
    }
    const lastSeenMs = rec.last_seen ? new Date(rec.last_seen).getTime() : NaN;
    if (!Number.isNaN(lastSeenMs) && nowMs - lastSeenMs <= ONLINE_WINDOW_MS) {
      stats.online_now_15m += 1;
    }

    const rawStatus = rec.subscription_status || rec.status;
    const expiryIso = rec.expires_at || rec.expiry_date;
    const expiryMs = expiryIso ? new Date(expiryIso).getTime() : NaN;
    const isExpired = !Number.isNaN(expiryMs) && nowMs > expiryMs;

    if (isTrial) {
      stats.trial_total += 1;
      if (rawStatus === 'suspended' || rawStatus === 'disabled') stats.trial_suspended += 1;
      else if (isExpired) stats.trial_expired += 1;
      else stats.trial_active += 1;
    } else {
      stats.paid_total += 1;
      if (rawStatus === 'suspended' || rawStatus === 'disabled') stats.paid_suspended += 1;
      else if (rawStatus === 'pending_review') stats.paid_pending_review += 1;
      else if (isExpired) stats.paid_expired += 1;
      else stats.paid_active += 1;
    }
  }

  for (const raw of licenseVals) classify(parseJsonValue(raw), false);
  for (const raw of trialVals) classify(parseJsonValue(raw), true);
  for (const raw of reqVals) {
    const req = parseJsonValue(raw);
    if (req && req.status !== 'approved') stats.pending_requests += 1;
  }

  console.log(JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error('KV report failed:', err.message);
  process.exit(1);
});
