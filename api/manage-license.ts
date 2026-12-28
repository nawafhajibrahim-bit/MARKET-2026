/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { kv } from '@vercel/kv';

export type BillingMode = 'trial' | 'paid_only' | 'annual_promo';
export type SubscriptionStatus = 'active' | 'expired' | 'pending_review' | 'suspended';
export type PlanType = 'annual' | 'trial' | 'custom';

type SystemBillingConfig = {
    free_access_enabled: boolean;
    billing_mode: BillingMode;
    trial_duration_days: number;
    default_plan_duration_days: number;
    updated_at: string;
};

type ApiRequest = {
    method?: string;
    body: {
        admin_secret?: string;
        action?:
            | 'save'
            | 'list'
            | 'stats'
            | 'clear-devices'
            | 'delete'
            | 'toggle-trial'
            | 'get-config'
            | 'save-config'
            | 'extend-annual';
        license_key?: string;
        expiry_date?: string;
        status?: string;
        subscription_status?: SubscriptionStatus;
        plan_type?: PlanType;
        starts_at?: string;
        merchant_name?: string;
        phone?: string;
        max_devices?: number;
        timestamp?: string;
        enabled?: boolean;
        days?: number;
        config?: Partial<SystemBillingConfig>;
    };
};

type ApiResponse = {
    status: (code: number) => {
        json: (body: unknown) => unknown;
    };
};

const DEFAULT_CONFIG: SystemBillingConfig = {
    free_access_enabled: true,
    billing_mode: 'trial',
    trial_duration_days: 30,
    default_plan_duration_days: 365,
    updated_at: new Date(0).toISOString(),
};

const ONLINE_WINDOW_MS = 15 * 60 * 1000;

function safeCompare(a: string, b: string): boolean {
    const aHash = crypto.createHash('sha256').update(a).digest();
    const bHash = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(aHash, bHash);
}

function normalizeConfig(raw: any, legacyTrialEnabled: any): SystemBillingConfig {
    const legacyEnabled = legacyTrialEnabled === false ? false : true;
    const modeRaw = raw?.billing_mode;
    const billing_mode: BillingMode =
        modeRaw === 'paid_only' || modeRaw === 'annual_promo' || modeRaw === 'trial'
            ? modeRaw
            : DEFAULT_CONFIG.billing_mode;

    const trialDaysNum = Number(raw?.trial_duration_days);
    const planDaysNum = Number(raw?.default_plan_duration_days);

    return {
        free_access_enabled:
            typeof raw?.free_access_enabled === 'boolean' ? raw.free_access_enabled : legacyEnabled,
        billing_mode,
        trial_duration_days:
            Number.isFinite(trialDaysNum) && trialDaysNum >= 1 && trialDaysNum <= 3650
                ? Math.floor(trialDaysNum)
                : DEFAULT_CONFIG.trial_duration_days,
        default_plan_duration_days:
            Number.isFinite(planDaysNum) && planDaysNum >= 1 && planDaysNum <= 3650
                ? Math.floor(planDaysNum)
                : DEFAULT_CONFIG.default_plan_duration_days,
        updated_at: typeof raw?.updated_at === 'string' ? raw.updated_at : DEFAULT_CONFIG.updated_at,
    };
}

async function readBillingConfig(): Promise<SystemBillingConfig> {
    const [systemRaw, legacyTrialEnabled] = await Promise.all([
        kv.get<any>('config:system').catch(() => null),
        kv.get<any>('config:trial_enabled').catch(() => null),
    ]);
    return normalizeConfig(systemRaw, legacyTrialEnabled);
}

function computeSubscriptionStatus(record: any, nowMs: number): SubscriptionStatus {
    const rawStatus = record?.subscription_status || record?.status;
    if (rawStatus === 'suspended' || rawStatus === 'disabled') return 'suspended';
    if (rawStatus === 'pending_review') return 'pending_review';
    const expiryIso = record?.expires_at || record?.expiry_date;
    const expiryMs = expiryIso ? new Date(expiryIso).getTime() : NaN;
    if (!Number.isNaN(expiryMs) && nowMs > expiryMs) return 'expired';
    return 'active';
}

