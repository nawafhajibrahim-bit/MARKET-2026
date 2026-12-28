import React, { useEffect, useState } from 'react';
import { useDb } from '../database/Provider';
import { useTranslation } from 'react-i18next';
import { X, Lock, KeyRound, ShieldAlert, PhoneCall } from 'lucide-react';
import { getHardwareFingerprint } from '../services/fingerprintService';
import { encryptData, decryptData } from '../services/cryptoService';

const DEMO_LICENSE_KEY = 'TEST-LICENSE';
const isDemoLoginEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true';
const OWNER_PHONE = '009647510171376';
const OWNER_WHATSAPP_URL = 'https://wa.me/9647510171376';
const HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_OFFLINE_GRACE_DAYS = 30;
const HEARTBEAT_STORAGE_KEY = 'sm_last_heartbeat_at';

const REVOCATION_ERRORS = new Set([
  'license_expired',
  'license_suspended',
  'license_disabled',
  'license_pending_review',
  'license_not_found',
  'trial_expired',
  'trial_suspended',
  'device_limit_exceeded',
]);

export const LicenseInterceptor: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const db = useDb();
  const { t, i18n } = useTranslation();
  const isAr = i18n.language.startsWith('ar');
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [showWarning, setShowWarning] = useState(true);
  const [freeRegistrationPaused, setFreeRegistrationPaused] = useState(false);
  const [trialDurationDays, setTrialDurationDays] = useState<number>(30);
  const [activeLicenseMeta, setActiveLicenseMeta] = useState<{ licenseKey: string; hwFingerprint: string } | null>(null);

  useEffect(() => {
    if (warningMessage) {
      const snoozedUntilStr = localStorage.getItem('license_warning_snooze_until');
      if (snoozedUntilStr) {
        const snoozedUntil = new Date(snoozedUntilStr);
        if (new Date() < snoozedUntil) {
          setShowWarning(false);
          return;
        }
      }
      setShowWarning(true);
    }
  }, [warningMessage]);

  const formatAuthError = (errorType: string, fallbackMessage?: string) => {
    switch (errorType) {
      case 'free_registration_paused':
      case 'trial_disabled_globally':
        return (
          fallbackMessage ||
          (isAr
            ? 'التسجيل المجاني متوقف مؤقتاً، ويعمل البرنامج حالياً بنظام الاشتراك المدفوع. يمكن للمشتركين الفعّالين الدخول بمفتاح الترخيص.'
            : 'Free registration is temporarily paused. The app operates on paid subscriptions; active subscribers can sign in with their license key.')
        );
      case 'trial_expired':
        return isAr
          ? 'انتهت الفترة التجريبية المجانية. يرجى تفعيل الاشتراك السنوي للمتابعة.'
          : 'Your free trial has expired. Please activate an annual subscription to continue.';
      case 'trial_suspended':
        return fallbackMessage || (isAr ? 'الفترة التجريبية موقوفة من قبل الإدارة.' : 'Your free trial has been suspended.');
      case 'license_pending_review':
        return isAr
          ? 'اشتراكك قيد المراجعة حالياً من قبل الإدارة. سيتم تفعيله فور التأكيد.'
          : 'Your subscription is pending review by the administrator.';
      case 'license_suspended':
        return isAr ? 'هذا الاشتراك موقوف مؤقتاً من قبل الإدارة.' : 'This license is temporarily suspended.';
      case 'license_expired':
        return isAr ? 'انتهت صلاحية اشتراكك. يرجى التجديد للمتابعة.' : 'Your license has expired. Please renew to continue.';
      case 'device_limit_exceeded':
        return isAr
          ? 'تم الوصول إلى الحد الأقصى للأجهزة المسموح بها لهذا الترخيص.'
          : 'Maximum allowed devices reached for this license.';
      default:
        return fallbackMessage || t(errorType) || errorType;
    }
  };

  const applyExpirationWarnings = (daysLeft: number, isTrial: boolean, isOffline = false) => {
    if (isTrial) {
      if (daysLeft <= 5) {
        setWarningMessage(
          isAr
            ? `تنبيه: متبقي ${daysLeft} أيام في الفترة التجريبية ${isOffline ? '(أوفلاين)' : ''}. يرجى أخذ نسخة احتياطية وتفعيل الاشتراك السنوي للاستمرار: ${OWNER_PHONE}`
            : `Notice: ${daysLeft} days left in your free trial ${isOffline ? '(offline)' : ''}. Contact us for an annual license: ${OWNER_PHONE}`
        );
      } else {
        setWarningMessage(null);
      }
      return;
    }
    if (daysLeft <= 7) {
      if (daysLeft <= 3) {
        setWarningMessage(
          isAr
            ? `تنبيه هام جداً: اشتراكك سينتهي خلال ${daysLeft} أيام! ${isOffline ? '(أوفلاين)' : ''} يرجى طلب تمديد الاشتراك فوراً لتجنب توقف النظام. للتمديد: ${OWNER_PHONE}`
            : `Urgent: Your subscription expires in ${daysLeft} days! ${isOffline ? '(offline)' : ''} Contact: ${OWNER_PHONE}`
        );
      } else {
        setWarningMessage(
          isAr
            ? `تنبيه: اقترب موعد انتهاء اشتراكك. متبقي ${daysLeft} أيام. يرجى طلب تمديد الاشتراك لضمان استمرار عمل النظام. للتواصل: ${OWNER_PHONE}`
            : `Notice: Your subscription expires in ${daysLeft} days. Contact: ${OWNER_PHONE}`
        );
      }
    } else {
      setWarningMessage(null);
    }
  };

  const [inputKey, setInputKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let isMounted = true;

    const checkLicense = async () => {
      try {
        const hwFingerprint = await getHardwareFingerprint();

        // 1. Get or create local config
        let configDoc = await db.system_config.findOne('config').exec();

        if (!configDoc) {
          configDoc = await db.system_config
            .insert({
              id: 'config',
              license_key: '',
              activation_status: false,
              last_sync_timestamp: '',
              offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
              hardware_fingerprint: hwFingerprint,
              activation_token: '',
              clock_tamper_detected: false,
            })
            .catch(async () => {
              return await db.system_config.findOne('config').exec();
            });
        }

        if (!configDoc) {
          if (isMounted) setIsAuthorized(false);
          return;
        }

        const {
          license_key,
          activation_status,
          last_sync_timestamp,
          activation_token,
          clock_tamper_detected,
        } = configDoc.toJSON();

        // Check for clock manipulation
        const lastSync = last_sync_timestamp ? new Date(last_sync_timestamp) : null;
        const now = new Date();

        if (clock_tamper_detected || (lastSync && now < lastSync)) {
          if (lastSync && now < lastSync) {
            await configDoc.incrementalPatch({ clock_tamper_detected: true });
          }
          if (isMounted) {
            setErrorMsg(
              t('clock_tamper_error') ||
                'تم كشف تلاعب في ساعة النظام. يرجى ضبط ساعة الكمبيوتر وتوصيل الإنترنت لتفعيل الترخيص.'
            );
            setIsAuthorized(false);
          }
          return;
        }

        // 2. New/unactivated device: ask server whether free trial is open (default 30 days)
        if (!activation_status || !license_key) {
          if (navigator.onLine) {
            try {
              const res = await fetch('/api/start-trial', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ hw_fingerprint: hwFingerprint, action: 'start' }),
              });
              const data = await res.json().catch(() => ({}));
              if (res.ok && data.active) {
                const tokenPayload = JSON.stringify({
                  license_key: 'TRIAL',
                  hw_fingerprint: hwFingerprint,
                  expiry_date: data.expiry_date,
                  plan_type: data.plan_type || 'trial',
                });
                const activationToken = await encryptData(tokenPayload, hwFingerprint);
                await configDoc.incrementalPatch({
                  license_key: 'TRIAL',
                  activation_status: true,
                  offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
                  last_sync_timestamp: now.toISOString(),
                  hardware_fingerprint: hwFingerprint,
                  activation_token: activationToken,
                  clock_tamper_detected: false,
                });
                localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(Date.now()));
                if (typeof data.duration_days === 'number') setTrialDurationDays(data.duration_days);
                if (isMounted) {
                  setFreeRegistrationPaused(false);
                  setActiveLicenseMeta({ licenseKey: 'TRIAL', hwFingerprint });
                  setIsAuthorized(true);
                }
                return;
              } else if (
                data.error === 'free_registration_paused' ||
                data.error === 'trial_disabled_globally'
              ) {
                if (isMounted) {
                  setFreeRegistrationPaused(true);
                  setErrorMsg(formatAuthError(data.error, data.message));
                  setIsAuthorized(false);
                }
                return;
              } else if (data.error === 'trial_expired' || data.error === 'trial_suspended') {
                if (isMounted) {
                  setFreeRegistrationPaused(data.free_access_enabled === false || data.billing_mode === 'paid_only');
                  setErrorMsg(formatAuthError(data.error, data.message));
                  setIsAuthorized(false);
                }
                return;
              } else if (data.message) {
                if (isMounted) setErrorMsg(data.message);
              }
            } catch (autoErr) {
              console.warn('Auto trial start check failed:', autoErr);
            }
          }

          // Do NOT fabricate a local 365-day trial for unverified brand-new devices
          if (isMounted) setIsAuthorized(false);
          return;
        }

        const isDemoBypassKey =
          license_key === 'TEST-LICENSE' ||
          license_key === 'TEST' ||
          license_key === '1234' ||
          license_key === '123456' ||
          license_key === '123';

        if (isDemoLoginEnabled && isDemoBypassKey) {
          if (isMounted) {
            setWarningMessage(null);
            setIsAuthorized(true);
          }
          return;
        }

        const isTrial = license_key === 'TRIAL';

        // 3. Offline verification first (protects existing active subscribers & trials!)
        let expiryDateStr = '';
        try {
          if (!activation_token) {
            throw new Error('No activation token found');
          }
          const decrypted = await decryptData(activation_token, hwFingerprint);
          const parsed = JSON.parse(decrypted);

          if (parsed.hw_fingerprint !== hwFingerprint || parsed.license_key !== license_key) {
            throw new Error('Hardware ID mismatch');
          }
          expiryDateStr = parsed.expiry_date || '';
        } catch (err) {
          console.error('License decryption/mismatch error:', err);
          if (isMounted) {
            setErrorMsg((t('license_invalid') || 'الترخيص غير صالح') + ' (Hardware mismatch)');
            setIsAuthorized(false);
          }
          return;
        }

        const localExpiry = expiryDateStr ? new Date(expiryDateStr) : null;
        const isLocallyValid = !localExpiry || (!Number.isNaN(localExpiry.getTime()) && now <= localExpiry);

        // Calculate days passed since last sync
        let daysPassed = 0;
        if (lastSync) {
          const diffTime = now.getTime() - lastSync.getTime();
          daysPassed = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        }

        // 4. Online validation if connected
        if (navigator.onLine) {
          try {
            const res = isTrial
              ? await fetch('/api/start-trial', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ hw_fingerprint: hwFingerprint, action: 'check' }),
                })
              : await fetch('/api/verify-license', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ license_key, hw_fingerprint: hwFingerprint }),
                });

            const data = await res.json().catch(() => ({}));
            if (res.ok && data.active) {
              const newSyncTime = now.toISOString();
              const tokenPayload = JSON.stringify({
                license_key,
                hw_fingerprint: hwFingerprint,
                expiry_date: data.expiry_date,
                plan_type: data.plan_type || (isTrial ? 'trial' : 'annual'),
              });
              const newActivationToken = await encryptData(tokenPayload, hwFingerprint);

              await configDoc.incrementalPatch({
                offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
                last_sync_timestamp: newSyncTime,
                activation_token: newActivationToken,
                clock_tamper_detected: false,
              });
              localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(Date.now()));

              if (isMounted) {
                if (typeof data.free_access_enabled === 'boolean') {
                  setFreeRegistrationPaused(!data.free_access_enabled || data.billing_mode === 'paid_only');
                }
                const daysLeft = Math.max(
                  0,
                  Math.ceil((new Date(data.expiry_date).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
                );
                applyExpirationWarnings(daysLeft, isTrial, false);
                setActiveLicenseMeta({ licenseKey: license_key, hwFingerprint });
                setIsAuthorized(true);
              }
              return;
            }

            // Explicit revocation from server (403/404) — lock cleanly
            const errorType = data.error || '';
            if (res.status >= 400 && res.status < 500 && REVOCATION_ERRORS.has(errorType)) {
              await configDoc.incrementalPatch({ activation_status: false });
              if (isMounted) {
                if (data.free_access_enabled === false || data.billing_mode === 'paid_only') {
                  setFreeRegistrationPaused(true);
                }
                setErrorMsg(formatAuthError(errorType, data.message));
                setIsAuthorized(false);
              }
              return;
            }

            // Server 5xx or transient failure: fall through to offline check so active users are NEVER locked out!
            console.warn('Transient license server error, keeping offline verification:', res.status);
          } catch (err) {
            console.warn('Network error during license check, falling back to offline grace.', err);
          }
        }

        // 5. Offline grace check — never break active subscriptions/trials during outages
        if (isTrial) {
          if (localExpiry && now > localExpiry) {
            await configDoc.incrementalPatch({ activation_status: false });
            if (isMounted) {
              setErrorMsg(formatAuthError('trial_expired'));
              setIsAuthorized(false);
            }
            return;
          }
          const daysLeft = localExpiry
            ? Math.max(0, Math.ceil((localExpiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
            : trialDurationDays;
          if (isMounted) {
            applyExpirationWarnings(daysLeft, true, true);
            setActiveLicenseMeta({ licenseKey: 'TRIAL', hwFingerprint });
            setIsAuthorized(true);
          }
          return;
        }

        if (!isLocallyValid) {
          await configDoc.incrementalPatch({ activation_status: false });
          if (isMounted) {
            setErrorMsg(formatAuthError('license_expired'));
            setIsAuthorized(false);
          }
          return;
        }

        const remainingGrace = Math.max(0, DEFAULT_OFFLINE_GRACE_DAYS - daysPassed);
        if (remainingGrace > 0) {
          await configDoc.incrementalPatch({ offline_grace_days_left: remainingGrace });
          if (isMounted) {
            const daysLeft = localExpiry
              ? Math.max(0, Math.ceil((localExpiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
              : remainingGrace;
            applyExpirationWarnings(daysLeft, false, true);
            setActiveLicenseMeta({ licenseKey: license_key, hwFingerprint });
            setIsAuthorized(true);
          }
        } else {
          await configDoc.incrementalPatch({ offline_grace_days_left: 0 });
          if (isMounted) {
            setErrorMsg(
              t('offline_lock') ||
                'انتهت فترة السماح للعمل بدون اتصال بالإنترنت. يرجى توصيل الجهاز بالإنترنت للتحقق من الترخيص.'
            );
            setIsAuthorized(false);
          }
        }
      } catch (err) {
        console.error('License check failed:', err);
        if (isMounted) {
          setErrorMsg(t('license_error') || 'خطأ في قاعدة بيانات التراخيص.');
          setIsAuthorized(false);
        }
      }
    };

    checkLicense();

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, t]);

  // Lightweight throttled heartbeat for last_seen (at most once every 10 minutes when online & visible)
  useEffect(() => {
    if (!isAuthorized || !activeLicenseMeta) return;

    const sendHeartbeat = async () => {
      if (!navigator.onLine || document.visibilityState !== 'visible') return;
      const lastSent = Number(localStorage.getItem(HEARTBEAT_STORAGE_KEY) || '0');
      if (Date.now() - lastSent < HEARTBEAT_INTERVAL_MS) return;

      localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(Date.now()));
      try {
        if (activeLicenseMeta.licenseKey === 'TRIAL') {
          await fetch('/api/start-trial', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hw_fingerprint: activeLicenseMeta.hwFingerprint, action: 'heartbeat' }),
          });
        } else {
          await fetch('/api/verify-license', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              license_key: activeLicenseMeta.licenseKey,
              hw_fingerprint: activeLicenseMeta.hwFingerprint,
            }),
          });
        }
      } catch {
        // Silent failure: never disrupt user work during transient outage
      }
    };

    const interval = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isAuthorized, activeLicenseMeta]);

  const handleStartTrial = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const hwFingerprint = await getHardwareFingerprint();
      const res = await fetch('/api/start-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hw_fingerprint: hwFingerprint, action: 'start' }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.active) {
        const tokenPayload = JSON.stringify({
          license_key: 'TRIAL',
          hw_fingerprint: hwFingerprint,
          expiry_date: data.expiry_date,
          plan_type: data.plan_type || 'trial',
        });
        const activationToken = await encryptData(tokenPayload, hwFingerprint);

        await db.system_config
          .insert({
            id: 'config',
            license_key: 'TRIAL',
            activation_status: true,
            offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
            last_sync_timestamp: new Date().toISOString(),
            hardware_fingerprint: hwFingerprint,
            activation_token: activationToken,
            clock_tamper_detected: false,
          })
          .catch(async () => {
            const existing = await db.system_config.findOne('config').exec();
            if (existing) {
              await existing.incrementalPatch({
                license_key: 'TRIAL',
                activation_status: true,
                offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
                last_sync_timestamp: new Date().toISOString(),
                hardware_fingerprint: hwFingerprint,
                activation_token: activationToken,
                clock_tamper_detected: false,
              });
            }
          });

        localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(Date.now()));
        const daysLeft = Math.max(
          0,
          Math.ceil((new Date(data.expiry_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
        );
        applyExpirationWarnings(daysLeft, true, false);
        setActiveLicenseMeta({ licenseKey: 'TRIAL', hwFingerprint });
        setIsAuthorized(true);
      } else {
        const errorType = data.error || 'trial_failed';
        if (errorType === 'free_registration_paused' || errorType === 'trial_disabled_globally') {
          setFreeRegistrationPaused(true);
        }
        setErrorMsg(formatAuthError(errorType, data.message));
      }
    } catch (err) {
      console.error(err);
      setErrorMsg(
        isAr
          ? 'خطأ في الشبكة، تعذّر التحقق من خادم التراخيص لبدء الفترة التجريبية.'
          : 'Network error, could not reach the license server to start a free trial.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (licenseKey = inputKey.trim()) => {
    if (!licenseKey) return;
    setLoading(true);
    setErrorMsg('');

    try {
      const hwFingerprint = await getHardwareFingerprint();
      const tokenPayload = JSON.stringify({ license_key: licenseKey, hw_fingerprint: hwFingerprint });
      const activationToken = await encryptData(tokenPayload, hwFingerprint);

      const isDemoBypassKey =
        licenseKey === DEMO_LICENSE_KEY ||
        licenseKey === 'TEST' ||
        licenseKey === '1234' ||
        licenseKey === '123456' ||
        licenseKey === '123';
      if (isDemoLoginEnabled && isDemoBypassKey) {
        await db.system_config
          .insert({
            id: 'config',
            license_key: licenseKey,
            activation_status: true,
            offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
            last_sync_timestamp: new Date().toISOString(),
            hardware_fingerprint: hwFingerprint,
            activation_token: activationToken,
            clock_tamper_detected: false,
          })
          .catch(async () => {
            const existing = await db.system_config.findOne('config').exec();
            if (existing) {
              await existing.incrementalPatch({
                license_key: licenseKey,
                activation_status: true,
                offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
                last_sync_timestamp: new Date().toISOString(),
                hardware_fingerprint: hwFingerprint,
                activation_token: activationToken,
                clock_tamper_detected: false,
              });
            }
          });
        setIsAuthorized(true);
        return;
      }

      const res = await fetch('/api/verify-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey, hw_fingerprint: hwFingerprint }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.active) {
        const fullTokenPayload = JSON.stringify({
          license_key: licenseKey,
          hw_fingerprint: hwFingerprint,
          expiry_date: data.expiry_date,
          plan_type: data.plan_type || 'annual',
        });
        const encryptedToken = await encryptData(fullTokenPayload, hwFingerprint);

        await db.system_config
          .insert({
            id: 'config',
            license_key: licenseKey,
            activation_status: true,
            offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
            last_sync_timestamp: new Date().toISOString(),
            hardware_fingerprint: hwFingerprint,
            activation_token: encryptedToken,
            clock_tamper_detected: false,
          })
          .catch(async () => {
            const existing = await db.system_config.findOne('config').exec();
            if (existing) {
              await existing.incrementalPatch({
                license_key: licenseKey,
                activation_status: true,
                offline_grace_days_left: DEFAULT_OFFLINE_GRACE_DAYS,
                last_sync_timestamp: new Date().toISOString(),
                hardware_fingerprint: hwFingerprint,
                activation_token: encryptedToken,
                clock_tamper_detected: false,
              });
            }
          });
        localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(Date.now()));
        setWarningMessage(null);
        setFreeRegistrationPaused(false);
        setActiveLicenseMeta({ licenseKey, hwFingerprint });
        setIsAuthorized(true);
      } else {
        const errorType = data.error || 'license_invalid';
        setErrorMsg(formatAuthError(errorType, data.message));
      }
    } catch {
      setErrorMsg(t('license_error') || 'حدث خطأ في الشبكة.');
    } finally {
      setLoading(false);
    }
  };

  if (isAuthorized === false) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[var(--bg)] text-[var(--text)] p-4 text-center">
        <div className="bg-white dark:bg-[#1f2028] p-8 rounded-2xl border border-red-500/30 max-w-md w-full shadow-lg space-y-6 animate-in fade-in duration-300">
          <div
            className="w-16 h-16 mx-auto bg-red-500/10 rounded-full flex items-center justify-center relative cursor-pointer group"
            onClick={() => (window.location.href = '/owner-portal')}
            title={isAr ? 'دخول المالك' : 'Owner Login'}
          >
            <Lock size={32} className="text-red-500 group-hover:scale-110 transition-transform" />
            <div className="absolute top-0 right-0 w-3 h-3 bg-red-500 rounded-full border-2 border-white dark:border-[#1f2028]"></div>
          </div>
          <h1 className="text-2xl font-bold text-red-500">
            {freeRegistrationPaused
              ? isAr
                ? 'الاشتراك المدفوع مطلوب'
                : 'Paid Subscription Required'
              : t('license_required') || 'تفعيل البرنامج مطلوب'}
          </h1>
          <p className="text-sm opacity-80 leading-relaxed">
            {freeRegistrationPaused
              ? isAr
                ? 'التسجيل والاستخدام المجاني الجديد متوقف مؤقتاً، ويعمل البرنامج حالياً بنظام الاشتراك السنوي المدفوع. يمكن للمشتركين الفعّالين الدخول بمفتاح الترخيص.'
                : 'New free registration is temporarily paused. The app operates on a paid annual subscription. Active subscribers can sign in with their license key.'
              : t('license_missing_desc') || 'يمكنك بدء الفترة التجريبية المجانية أو إدخال مفتاح الترخيص.'}
          </p>
          <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold bg-amber-500/10 p-2.5 rounded-lg border border-orange-500/20 leading-relaxed">
            {isAr
              ? '💡 تنبيه: الترخيص وقاعدة البيانات يرتبطان بجهاز واحد فقط (محلياً). تشغيل البرنامج على متصفح أو جهاز آخر لا يتيح مشاركة نفس البيانات تلقائياً.'
              : '💡 Note: The license and database are bound to a single device (locally). Running the app on another browser or device will not automatically share the same data.'}
          </p>

          {/* Owner Contact Card */}
          <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl text-center space-y-2">
            <p className="text-xs text-orange-600 dark:text-orange-400 font-semibold flex items-center justify-center gap-1">
              <PhoneCall size={12} />
              {isAr ? 'لطلب وتفعيل الاشتراك السنوي أو تمديد اشتراكك:' : 'To request or renew your annual subscription:'}
            </p>
            <a
              href={OWNER_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 font-bold text-sm text-[var(--color-primary)] hover:underline active:scale-95 transition-transform"
            >
              💬 {isAr ? 'واتساب / تليجرام:' : 'WhatsApp / Telegram:'} <span className="font-mono">{OWNER_PHONE}</span>
            </a>
          </div>

          <div className="space-y-4">
            {!freeRegistrationPaused && (
              <>
                <button
                  onClick={handleStartTrial}
                  disabled={loading}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 text-base"
                >
                  ⚡{' '}
                  {isAr
                    ? `بدء الفترة التجريبية المجانية (${trialDurationDays} يوماً)`
                    : `Start Free Trial (${trialDurationDays} Days)`}
                </button>

                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-black/10 dark:border-white/10"></div>
                  <span className="flex-shrink mx-4 text-gray-400 text-xs font-semibold uppercase">
                    {isAr ? 'أو لديك كود ترخيص؟' : 'Or enter license key'}
                  </span>
                  <div className="flex-grow border-t border-black/10 dark:border-white/10"></div>
                </div>
              </>
            )}

            <div className="space-y-3">
              <input
                type="text"
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                placeholder={t('license_placeholder') || 'أدخل مفتاح الترخيص (مثال: SM-XXXX)'}
                className="w-full px-4 py-3 rounded-lg bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none font-mono text-center dir-ltr text-lg"
              />
              {errorMsg && <p className="text-red-500 text-sm font-semibold">{errorMsg}</p>}

              <button
                onClick={() => handleActivate()}
                disabled={loading}
                className="w-full py-3 bg-[var(--color-primary)] hover:brightness-110 text-white font-bold rounded-lg active:scale-95 transition-all disabled:opacity-50 cursor-pointer shadow-md flex items-center justify-center gap-2"
              >
                <KeyRound size={18} />
                {loading ? t('verifying') : t('activate_license') || 'تفعيل الترخيص'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isAuthorized === null) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[var(--bg)]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[var(--color-primary)]"></div>
      </div>
    );
  }

  return (
    <>
      {warningMessage && showWarning && (
        <div className="fixed top-0 left-0 right-0 bg-orange-500 text-white text-center p-2.5 px-4 text-sm font-medium z-[100] flex justify-between items-center gap-2 shadow-lg animate-in slide-in-from-top duration-300">
          <div className="flex-1 flex justify-center items-center gap-2">
            <ShieldAlert size={16} />
            <span>{warningMessage}</span>
          </div>
          <button
            onClick={() => {
              setShowWarning(false);
              if (warningMessage) {
                const snoozeDate = new Date();
                snoozeDate.setDate(snoozeDate.getDate() + 3);
                localStorage.setItem('license_warning_snooze_until', snoozeDate.toISOString());
              }
            }}
            className="p-1 hover:bg-orange-600 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
            aria-label="Close warning"
          >
            <X size={16} />
          </button>
        </div>
      )}
      {children}
    </>
  );
};
