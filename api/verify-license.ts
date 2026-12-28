import { kv } from '@vercel/kv';

type LicenseRecord = {
    merchant_name?: string;
    expiry_date: string;
    expires_at?: string;
    starts_at?: string;
    status: string; // 'active' | 'suspended' | 'disabled'
    subscription_status?: 'active' | 'expired' | 'pending_review' | 'suspended';
    plan_type?: 'annual' | 'trial' | 'custom';
    max_devices?: number;
    activated_devices?: string[];
    last_seen?: string;
};

type ApiRequest = {
    method?: string;
    body: {
        license_key?: string;
        hw_fingerprint?: string;
    };
};

type ApiResponse = {
    status: (code: number) => {
        json: (body: unknown) => unknown;
    };
};

const HEARTBEAT_THROTTLE_MS = 10 * 60 * 1000; // Write last_seen at most once every 10 minutes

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

    const { license_key, hw_fingerprint } = req.body || {};
    if (!license_key || typeof license_key !== 'string') {
        return res.status(400).json({ error: 'Missing license key' });
    }

    try {
        const licenseInfo: LicenseRecord | null = await kv.get(`license:${license_key}`);

        if (!licenseInfo) {
            return res.status(404).json({ active: false, error: 'license_not_found' });
        }

        const expiryIso = licenseInfo.expires_at || licenseInfo.expiry_date;
        const expiryDate = new Date(expiryIso);
        const now = new Date();
        const nowMs = now.getTime();

        if (isNaN(expiryDate.getTime()) || now > expiryDate) {
            return res.status(403).json({
                active: false,
                error: 'license_expired',
                subscription_status: 'expired',
                expiry_date: expiryIso,
                expires_at: expiryIso,
            });
        }

        if (licenseInfo.status === 'suspended' || licenseInfo.subscription_status === 'suspended') {
            return res.status(403).json({
                active: false,
                error: 'license_suspended',
                subscription_status: 'suspended',
            });
        }

        if (licenseInfo.subscription_status === 'pending_review') {
            return res.status(403).json({
                active: false,
                error: 'license_pending_review',
                subscription_status: 'pending_review',
            });
        }

        if (licenseInfo.status !== 'active') {
            return res.status(403).json({
                active: false,
                error: 'license_disabled',
                subscription_status: 'suspended',
            });
        }

        let needsWrite = false;
        let updatedDevices = licenseInfo.activated_devices || [];

        // Hardware Fingerprint Validation & Device Limit check
        if (hw_fingerprint && typeof hw_fingerprint === 'string') {
            const maxDevices = typeof licenseInfo.max_devices === 'number' ? licenseInfo.max_devices : 1;

            if (!updatedDevices.includes(hw_fingerprint)) {
                if (maxDevices > 0 && updatedDevices.length >= maxDevices) {
                    return res.status(403).json({
                        active: false,
                        error: 'device_limit_exceeded',
                        max_devices: maxDevices,
                        activated_count: updatedDevices.length,
                    });
                }

                updatedDevices = [...updatedDevices, hw_fingerprint];
                needsWrite = true;
            }
        }

        // Lightweight throttled last_seen heartbeat
        const updateLastSeen = shouldUpdateLastSeen(licenseInfo.last_seen, nowMs);
        if (updateLastSeen) {
            needsWrite = true;
        }

        if (needsWrite) {
            const updatedRecord: LicenseRecord = {
                ...licenseInfo,
                activated_devices: updatedDevices,
                expires_at: expiryDate.toISOString(),
                expiry_date: expiryDate.toISOString(),
                plan_type: licenseInfo.plan_type || 'annual',
                subscription_status: 'active',
                ...(updateLastSeen ? { last_seen: now.toISOString() } : {}),
            };
            await kv.set(`license:${license_key}`, updatedRecord);
        }

        return res.status(200).json({
            active: true,
            expiry_date: expiryDate.toISOString(),
            expires_at: expiryDate.toISOString(),
            starts_at: licenseInfo.starts_at,
            plan_type: licenseInfo.plan_type || 'annual',
            subscription_status: 'active',
        });
    } catch (err) {
        console.error('Verify license server error:', err);
        return res.status(503).json({ error: 'service_unavailable' });
    }
}
