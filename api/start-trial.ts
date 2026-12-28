/* eslint-disable @typescript-eslint/no-explicit-any */
import { kv } from '@vercel/kv';

type BillingMode = 'trial' | 'paid_only' | 'annual_promo';

type SystemBillingConfig = {
    free_access_enabled: boolean;
    billing_mode: BillingMode;
    trial_duration_days: number;
    default_plan_duration_days: number;
};

type ApiRequest = {
    method?: string;
    body: {
        hw_fingerprint?: string;
        action?: 'start' | 'check' | 'heartbeat';
    };
};

type ApiResponse = {
    status: (code: number) => {
        json: (body: unknown) => unknown;
    };
};

const HEARTBEAT_THROTTLE_MS = 10 * 60 * 1000; // Write last_seen at most once every 10 minutes
const DEFAULT_TRIAL_DAYS = 30;
const DEFAULT_ANNUAL_DAYS = 365;

async function readBillingConfig(): Promise<SystemBillingConfig> {
    const [systemRaw, legacyTrialEnabled] = await Promise.all([
        kv.get<any>('config:system').catch(() => null),
        kv.get<any>('config:trial_enabled').catch(() => null),
    ]);

    const legacyEnabled = legacyTrialEnabled === false ? false : true;
    const modeRaw = systemRaw?.billing_mode;
    const billing_mode: BillingMode =
        modeRaw === 'paid_only' || modeRaw === 'annual_promo' || modeRaw === 'trial'
            ? modeRaw
            : 'trial';

    const trialDaysNum = Number(systemRaw?.trial_duration_days);
    const planDaysNum = Number(systemRaw?.default_plan_duration_days);

    return {
        free_access_enabled:
            typeof systemRaw?.free_access_enabled === 'boolean'
                ? systemRaw.free_access_enabled
                : legacyEnabled,
        billing_mode,
        trial_duration_days:
            Number.isFinite(trialDaysNum) && trialDaysNum >= 1 && trialDaysNum <= 3650
                ? Math.floor(trialDaysNum)
                : DEFAULT_TRIAL_DAYS,
        default_plan_duration_days:
            Number.isFinite(planDaysNum) && planDaysNum >= 1 && planDaysNum <= 3650
                ? Math.floor(planDaysNum)
                : DEFAULT_ANNUAL_DAYS,
    };
}