function enrichRecord(record: any, type: 'license' | 'trial', nowMs: number) {
    const expiresAt = record?.expires_at || record?.expiry_date || '';
    const startsAt = record?.starts_at || record?.start_date || '';
    const subscription_status = computeSubscriptionStatus(record, nowMs);
    const plan_type: PlanType =
        record?.plan_type === 'annual' || record?.plan_type === 'trial' || record?.plan_type === 'custom'
            ? record.plan_type
            : type === 'trial'
            ? 'trial'
            : 'annual';
    const lastSeenMs = record?.last_seen ? new Date(record.last_seen).getTime() : NaN;
    const is_online = !Number.isNaN(lastSeenMs) && nowMs - lastSeenMs <= ONLINE_WINDOW_MS;

    return {
        ...record,
        type,
        merchant_name:
            type === 'trial'
                ? record?.merchant_name || 'تجربة مجانية'
                : record?.merchant_name || '',
        phone: record?.phone || '',
        starts_at: startsAt,
        expires_at: expiresAt,
        expiry_date: expiresAt,
        plan_type,
        subscription_status,
        status: record?.status || (subscription_status === 'suspended' ? 'suspended' : 'active'),
        last_seen: record?.last_seen || null,
        is_online,
    };
}

function buildStats(licenses: Record<string, any>, pendingRequestsCount: number, nowMs: number) {
    let paid_total = 0;
    let paid_active = 0;
    let paid_expired = 0;
    let paid_suspended = 0;
    let paid_pending_review = 0;

    let trial_total = 0;
    let trial_active = 0;
    let trial_expired = 0;
    let trial_suspended = 0;

    let activated_devices = 0;
    let online_now_15m = 0;

    for (const record of Object.values(licenses)) {
        const isTrial = record.type === 'trial';
        const subStatus: SubscriptionStatus = record.subscription_status || computeSubscriptionStatus(record, nowMs);
        activated_devices += Array.isArray(record.activated_devices) ? record.activated_devices.length : 0;

        const lastSeenMs = record.last_seen ? new Date(record.last_seen).getTime() : NaN;
        if (!Number.isNaN(lastSeenMs) && nowMs - lastSeenMs <= ONLINE_WINDOW_MS) {
            online_now_15m += 1;
        }

        if (isTrial) {
            trial_total += 1;
            if (subStatus === 'active') trial_active += 1;
            else if (subStatus === 'expired') trial_expired += 1;
            else if (subStatus === 'suspended') trial_suspended += 1;
        } else {
            paid_total += 1;
            if (subStatus === 'active') paid_active += 1;
            else if (subStatus === 'expired') paid_expired += 1;
            else if (subStatus === 'suspended') paid_suspended += 1;
            else if (subStatus === 'pending_review') paid_pending_review += 1;
        }
    }

    return {
        total_records: paid_total + trial_total,
        paid_total,
        paid_active,
        paid_expired,
        paid_suspended,
        paid_pending_review,
        trial_total,
        trial_active,
        trial_expired,
        trial_suspended,
        total_active: paid_active + trial_active,
        total_expired: paid_expired + trial_expired,
        total_suspended: paid_suspended + trial_suspended,
        activated_devices,
        online_now_15m,
        pending_requests: pendingRequestsCount,
        online_window_minutes: 15,
        generated_at: new Date(nowMs).toISOString(),
    };
}

async function mgetChunked(keys: string[], chunkSize = 100): Promise<any[]> {
    const results: any[] = [];
    for (let i = 0; i < keys.length; i += chunkSize) {
        const chunk = keys.slice(i, i + chunkSize);
        const vals = await kv.mget<any[]>(...chunk);
        results.push(...vals);
    }
    return results;
}

function safeParseRecord(raw: any): any {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }
    return null;
}

function sanitizeKvError(err: unknown): string {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('missing required environment') || lower.includes('kv_rest_api_url') || lower.includes('kv_rest_api_token')) {
        return 'KV error: Missing KV_REST_API_URL or KV_REST_API_TOKEN in Vercel.';
    }
    if (lower.includes('unauthorized') || lower.includes('wrongpass') || lower.includes('401')) {
        return 'KV error: Invalid KV_REST_API_TOKEN (authentication failed).';
    }
    if (lower.includes('limit') || lower.includes('quota') || lower.includes('max requests') || lower.includes('429')) {
        return 'KV error: Redis/Upstash request quota exceeded.';
    }
    if (lower.includes('archived') || lower.includes('paused') || lower.includes('not found') || lower.includes('enotfound') || lower.includes('fetch failed')) {
        return 'KV error: Database unreachable (may be paused/archived in Vercel Storage or Upstash).';
    }
    if (lower.includes('wrongtype')) {
        return 'KV error: Unexpected Redis key type (WRONGTYPE).';
    }
    return `KV error: ${msg.replace(/https?:\/\/\S+/g, '[url]').slice(0, 140)}`;
}