function shouldUpdateLastSeen(existingLastSeen: unknown, nowMs: number): boolean {
    if (typeof existingLastSeen !== 'string' || !existingLastSeen) return true;
    const prevMs = new Date(existingLastSeen).getTime();
    if (Number.isNaN(prevMs)) return true;
    return nowMs - prevMs >= HEARTBEAT_THROTTLE_MS;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { hw_fingerprint, action = 'start' } = req.body || {};
    if (!hw_fingerprint || typeof hw_fingerprint !== 'string' || hw_fingerprint.length > 200) {
        return res.status(400).json({ error: 'Missing or invalid hardware fingerprint' });
    }

    try {
        const config = await readBillingConfig();
        const trialKey = `trial:${hw_fingerprint}`;
        const existingTrial: any = await kv.get(trialKey);
        const now = new Date();
        const nowMs = now.getTime();

        // 1. Existing trial record: never revoke an active trial just because NEW free registration paused
        if (existingTrial) {
            const rawStatus = existingTrial.subscription_status || existingTrial.status;
            if (rawStatus === 'suspended' || rawStatus === 'disabled') {
                return res.status(403).json({
                    active: false,
                    error: 'trial_suspended',
                    subscription_status: 'suspended',
                    message:
                        existingTrial.status === 'suspended'
                            ? 'الفترة التجريبية موقوفة من قبل الإدارة'
                            : 'الفترة التجريبية ملغاة',
                });
            }

            const expiryIso = existingTrial.expires_at || existingTrial.expiry_date;
            const expiryDate = expiryIso ? new Date(expiryIso) : null;

            if (!expiryDate || Number.isNaN(expiryDate.getTime()) || now > expiryDate) {
                return res.status(403).json({
                    active: false,
                    error: 'trial_expired',
                    subscription_status: 'expired',
                    expiry_date: expiryIso,
                    expires_at: expiryIso,
                    free_access_enabled: config.free_access_enabled,
                    billing_mode: config.billing_mode,
                    message: 'انتهت الفترة التجريبية المجانية. يرجى تفعيل الاشتراك السنوي للمتابعة.',
                });
            }

            // Lightweight throttled heartbeat (at most once per 10 minutes)
            if (shouldUpdateLastSeen(existingTrial.last_seen, nowMs)) {
                const updated = {
                    ...existingTrial,
                    starts_at: existingTrial.starts_at || existingTrial.start_date || now.toISOString(),
                    expires_at: expiryDate.toISOString(),
                    expiry_date: expiryDate.toISOString(),
                    plan_type: existingTrial.plan_type || 'trial',
                    subscription_status: 'active',
                    last_seen: now.toISOString(),
                };
                await kv.set(trialKey, updated).catch(() => {});
            }

            return res.status(200).json({
                active: true,
                expiry_date: expiryDate.toISOString(),
                expires_at: expiryDate.toISOString(),
                starts_at: existingTrial.starts_at || existingTrial.start_date,
                plan_type: existingTrial.plan_type || 'trial',
                subscription_status: 'active',
                free_access_enabled: config.free_access_enabled,
                billing_mode: config.billing_mode,
            });
        }

        // Check/heartbeat only — do not create a new trial record if one doesn't exist
        if (action === 'check' || action === 'heartbeat') {
            return res.status(404).json({
                active: false,
                error: 'trial_not_found',
                free_access_enabled: config.free_access_enabled,
                billing_mode: config.billing_mode,
                trial_duration_days: config.trial_duration_days,
            });
        }

        // 2. New device registration check: obey free_access_enabled and billing_mode
        if (!config.free_access_enabled || config.billing_mode === 'paid_only') {
            return res.status(403).json({
                active: false,
                error: 'free_registration_paused',
                free_access_enabled: config.free_access_enabled,
                billing_mode: config.billing_mode,
                message:
                    'التسجيل المجاني الجديد متوقف مؤقتاً، ويعمل البرنامج حالياً بنظام الاشتراك المدفوع. يمكن للمشتركين الفعّالين الدخول بمفتاح الترخيص.',
            });
        }

        const durationDays =
            config.billing_mode === 'annual_promo'
                ? config.default_plan_duration_days
                : config.trial_duration_days;

        const planType = config.billing_mode === 'annual_promo' ? 'annual' : 'trial';
        const expiryDate = new Date(nowMs + durationDays * 24 * 60 * 60 * 1000);
        const newTrial = {
            start_date: now.toISOString(),
            starts_at: now.toISOString(),
            expiry_date: expiryDate.toISOString(),
            expires_at: expiryDate.toISOString(),
            status: 'active',
            subscription_status: 'active',
            plan_type: planType,
            last_seen: now.toISOString(),
        };

        await kv.set(trialKey, newTrial);

        return res.status(200).json({
            active: true,
            expiry_date: newTrial.expiry_date,
            expires_at: newTrial.expires_at,
            starts_at: newTrial.starts_at,
            plan_type: newTrial.plan_type,
            subscription_status: 'active',
            duration_days: durationDays,
            free_access_enabled: config.free_access_enabled,
            billing_mode: config.billing_mode,
            message: 'trial_started',
        });
    } catch (err) {
        console.error('Start trial server error:', err);
        return res.status(503).json({
            active: false,
            error: 'service_unavailable',
            message: 'تعذّر الاتصال بخادم التراخيص حالياً. حاول مرة أخرى لاحقاً.',
        });
    }
}