async function fetchAllRecordsAndStats() {
    if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
        throw new Error('Missing required environment variables: KV_REST_API_URL or KV_REST_API_TOKEN');
    }

    const nowMs = Date.now();
    const [licenseKeys, trialKeys, reqKeys, system_config] = await Promise.all([
        kv.keys('license:*'),
        kv.keys('trial:*'),
        kv.keys('req:*'),
        readBillingConfig(),
    ]);

    const licenses: Record<string, any> = {};

    if (licenseKeys.length > 0) {
        const licenseValues = await mgetChunked(licenseKeys);
        licenseKeys.forEach((key, i) => {
            const data = safeParseRecord(licenseValues[i]);
            if (data) {
                licenses[key.replace('license:', '')] = enrichRecord(data, 'license', nowMs);
            }
        });
    }

    if (trialKeys.length > 0) {
        const trialValues = await mgetChunked(trialKeys);
        trialKeys.forEach((key, i) => {
            const data = safeParseRecord(trialValues[i]);
            if (data) {
                licenses[key] = enrichRecord(data, 'trial', nowMs);
            }
        });
    }

    let pendingRequestsCount = 0;
    if (reqKeys.length > 0) {
        const reqValues = await mgetChunked(reqKeys);
        reqValues.forEach((raw) => {
            const r = safeParseRecord(raw);
            if (r && r.status !== 'approved') pendingRequestsCount += 1;
        });
    }

    const stats = buildStats(licenses, pendingRequestsCount, nowMs);
    return { licenses, stats, system_config };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const {
        admin_secret,
        action = 'save',
        license_key,
        expiry_date,
        status,
        subscription_status,
        plan_type,
        starts_at,
        merchant_name,
        phone,
        max_devices,
        timestamp,
        days,
        config,
    } = req.body || {};

    const ADMIN_SECRET = process.env.ADMIN_SECRET?.trim();
    if (!ADMIN_SECRET) {
        return res.status(500).json({
            error: 'ADMIN_SECRET is not configured on the server. Please set it in Vercel Environment Variables.',
        });
    }

    const provided_secret = typeof admin_secret === 'string' ? admin_secret.trim() : '';
    if (!provided_secret || !safeCompare(provided_secret, ADMIN_SECRET)) {
        return res.status(401).json({ error: 'الرمز السري الذي أدخلته غير صحيح.' });
    }

    if (timestamp) {
        const now = Date.now();
        const reqTime = new Date(timestamp).getTime();
        if (!isNaN(reqTime) && Math.abs(now - reqTime) > 24 * 60 * 60 * 1000) {
            console.warn('Timestamp drift detected in manage-license');
        }
    }

    try {
        const getKvKey = (k: string) => (k.startsWith('trial:') ? k : `license:${k}`);

        // 1. Read-only summary stats endpoint
        if (action === 'stats') {
            const { stats, system_config } = await fetchAllRecordsAndStats();
            return res.status(200).json({
                success: true,
                stats,
                system_config,
                trial_enabled: system_config.free_access_enabled,
            });
        }

        // 2. List all records + stats + central config
        if (action === 'list') {
            const { licenses, stats, system_config } = await fetchAllRecordsAndStats();
            return res.status(200).json({
                success: true,
                licenses,
                stats,
                system_config,
                trial_enabled: system_config.free_access_enabled,
            });
        }

        // 3. Read central config
        if (action === 'get-config') {
            const system_config = await readBillingConfig();
            return res.status(200).json({
                success: true,
                system_config,
                trial_enabled: system_config.free_access_enabled,
            });
        }

        // 4. Save central config (mirrors config:trial_enabled for compatibility)
        if (action === 'save-config') {
            const current = await readBillingConfig();
            const merged = normalizeConfig(
                {
                    ...current,
                    ...(config || {}),
                    updated_at: new Date().toISOString(),
                },
                current.free_access_enabled
            );
            await Promise.all([
                kv.set('config:system', merged),
                kv.set('config:trial_enabled', merged.free_access_enabled),
            ]);
            return res.status(200).json({
                success: true,
                system_config: merged,
                trial_enabled: merged.free_access_enabled,
            });
        }

        // 5. Legacy toggle-trial action (keeps config:system in sync)
        if (action === 'toggle-trial') {
            const { enabled = true } = req.body;
            const current = await readBillingConfig();
            const updated: SystemBillingConfig = {
                ...current,
                free_access_enabled: !!enabled,
                billing_mode: enabled
                    ? current.billing_mode === 'paid_only'
                        ? 'trial'
                        : current.billing_mode
                    : 'paid_only',
                updated_at: new Date().toISOString(),
            };
            await Promise.all([
                kv.set('config:system', updated),
                kv.set('config:trial_enabled', !!enabled),
            ]);
            return res.status(200).json({
                success: true,
                trial_enabled: !!enabled,
                system_config: updated,
            });
        }

        // 6. Clear devices action
        if (action === 'clear-devices') {
            if (!license_key) {
                return res.status(400).json({ error: 'Missing license key' });
            }

            const actualKey = getKvKey(license_key);
            const existingRecord: any = await kv.get(actualKey);
            if (!existingRecord) {
                return res.status(404).json({ error: 'License key not found' });
            }

            const updated = {
                ...existingRecord,
                activated_devices: [],
            };

            await kv.set(actualKey, updated);
            return res.status(200).json({ success: true, message: 'Active devices cleared successfully' });
        }

        // 7. Quick activate / extend full annual plan (default 365 days)
        if (action === 'extend-annual') {
            if (!license_key) {
                return res.status(400).json({ error: 'Missing license key' });
            }

            const system_config = await readBillingConfig();
            const addDays =
                typeof days === 'number' && Number.isFinite(days) && days >= 1 && days <= 3650
                    ? Math.floor(days)
                    : system_config.default_plan_duration_days || 365;

            const actualKey = getKvKey(license_key);
            const existingRecord: any = (await kv.get(actualKey)) || {};
            const now = new Date();
            const prevExpiryIso = existingRecord.expires_at || existingRecord.expiry_date;
            const prevExpiry = prevExpiryIso ? new Date(prevExpiryIso) : null;
            const baseDate = prevExpiry && !isNaN(prevExpiry.getTime()) && prevExpiry > now ? prevExpiry : now;
            const newExpiry = new Date(baseDate.getTime() + addDays * 24 * 60 * 60 * 1000);
            const startsAtIso = existingRecord.starts_at || existingRecord.start_date || now.toISOString();

            const updatedRecord = {
                ...existingRecord,
                merchant_name: merchant_name ?? existingRecord.merchant_name ?? '',
                phone: phone ?? existingRecord.phone ?? '',
                starts_at: startsAtIso,
                expiry_date: newExpiry.toISOString(),
                expires_at: newExpiry.toISOString(),
                status: 'active',
                subscription_status: 'active' as SubscriptionStatus,
                plan_type: 'annual' as PlanType,
                max_devices:
                    typeof max_devices === 'number' ? max_devices : existingRecord.max_devices ?? 1,
                activated_devices: existingRecord.activated_devices || [],
            };

            await kv.set(actualKey, updatedRecord);
            return res.status(200).json({
                success: true,
                message: 'Annual subscription activated/extended successfully',
                record: enrichRecord(updatedRecord, license_key.startsWith('trial:') ? 'trial' : 'license', now.getTime()),
            });
        }

        // 8. Save action
        if (action === 'save') {
            if (!license_key || !expiry_date || !status) {
                return res.status(400).json({ error: 'Missing required fields (license_key, expiry_date, status)' });
            }

            const actualKey = getKvKey(license_key);
            const existingRecord: any = (await kv.get(actualKey)) || {};
            const nowIso = new Date().toISOString();

            const resolvedStatus =
                status === 'suspended' || status === 'disabled' || status === 'pending_review'
                    ? status
                    : 'active';

            const resolvedSubStatus: SubscriptionStatus =
                subscription_status === 'active' ||
                subscription_status === 'expired' ||
                subscription_status === 'pending_review' ||
                subscription_status === 'suspended'
                    ? subscription_status
                    : resolvedStatus === 'suspended' || resolvedStatus === 'disabled'
                    ? 'suspended'
                    : resolvedStatus === 'pending_review'
                    ? 'pending_review'
                    : new Date() > new Date(expiry_date)
                    ? 'expired'
                    : 'active';

            const resolvedPlanType: PlanType =
                plan_type === 'annual' || plan_type === 'trial' || plan_type === 'custom'
                    ? plan_type
                    : existingRecord.plan_type || (license_key.startsWith('trial:') ? 'trial' : 'annual');

            const updatedRecord = {
                ...existingRecord,
                merchant_name: merchant_name ?? existingRecord.merchant_name ?? '',
                phone: phone ?? existingRecord.phone ?? '',
                starts_at: starts_at || existingRecord.starts_at || existingRecord.start_date || nowIso,
                expiry_date: expiry_date,
                expires_at: expiry_date,
                status: resolvedStatus === 'pending_review' ? 'suspended' : resolvedStatus,
                subscription_status: resolvedSubStatus,
                plan_type: resolvedPlanType,
                max_devices:
                    typeof max_devices === 'number' ? max_devices : existingRecord.max_devices ?? 1,
                activated_devices: existingRecord.activated_devices || [],
            };

            await kv.set(actualKey, updatedRecord);
            return res.status(200).json({ success: true, message: 'License updated successfully' });
        }

        // 9. Delete action
        if (action === 'delete') {
            if (!license_key) {
                return res.status(400).json({ error: 'Missing license key' });
            }
            await kv.del(getKvKey(license_key));
            return res.status(200).json({ success: true, message: 'License deleted successfully' });
        }

        return res.status(400).json({ error: 'Invalid action' });
    } catch (err) {
        console.error('Manage license server error:', err);
        return res.status(500).json({ error: sanitizeKvError(err) });
    }
}
