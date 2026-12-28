import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  KeyRound, 
  PlusCircle, 
  RefreshCw, 
  Laptop, 
  Copy, 
  Edit2, 
  Share2, 
  Smartphone, 
  CheckCircle, 
  X, 
  Users,
  Ban,
  UserCheck,
  Trash2,
  MessageSquare,
  Settings,
  Star,
  MessageCircle,
  Zap,
  Activity,
  Clock,
  SlidersHorizontal
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export const Admin = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language.startsWith('ar');

  const [adminSecret, setAdminSecret] = useState(() => localStorage.getItem('sm_developer_secret') || '');
  const [isAuthenticatedOwner, setIsAuthenticatedOwner] = useState(() => !!localStorage.getItem('sm_developer_secret'));
  const [tempSecretInput, setTempSecretInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authChecking, setAuthChecking] = useState(false);
  const [merchantName, setMerchantName] = useState('');
  const [merchantPhone, setMerchantPhone] = useState('');
  const [durationMonths, setDurationMonths] = useState(12);
  const [maxDevices, setMaxDevices] = useState(1);
  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [licensesList, setLicensesList] = useState<Record<string, any>>({});
  const [serverStats, setServerStats] = useState<any | null>(null);
  const [billingConfig, setBillingConfig] = useState<{
    free_access_enabled: boolean;
    billing_mode: 'trial' | 'paid_only' | 'annual_promo';
    trial_duration_days: number;
    default_plan_duration_days: number;
    updated_at?: string;
  }>({
    free_access_enabled: true,
    billing_mode: 'trial',
    trial_duration_days: 30,
    default_plan_duration_days: 365
  });
  const [configSaving, setConfigSaving] = useState(false);
  
  // Tabs & Requests State
  const [activeTab, setActiveTab] = useState<'licenses' | 'requests' | 'feedbacks' | 'settings'>('licenses');
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [devConfig, setDevConfig] = useState<any>({
    show_beta_warning: true,
    ads_title: '',
    ads_text: '',
    youtube_link: '',
    telegram_link: '',
    other_apps_link: ''
  });

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [globalTrialEnabled, setGlobalTrialEnabled] = useState<boolean>(true);

  // Modals States
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [newlyCreatedLicense, setNewlyCreatedLicense] = useState<any>(null);

  // Editing License State
  const [editingLicenseKey, setEditingLicenseKey] = useState<string | null>(null);
  const [editMerchantName, setEditMerchantName] = useState('');
  const [editMerchantPhone, setEditMerchantPhone] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editPlanType, setEditPlanType] = useState<'annual' | 'trial' | 'custom'>('annual');
  const [editMaxDevices, setEditMaxDevices] = useState(1);
  const [editExpiryDate, setEditExpiryDate] = useState('');

  // Automatically load licenses on mount if secret is already saved
  useEffect(() => {
    if (adminSecret && isAuthenticatedOwner) {
      fetchLicensesList(adminSecret);
      fetchRequestsList(adminSecret);
      fetchFeedbacks();
      fetchDevConfig();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchFeedbacks = async () => {
    try {
      const res = await fetch('/api/developer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list-feedback', admin_secret: adminSecret })
      });
      const data = await res.json();
      if (data.success) setFeedbacks(data.feedbacks);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchDevConfig = async () => {
    try {
      const res = await fetch('/api/developer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-config' })
      });
      const data = await res.json();
      if (data.success && data.config) setDevConfig(data.config);
    } catch (err) {
      console.error(err);
    }
  };

  const saveDevConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/developer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-config', admin_secret: adminSecret, config: devConfig })
      });
      if (res.ok) alert(isAr ? 'تم حفظ الإعدادات بنجاح!' : 'Settings saved successfully!');
    } catch (err) {
      console.error(err);
    }
  };

  const deleteFeedback = async (id: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذا المقترح؟' : 'Are you sure you want to delete this feedback?')) return;
    try {
      await fetch('/api/developer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-feedback', admin_secret: adminSecret, feedback_id: id })
      });
      fetchFeedbacks();
    } catch (err) {
      console.error(err);
    }
  };

  const generateLicense = () => {
    return 'SM-' + Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Date.now().toString(36).toUpperCase();
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const licenseKey = generateLicense();
    const now = new Date();
    const expiryDate = new Date(now);
    if (Number(durationMonths) === 12) {
      expiryDate.setDate(expiryDate.getDate() + (billingConfig.default_plan_duration_days || 365));
    } else {
      expiryDate.setMonth(expiryDate.getMonth() + Number(durationMonths));
    }

    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          admin_secret: adminSecret,
          timestamp: now.toISOString(),
          license_key: licenseKey,
          starts_at: now.toISOString(),
          expiry_date: expiryDate.toISOString(),
          status: 'active',
          subscription_status: 'active',
          plan_type: Number(durationMonths) === 12 ? 'annual' : 'custom',
          merchant_name: merchantName,
          phone: merchantPhone,
          max_devices: Number(maxDevices)
        })
      });

      const data = await res.json();
      if (res.ok) {
        localStorage.setItem('sm_developer_secret', adminSecret);
        
        // Save for Success Modal
        setNewlyCreatedLicense({
          key: licenseKey,
          merchantName: merchantName,
          expiryDate: expiryDate,
          maxDevices: Number(maxDevices)
        });
        
        // Reset states
        setMerchantName('');
        setMerchantPhone('');
        setShowAddModal(false);
        setShowSuccessModal(true);
        
        // Refresh list
        fetchLicensesList();
      } else {
        alert(data.error || 'Failed to create license');
      }
    } catch {
      alert('Network error, license was not saved');
    } finally {
      setLoading(false);
    }
  };

  async function fetchLicensesList(overrideSecret?: string): Promise<boolean> {
    const secretToUse = (overrideSecret ?? adminSecret).trim();
    if (!secretToUse) {
      setAuthError(isAr ? 'يرجى إدخال رمز المالك السري أولاً.' : 'Please enter ADMIN_SECRET first.');
      return false;
    }
    setListLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: secretToUse,
          action: 'list',
          timestamp: new Date().toISOString()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setLicensesList(data.licenses || {});
        if (data.stats) setServerStats(data.stats);
        if (data.system_config) {
          setBillingConfig(data.system_config);
          setGlobalTrialEnabled(!!data.system_config.free_access_enabled);
        } else if (typeof data.trial_enabled === 'boolean') {
          setGlobalTrialEnabled(data.trial_enabled);
        }
        setAdminSecret(secretToUse);
        setIsAuthenticatedOwner(true);
        localStorage.setItem('sm_developer_secret', secretToUse);
        localStorage.setItem('sm_owner_auth', 'true');
        return true;
      } else {
        const msg = data.error || (isAr ? 'تعذّر التحقق من رمز المالك.' : 'Failed to verify owner secret.');
        const isAuthError = res.status === 401 || (typeof msg === 'string' && msg.includes('ADMIN_SECRET is not configured'));
        if (isAuthError) {
          handleLogout();
          setAuthError(msg);
        } else {
          setAuthError(msg);
          alert(msg);
        }
        return false;
      }
    } catch (err) {
      console.error(err);
      setAuthError(isAr ? 'خطأ في الاتصال بالخادم.' : 'Network error fetching licenses.');
      return false;
    } finally {
      setListLoading(false);
    }
  }

  async function saveBillingConfig(nextConfig = billingConfig) {
    if (!adminSecret) return;
    setConfigSaving(true);
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'save-config',
          config: nextConfig
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.system_config) {
        setBillingConfig(data.system_config);
        setGlobalTrialEnabled(!!data.system_config.free_access_enabled);
        alert(isAr ? 'تم حفظ إعدادات الاشتراك بنجاح!' : 'Billing settings saved successfully!');
      } else {
        alert(data.error || 'Failed to save billing config');
      }
    } catch (err) {
      console.error(err);
      alert(isAr ? 'خطأ في الاتصال أثناء حفظ الإعدادات.' : 'Network error saving config');
    } finally {
      setConfigSaving(false);
    }
  }

  async function toggleGlobalTrial(enable: boolean) {
    if (!adminSecret) return;
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'toggle-trial',
          enabled: enable
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setGlobalTrialEnabled(data.trial_enabled);
        if (data.system_config) setBillingConfig(data.system_config);
      } else {
        alert(data.error || 'Failed to update trial status');
      }
    } catch (err) {
      console.error(err);
      alert('Network error updating trial status');
    }
  }

  async function handleExtendAnnual(key: string, value: any) {
    const annualDays = billingConfig.default_plan_duration_days || 365;
    if (
      !window.confirm(
        isAr
          ? `تأكيد تفعيل/تمديد الاشتراك السنوي (${annualDays} يوماً) لـ "${value.merchant_name || key}"؟`
          : `Confirm activating/extending annual plan (${annualDays} days) for "${value.merchant_name || key}"?`
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'extend-annual',
          license_key: key,
          days: annualDays,
          merchant_name: value.merchant_name,
          phone: value.phone,
          max_devices: value.max_devices,
          timestamp: new Date().toISOString()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await fetchLicensesList();
      } else {
        alert(data.error || 'Failed to extend annual plan');
      }
    } catch (err) {
      console.error(err);
      alert('Network error, action failed');
    } finally {
      setLoading(false);
    }
  }

  async function fetchRequestsList(overrideSecret?: string) {
    const secretToUse = overrideSecret || adminSecret;
    if (!secretToUse) return;
    try {
      const res = await fetch('/api/license-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: secretToUse,
          action: 'list'
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPendingRequests(data.requests || []);
      }
    } catch (err) {
      console.error(err);
    }
  }

  const handleApproveRequest = async (request: any) => {
    try {
      // 1. Mark request as approved
      await fetch('/api/license-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'approve',
          request_id: request.id
        })
      });
      
      // 2. Pre-fill modal
      setMerchantName(request.merchant_name);
      setMerchantPhone(request.phone || '');
      setDurationMonths(request.duration_months);
      setMaxDevices(1);
      
      // Refresh requests
      fetchRequestsList();
      
      // Open modal
      setShowAddModal(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذا الطلب؟' : 'Are you sure you want to delete this request?')) return;
    try {
      const res = await fetch('/api/license-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'delete',
          request_id: requestId
        })
      });
      if (res.ok) {
        fetchRequestsList();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const openEditModal = (key: string) => {
    const license = licensesList[key];
    setEditingLicenseKey(key);
    setEditMerchantName(license.merchant_name || '');
    setEditMerchantPhone(license.phone || '');
    setEditStatus(license.subscription_status || license.status || 'active');
    setEditPlanType(license.plan_type === 'trial' || license.plan_type === 'custom' ? license.plan_type : 'annual');
    setEditMaxDevices(license.max_devices || 1);
    
    // Format date for <input type="date" />
    if (license.expiry_date) {
      const dateObj = new Date(license.expiry_date);
      const yyyy = dateObj.getFullYear();
      const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dd = String(dateObj.getDate()).padStart(2, '0');
      setEditExpiryDate(`${yyyy}-${mm}-${dd}`);
    } else {
      setEditExpiryDate('');
    }
  };

  const handleQuickExtend = async (key: string, value: any, monthsToAdd: number) => {
    if (!window.confirm(isAr ? `تأكيد تمديد الترخيص بمقدار ${monthsToAdd} أشهر؟` : `Confirm extending license by ${monthsToAdd} months?`)) return;
    setLoading(true);
    try {
      const currentExpiry = new Date(value.expiry_date);
      let baseDate = currentExpiry;
      if (new Date() > currentExpiry) {
        baseDate = new Date();
      }
      
      const newExpiry = new Date(baseDate);
      newExpiry.setMonth(newExpiry.getMonth() + monthsToAdd);
      
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'save',
          license_key: key,
          expiry_date: newExpiry.toISOString(),
          status: value.status,
          merchant_name: value.merchant_name,
          phone: value.phone,
          max_devices: value.max_devices,
          timestamp: new Date().toISOString()
        })
      });

      if (res.ok) {
        await fetchLicensesList();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to update license');
      }
    } catch (err) {
      console.error(err);
      alert('Network error, action failed');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLicenseKey) return;
    setLoading(true);

    try {
      const expiryIso = new Date(editExpiryDate).toISOString();
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'save',
          license_key: editingLicenseKey,
          expiry_date: expiryIso,
          status: editStatus === 'expired' ? 'active' : editStatus,
          subscription_status: editStatus,
          plan_type: editPlanType,
          merchant_name: editMerchantName,
          phone: editMerchantPhone,
          max_devices: Number(editMaxDevices),
          timestamp: new Date().toISOString()
        })
      });

      if (res.ok) {
        setEditingLicenseKey(null);
        await fetchLicensesList();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to update license');
      }
    } catch (err) {
      console.error(err);
      alert('Network error, action failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteLicense = async (key: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذا الترخيص نهائياً؟' : 'Are you sure you want to delete this license?')) {
      return;
    }
    
    setLoading(true);
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          timestamp: new Date().toISOString(),
          action: 'delete',
          license_key: key
        })
      });

      const data = await res.json();
      if (res.ok) {
        fetchLicensesList();
      } else {
        alert(data.error || 'Failed to delete license');
      }
    } catch {
      alert('Network error, action failed');
    } finally {
      setLoading(false);
    }
  };

  const handleExtendExpiry = (months: number) => {
    if (!editExpiryDate) return;
    const dateObj = new Date(editExpiryDate);
    dateObj.setMonth(dateObj.getMonth() + months);
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    setEditExpiryDate(`${yyyy}-${mm}-${dd}`);
  };

  const handleClearDevices = async (key: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من مسح جميع الأجهزة المسجلة لهذا الترخيص؟ سيتمكن العميل من تفعيل اشتراكه على جهاز جديد.' : 'Are you sure you want to clear all devices? The customer can activate on a new device.')) return;
    setListLoading(true);
    try {
      const res = await fetch('/api/manage-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_secret: adminSecret,
          action: 'clear-devices',
          license_key: key,
          timestamp: new Date().toISOString()
        })
      });
      if (res.ok) {
        await fetchLicensesList();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to reset devices');
      }
    } catch (err) {
      console.error(err);
      alert('Network error');
    } finally {
      setListLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('sm_developer_secret');
    localStorage.removeItem('sm_owner_auth');
    setAdminSecret('');
    setIsAuthenticatedOwner(false);
    setLicensesList({});
    setPendingRequests([]);
    setFeedbacks([]);
    setServerStats(null);
    setTempSecretInput('');
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert(isAr ? 'تم نسخ كود التفعيل إلى الحافظة!' : 'License Key copied to clipboard!');
  };

  const shareViaWhatsApp = (license: any) => {
    const messageText = isAr 
      ? `أهلاً بك يا ${license.merchantName} 🌹\n\n` +
        `تم تفعيل اشتراكك في برنامج *Smart Market* بنجاح! 🎉\n\n` +
        `🔑 *كود الترخيص الخاص بك هو:*\n\`${license.key}\`\n\n` +
        `📅 *تاريخ الانتهاء:* ${new Date(license.expiryDate).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' })}\n` +
        `💻 *أقصى عدد للأجهزة:* ${license.maxDevices === 0 ? 'مفتوح (غير محدود)' : license.maxDevices}\n\n` +
        `شكراً لثقتكم بنا وتمنياتنا لكم بالتوفيق والنجاح!`
      : `Hello ${license.merchantName},\n\n` +
        `Your *Smart Market* license has been activated successfully! 🎉\n\n` +
        `🔑 *License Key:*\n\`${license.key}\`\n\n` +
        `📅 *Expiry Date:* ${new Date(license.expiryDate).toLocaleDateString()}\n` +
        `💻 *Max Devices:* ${license.maxDevices === 0 ? 'Unlimited' : license.maxDevices}\n\n` +
        `Thank you for choosing us!`;
        
    const encodedText = encodeURIComponent(messageText);
    window.open(`https://api.whatsapp.com/send?text=${encodedText}`, '_blank');
  };

  // Filtered List calculation
  const filteredLicenses = Object.entries(licensesList).filter(([key, value]) => {
    const matchSearch = 
      key.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (value.merchant_name && value.merchant_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (value.phone && value.phone.toLowerCase().includes(searchQuery.toLowerCase()));

    const expiryIso = value.expires_at || value.expiry_date;
    const isExpired = expiryIso ? new Date() > new Date(expiryIso) : false;
    const subStatus = value.subscription_status || value.status;
    
    if (statusFilter === 'all') return matchSearch;
    if (statusFilter === 'paid') return matchSearch && value.type !== 'trial';
    if (statusFilter === 'trial') return matchSearch && value.type === 'trial';
    if (statusFilter === 'online') return matchSearch && !!value.is_online;
    if (statusFilter === 'active') return matchSearch && subStatus === 'active' && !isExpired;
    if (statusFilter === 'expired') return matchSearch && (isExpired || subStatus === 'expired');
    if (statusFilter === 'pending_review') return matchSearch && subStatus === 'pending_review';
    if (statusFilter === 'suspended') return matchSearch && (subStatus === 'suspended' || value.status === 'suspended');
    if (statusFilter === 'disabled') return matchSearch && value.status === 'disabled';
    return matchSearch;
  });

  // Separated Stats Calculation (prefers server-computed KV stats)
  const localRecords = Object.values(licensesList);
  const totalSubscribers = serverStats?.total_records ?? localRecords.length;
  const paidActiveCount = serverStats?.paid_active ?? localRecords.filter(
    (l) => l.type !== 'trial' && (l.subscription_status || l.status) === 'active' && new Date() <= new Date(l.expires_at || l.expiry_date)
  ).length;
  const paidTotalCount = serverStats?.paid_total ?? localRecords.filter((l) => l.type !== 'trial').length;
  const trialActiveCount = serverStats?.trial_active ?? localRecords.filter(
    (l) => l.type === 'trial' && (l.subscription_status || l.status) === 'active' && new Date() <= new Date(l.expires_at || l.expiry_date)
  ).length;
  const trialTotalCount = serverStats?.trial_total ?? localRecords.filter((l) => l.type === 'trial').length;
  const expiredSubscribers = serverStats?.total_expired ?? localRecords.filter(
    (l) => new Date() > new Date(l.expires_at || l.expiry_date)
  ).length;
  const suspendedSubscribers = serverStats?.total_suspended ?? localRecords.filter(
    (l) => l.status === 'suspended' || l.subscription_status === 'suspended'
  ).length;
  const onlineNowCount = serverStats?.online_now_15m ?? localRecords.filter((l) => !!l.is_online).length;
  const pendingRequestsCount = serverStats?.pending_requests ?? pendingRequests.filter((r) => r.status !== 'approved').length;
  const activatedDevices = serverStats?.activated_devices ?? localRecords.reduce(
    (acc, curr) => acc + (curr.activated_devices ? curr.activated_devices.length : 0), 0
  );

  // Render secure owner login state (verified ONLY against Vercel ADMIN_SECRET on server)
  if (!isAuthenticatedOwner || !adminSecret) {
    const handleOwnerSecretSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const secret = tempSecretInput.trim();
      if (!secret) return;
      setAuthChecking(true);
      const ok = await fetchLicensesList(secret);
      setAuthChecking(false);
      if (ok) {
        fetchRequestsList(secret);
        fetchDevConfig();
      }
    };

    return (
      <div className="flex items-center justify-center min-h-[70vh] px-4">
        <div className="bg-white dark:bg-[#1f2028] p-8 rounded-2xl shadow-xl border border-black/10 dark:border-white/10 w-full max-w-md space-y-6 text-center animate-in fade-in zoom-in duration-300">
          <div className="mx-auto w-16 h-16 bg-purple-500/10 flex items-center justify-center rounded-full text-[var(--color-primary)]">
            <ShieldCheck size={40} />
          </div>
          <div>
            <h2 className="text-2xl font-bold mb-2">
              {isAr ? 'بوابة المالك الآمنة' : 'Secure Owner Portal'}
            </h2>
            <p className="text-sm opacity-60">
              {isAr
                ? 'أدخل الرمز السري المضبوط في متغير البيئة ADMIN_SECRET على Vercel.'
                : 'Enter the ADMIN_SECRET configured in Vercel Environment Variables.'}
            </p>
          </div>
          
          <form onSubmit={handleOwnerSecretSubmit} className="space-y-4">
            <div className="relative">
              <input 
                type="password"
                required
                value={tempSecretInput}
                onChange={(e) => setTempSecretInput(e.target.value)}
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] focus:bg-transparent outline-none transition-all text-center font-mono font-bold tracking-wider"
                placeholder={isAr ? 'أدخل ADMIN_SECRET' : 'Enter ADMIN_SECRET'}
              />
              <KeyRound className="absolute left-3.5 top-3.5 opacity-40" size={18} />
            </div>
            {authError && (
              <p className="text-xs font-bold text-red-500 bg-red-500/10 border border-red-500/20 rounded-xl p-2.5">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={authChecking}
              className="w-full py-3 bg-[var(--color-primary)] hover:brightness-110 text-white rounded-xl active:scale-95 transition-all font-bold cursor-pointer shadow-md shadow-purple-500/20 disabled:opacity-50"
            >
              {authChecking ? (isAr ? 'جاري التحقق...' : 'Verifying...') : (isAr ? '🔑 دخول سحابي آمن' : '🔑 Secure Cloud Login')}
            </button>
          </form>
          <div className="pt-4 border-t border-black/5 dark:border-white/5 mt-4">
            <Link to="/" className="text-xs text-[var(--color-primary)] font-bold hover:underline inline-flex items-center gap-1">
              {isAr ? 'العودة للبرنامج الرئيسي ↩️' : 'Go back to POS App ↩️'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-black/10 dark:border-white/10 pb-4 gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="text-[var(--color-primary)]" size={32} />
            <h2 className="text-2xl font-black tracking-tight">{isAr ? 'نظام إدارة المشتركين والاشتراكات' : 'Subscription & License Dashboard'}</h2>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-green-500/10 text-green-500 flex items-center gap-1 border border-green-500/10">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span>
              {isAr ? 'سحابي' : 'Cloud'}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">{isAr ? 'تحكم بالاشتراكات السحابية، وقم بتمديد الصلاحية ومسح أجهزة المشتركين مباشرة.' : 'Manage cloud licenses, extend subscriptions, and clear active device fingerprints.'}</p>
        </div>
        
        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={() => fetchLicensesList()}
            disabled={listLoading}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 border border-black/10 dark:border-white/10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={16} className={listLoading ? 'animate-spin' : ''} />
            {isAr ? 'تحديث البيانات' : 'Refresh Cloud'}
          </button>
          
          <button
            onClick={() => setShowAddModal(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl active:scale-95 transition-all text-sm font-bold cursor-pointer shadow-md shadow-emerald-500/20"
          >
            <PlusCircle size={16} />
            {isAr ? 'إضافة مشترك جديد' : 'New Subscriber'}
          </button>

          <button
            onClick={handleLogout}
            className="px-4 py-2.5 text-xs font-bold bg-red-500/10 text-red-500 hover:bg-red-500/15 rounded-xl active:scale-95 transition-all cursor-pointer border border-red-500/10"
          >
            {isAr ? 'تسجيل الخروج' : 'Logout'}
          </button>

          <Link
            to="/"
            className="px-4 py-2.5 text-xs font-bold bg-purple-500/10 text-[var(--color-primary)] hover:bg-purple-500/15 rounded-xl active:scale-95 transition-all cursor-pointer border border-purple-500/10 flex items-center justify-center gap-1"
          >
            {isAr ? 'العودة للبرنامج ↩️' : 'Back to POS ↩️'}
          </Link>
        </div>
      </div>

      {/* Tabs UI */}
      <div className="flex border-b border-black/10 dark:border-white/10 mb-4">
        <button
          onClick={() => setActiveTab('licenses')}
          className={`px-6 py-3 font-bold text-sm border-b-2 transition-colors ${
            activeTab === 'licenses'
              ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {isAr ? 'التراخيص النشطة' : 'Active Licenses'}
        </button>
        <button
          onClick={() => { setActiveTab('requests'); fetchRequestsList(); }}
          className={`px-6 py-3 font-bold text-sm border-b-2 transition-colors relative ${
            activeTab === 'requests'
              ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {isAr ? 'طلبات التفعيل' : 'Activation Requests'}
          {pendingRequests.length > 0 && (
            <span className="absolute top-1.5 left-2 bg-red-500 text-white text-[10px] w-5 h-5 flex items-center justify-center rounded-full animate-bounce">
              {pendingRequests.length}
            </span>
          )}
        </button>
        <button
          onClick={() => { setActiveTab('feedbacks'); fetchFeedbacks(); }}
          className={`px-6 py-3 font-bold text-sm border-b-2 transition-colors relative ${
            activeTab === 'feedbacks'
              ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {isAr ? 'آراء العملاء' : 'Feedback'}
        </button>
        <button
          onClick={() => { setActiveTab('settings'); fetchDevConfig(); }}
          className={`px-6 py-3 font-bold text-sm border-b-2 transition-colors relative ${
            activeTab === 'settings'
              ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {isAr ? 'إعدادات المطور' : 'Dev Settings'}
        </button>
      </div>

      {activeTab === 'licenses' && (
        <>
          {/* Separated Stats Overview */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-purple-500/10 text-[var(--color-primary)] rounded-xl shrink-0">
                <Users size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'إجمالي السجلات' : 'Total Records'}</p>
                <h4 className="text-xl font-extrabold">{totalSubscribers}</h4>
                <p className="text-[10px] text-gray-400">{paidTotalCount} {isAr ? 'مدفوع' : 'paid'} / {trialTotalCount} {isAr ? 'تجريبي' : 'trial'}</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 text-emerald-500 rounded-xl shrink-0">
                <UserCheck size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'مدفوع نشط' : 'Active Paid'}</p>
                <h4 className="text-xl font-extrabold">{paidActiveCount}</h4>
                <p className="text-[10px] text-gray-400">{activatedDevices} {isAr ? 'أجهزة مفعّلة' : 'devices'}</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-blue-500/10 text-blue-500 rounded-xl shrink-0">
                <Zap size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'تجريبي نشط' : 'Active Trial'}</p>
                <h4 className="text-xl font-extrabold">{trialActiveCount}</h4>
                <p className="text-[10px] text-gray-400">{billingConfig.trial_duration_days} {isAr ? 'يوماً' : 'days'}</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-red-500/10 text-red-500 rounded-xl shrink-0">
                <Ban size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'منتهي / موقوف' : 'Expired / Susp.'}</p>
                <h4 className="text-xl font-extrabold">{expiredSubscribers}</h4>
                <p className="text-[10px] text-gray-400">{suspendedSubscribers} {isAr ? 'موقوف' : 'suspended'}</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-green-500/10 text-green-600 rounded-xl shrink-0">
                <Activity size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'متصل الآن (15د)' : 'Online (15m)'}</p>
                <h4 className="text-xl font-extrabold">{onlineNowCount}</h4>
                <p className="text-[10px] text-gray-400">{isAr ? 'heartbeat خفيف' : 'throttled'}</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex items-center gap-3">
              <div className="p-2.5 bg-amber-500/10 text-amber-500 rounded-xl shrink-0">
                <Clock size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500 truncate">{isAr ? 'طلبات معلّقة' : 'Pending Req.'}</p>
                <h4 className="text-xl font-extrabold">{pendingRequestsCount}</h4>
                <p className="text-[10px] text-gray-400">{isAr ? 'قيد المراجعة' : 'to review'}</p>
              </div>
            </div>
          </div>

          {/* Central Billing & Trial Config Panel */}
          <div className="bg-white dark:bg-[#1f2028] p-5 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 space-y-4 mb-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl ${globalTrialEnabled && billingConfig.billing_mode !== 'paid_only' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-600'}`}>
                  <SlidersHorizontal size={22} />
                </div>
                <div>
                  <h4 className="font-bold text-sm">
                    {isAr ? 'التحكم المركزي في خطة الاشتراك والتسجيل المجاني' : 'Central Billing & Free Access Control'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {billingConfig.free_access_enabled && billingConfig.billing_mode !== 'paid_only'
                      ? (isAr
                          ? `✅ التسجيل المجاني الجديد مفعّل (الوضع: ${billingConfig.billing_mode === 'annual_promo' ? 'عرض سنوي' : `تجريبي ${billingConfig.trial_duration_days} يوماً`}).`
                          : `✅ New free registration active (mode: ${billingConfig.billing_mode}).`)
                      : (isAr
                          ? '⛔ التسجيل المجاني الجديد متوقف — يُحفظ وصول المشتركين والتجارب السارية ولا يتأثرون.'
                          : '⛔ New free registration paused — existing active subscribers/trials remain unaffected.')}
                  </p>
                </div>
              </div>

              <button
                onClick={() => toggleGlobalTrial(!globalTrialEnabled)}
                className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-sm active:scale-95 shrink-0 ${
                  globalTrialEnabled
                    ? 'bg-red-500/10 text-red-600 hover:bg-red-500 hover:text-white border border-red-500/20'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-emerald-600/20'
                }`}
              >
                {globalTrialEnabled
                  ? (isAr ? '🔴 إيقاف التسجيل المجاني الجديد' : '🔴 Pause New Free Access')
                  : (isAr ? '🟢 فتح التسجيل المجاني الجديد' : '🟢 Enable New Free Access')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-black/5 dark:border-white/5 items-end">
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAr ? 'وضع الفوترة (billing_mode)' : 'Billing Mode'}</label>
                <select
                  value={billingConfig.billing_mode}
                  onChange={(e) => setBillingConfig((c) => ({ ...c, billing_mode: e.target.value as 'trial' | 'paid_only' | 'annual_promo' }))}
                  className="w-full p-2 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-xs font-semibold cursor-pointer"
                >
                  <option value="trial">{isAr ? 'تجريبي (trial - الافتراضي)' : 'Trial (default)'}</option>
                  <option value="paid_only">{isAr ? 'مدفوع فقط (paid_only)' : 'Paid Only'}</option>
                  <option value="annual_promo">{isAr ? 'عرض سنوي (annual_promo)' : 'Annual Promo'}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAr ? 'مدة التجربة الأولية (يوم)' : 'Trial Duration (Days)'}</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={billingConfig.trial_duration_days}
                  onChange={(e) => setBillingConfig((c) => ({ ...c, trial_duration_days: Math.max(1, Number(e.target.value) || 30) }))}
                  className="w-full p-2 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAr ? 'مدة الاشتراك السنوي (يوم)' : 'Annual Plan (Days)'}</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={billingConfig.default_plan_duration_days}
                  onChange={(e) => setBillingConfig((c) => ({ ...c, default_plan_duration_days: Math.max(1, Number(e.target.value) || 365) }))}
                  className="w-full p-2 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-xs font-mono font-bold"
                />
              </div>

              <button
                onClick={() => saveBillingConfig()}
                disabled={configSaving}
                className="w-full py-2 px-4 bg-[var(--color-primary)] hover:brightness-110 text-white rounded-xl text-xs font-bold cursor-pointer active:scale-95 transition-all disabled:opacity-50"
              >
                {configSaving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? '💾 حفظ إعدادات النظام' : '💾 Save System Config')}
              </button>
            </div>
          </div>

          {/* Control Bar - Search & Filter */}
          <div className="bg-white dark:bg-[#1f2028] p-4 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 flex flex-col sm:flex-row gap-3 items-center justify-between mb-6">
            <div className="relative w-full sm:w-80">
              <input 
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] focus:bg-transparent outline-none transition-all text-sm"
                placeholder={isAr ? '🔍 ابحث باسم التاجر أو كود التفعيل...' : '🔍 Search by merchant or license key...'}
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs opacity-60 hidden sm:inline">{isAr ? 'تصفية الحالة:' : 'Filter Status:'}</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full sm:w-auto p-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-sm cursor-pointer"
              >
                <option value="all">{isAr ? 'جميع الحالات' : 'All Statuses'}</option>
                <option value="paid">{isAr ? 'المشتركون المدفوعون فقط' : 'Paid Only'}</option>
                <option value="trial">{isAr ? 'الفترة التجريبية فقط' : 'Trials Only'}</option>
                <option value="online">{isAr ? '🟢 المتصلون حالياً (15د)' : '🟢 Online Now (15m)'}</option>
                <option value="active">{isAr ? 'نشط فقط' : 'Active Only'}</option>
                <option value="expired">{isAr ? 'منتهي الصلاحية فقط' : 'Expired Only'}</option>
                <option value="pending_review">{isAr ? 'قيد المراجعة' : 'Pending Review'}</option>
                <option value="suspended">{isAr ? 'موقوف مؤقتاً' : 'Suspended'}</option>
                <option value="disabled">{isAr ? 'ملغى' : 'Disabled'}</option>
              </select>
            </div>
          </div>

          {/* List of existing licenses */}
          <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-sm border border-black/10 dark:border-white/10">
            {filteredLicenses.length === 0 ? (
              <div className="text-center py-20 border border-dashed border-black/10 dark:border-white/10 rounded-2xl space-y-4">
                <Laptop className="mx-auto text-gray-300 dark:text-gray-600 animate-pulse animate-duration-1000" size={60} />
                <div className="max-w-xs mx-auto">
                  <p className="text-sm font-semibold opacity-70">
                    {isAr ? 'لم يتم العثور على أي مشتركين' : 'No Subscribers Found'}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {isAr ? 'اضغط على زر تحديث البيانات لجلب المشتركين السحابيين أو قم بإضافة مشترك جديد.' : 'Try refreshing the data or add a new merchant license.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right dir-auto">
                  <thead>
                    <tr className="border-b border-black/10 dark:border-white/10 text-gray-500 font-bold">
                      <th className="px-4 py-3 pb-4 text-right">{isAr ? 'التاجر / المحل' : 'Merchant'}</th>
                      <th className="px-4 py-3 pb-4 text-right">{isAr ? 'كود التفعيل' : 'License Key'}</th>
                      <th className="px-4 py-3 pb-4 text-right">{isAr ? 'تاريخ الانتهاء' : 'Expiry Date'}</th>
                      <th className="px-4 py-3 pb-4 text-right">{isAr ? 'الأجهزة' : 'Devices'}</th>
                      <th className="px-4 py-3 pb-4 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="px-4 py-3 pb-4 text-center">{isAr ? 'إجراءات التحكم' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredLicenses.map(([key, value]: [string, any]) => {
                      const expiry = new Date(value.expiry_date);
                      const isExpired = new Date() > expiry;
                      const activeCount = value.activated_devices ? value.activated_devices.length : 0;
                      const maxDev = value.max_devices || 1;

                      return (
                        <tr key={key} className="hover:bg-black/[0.01] dark:hover:bg-white/[0.01] transition-colors">
                          <td className="px-4 py-4.5 font-bold text-base text-[var(--color-primary)]">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5">
                                {value.is_online && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-green-500 animate-pulse shrink-0"
                                    title={isAr ? 'متصل حالياً (آخر 15 دقيقة)' : 'Online (last 15m)'}
                                  />
                                )}
                                <span className="font-bold text-gray-900 dark:text-white">
                                  {value.merchant_name || '---'}
                                </span>
                              </div>
                              {value.phone && (
                                <span className="text-xs text-gray-500 font-mono mt-0.5" dir="ltr">
                                  {value.phone}
                                </span>
                              )}
                              {value.last_seen && (
                                <span className="text-[10px] text-gray-400 font-normal mt-0.5">
                                  {isAr ? 'آخر ظهور:' : 'Last seen:'} {new Date(value.last_seen).toLocaleString(isAr ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          </td>
                          
                          <td className="px-4 py-4.5">
                            <div className="flex items-center gap-2 font-mono text-xs">
                              <span className="bg-black/5 dark:bg-white/5 px-2.5 py-1 rounded-lg text-gray-700 dark:text-gray-300 font-semibold border border-black/5 dark:border-white/5 select-all">
                                {key}
                              </span>
                              {value.type === 'trial' ? (
                                <span className="bg-blue-500/10 text-blue-600 px-2 py-0.5 rounded text-[10px] font-bold shrink-0">
                                  {isAr ? 'تجريبي' : 'Trial'}
                                </span>
                              ) : (
                                <span className="bg-purple-500/10 text-[var(--color-primary)] px-2 py-0.5 rounded text-[10px] font-bold shrink-0">
                                  {value.plan_type === 'annual' ? (isAr ? 'سنوي' : 'Annual') : (isAr ? 'مخصّص' : 'Custom')}
                                </span>
                              )}
                              <button
                                onClick={() => copyToClipboard(key)}
                                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg active:scale-95 transition-all text-gray-500 cursor-pointer"
                                title={isAr ? 'نسخ الكود' : 'Copy Key'}
                              >
                                <Copy size={14} />
                              </button>
                            </div>
                          </td>

                          <td className="px-4 py-4.5">
                            <div className="flex flex-col">
                              <span className={`font-semibold ${isExpired ? 'text-red-500 font-bold' : 'text-gray-700 dark:text-gray-300'}`}>
                                {expiry.toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                              </span>
                              {isExpired && (
                                <span className="text-[10px] text-red-500 font-bold bg-red-500/10 px-1.5 py-0.5 rounded w-fit mt-0.5">
                                  {isAr ? '🚨 منتهي الصلاحية' : '🚨 Expired'}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-4.5">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1 text-xs font-semibold">
                                <Smartphone size={14} className="opacity-60" />
                                <span>{activeCount} / {maxDev === 0 ? '∞' : maxDev} أجهزة</span>
                              </div>
                              {activeCount > 0 && (
                                <button
                                  onClick={() => handleClearDevices(key)}
                                  className="text-[11px] text-red-500 font-medium hover:underline text-right cursor-pointer"
                                >
                                  ♻️ مسح الأجهزة
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-4.5 text-center">
                            {(() => {
                              const subStatus = value.subscription_status || (isExpired ? 'expired' : value.status);
                              return (
                                <span className={`inline-flex px-3 py-1 rounded-full text-xs font-bold border ${
                                  subStatus === 'active' && !isExpired
                                    ? 'bg-green-500/10 text-green-600 border-green-500/10'
                                    : subStatus === 'pending_review'
                                    ? 'bg-blue-500/10 text-blue-600 border-blue-500/10'
                                    : subStatus === 'suspended'
                                    ? 'bg-amber-500/10 text-amber-600 border-amber-500/10'
                                    : 'bg-red-500/10 text-red-600 border-red-500/10'
                                }`}>
                                  {subStatus === 'active' && !isExpired && (isAr ? 'نشط' : 'Active')}
                                  {(subStatus === 'expired' || (subStatus === 'active' && isExpired)) && (isAr ? 'منتهي' : 'Expired')}
                                  {subStatus === 'pending_review' && (isAr ? 'قيد المراجعة' : 'Pending Review')}
                                  {subStatus === 'suspended' && (isAr ? 'موقوف' : 'Suspended')}
                                  {subStatus === 'disabled' && (isAr ? 'ملغى' : 'Disabled')}
                                </span>
                              );
                            })()}
                          </td>

                          <td className="px-4 py-4.5 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => openEditModal(key)}
                                className="p-1.5 bg-blue-500/10 text-blue-600 hover:bg-blue-500 hover:text-white rounded-lg transition-all cursor-pointer"
                                title={isAr ? 'تعديل وتمديد' : 'Edit & Extend'}
                              >
                                <Edit2 size={16} />
                              </button>
                              
                              <div className="flex bg-black/5 dark:bg-white/5 rounded-lg p-0.5">
                                <button
                                  onClick={() => handleQuickExtend(key, value, 1)}
                                  className="px-2 py-1 text-[10px] font-bold hover:bg-emerald-500 hover:text-white rounded-md transition-colors"
                                  title="+1 Month"
                                >
                                  +1ش
                                </button>
                                <button
                                  onClick={() => handleQuickExtend(key, value, 3)}
                                  className="px-2 py-1 text-[10px] font-bold hover:bg-emerald-500 hover:text-white rounded-md transition-colors"
                                  title="+3 Months"
                                >
                                  +3ش
                                </button>
                                <button
                                  onClick={() => handleQuickExtend(key, value, 6)}
                                  className="px-2 py-1 text-[10px] font-bold hover:bg-emerald-500 hover:text-white rounded-md transition-colors"
                                  title="+6 Months"
                                >
                                  +6ش
                                </button>
                                <button
                                  onClick={() => handleExtendAnnual(key, value)}
                                  className="px-2 py-1 text-[10px] font-bold bg-purple-500/10 text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white rounded-md transition-colors cursor-pointer"
                                  title={isAr ? `تفعيل/تمديد سنوي (+${billingConfig.default_plan_duration_days || 365} يوماً)` : 'Activate/Extend Annual (+365d)'}
                                >
                                  +{billingConfig.default_plan_duration_days || 365}ي
                                </button>
                              </div>
                              <button
                                onClick={() => shareViaWhatsApp({
                                  key: key,
                                  merchantName: value.merchant_name,
                                  expiryDate: value.expiry_date,
                                  maxDevices: value.max_devices
                                })}
                                className="p-1.5 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500 hover:text-white rounded-lg transition-all cursor-pointer"
                                title={isAr ? 'إرسال ترخيص عبر الواتساب' : 'Share via WhatsApp'}
                              >
                                <Share2 size={16} />
                              </button>
                              <button
                                onClick={() => handleDeleteLicense(key)}
                                className="p-1.5 bg-red-500/10 text-red-600 hover:bg-red-500 hover:text-white rounded-lg transition-all cursor-pointer"
                                title={isAr ? 'حذف' : 'Delete'}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Requests Tab */}
      {activeTab === 'requests' && (
        <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-sm border border-black/10 dark:border-white/10">
          <h3 className="text-lg font-bold mb-4">{isAr ? 'طلبات التفعيل والتمديد' : 'Activation Requests'}</h3>
          
          {pendingRequests.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-black/10 dark:border-white/10 rounded-2xl space-y-4">
              <ShieldCheck className="mx-auto text-gray-300 dark:text-gray-600" size={60} />
              <p className="text-sm font-semibold opacity-70">
                {isAr ? 'لا توجد طلبات معلقة حالياً' : 'No pending requests'}
              </p>
            </div>
          ) : (
            <div className="grid gap-4">
              {pendingRequests.map(req => (
                <div key={req.id} className="p-4 rounded-xl border border-black/10 dark:border-white/10 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                  <div>
                    <h4 className="font-bold text-[var(--color-primary)] text-lg mb-1">{req.merchant_name}</h4>
                    <div className="text-xs text-gray-500 flex flex-wrap gap-4 mt-1">
                      <span>{isAr ? 'المدة المطلوبة:' : 'Requested Duration:'} <strong className="text-gray-700 dark:text-gray-300">{req.duration_months} {isAr ? 'أشهر' : 'months'}</strong></span>
                      {req.phone && <span>{isAr ? 'الهاتف:' : 'Phone:'} <strong className="text-gray-700 dark:text-gray-300" dir="ltr">{req.phone}</strong></span>}
                      <span>{isAr ? 'تاريخ الطلب:' : 'Date:'} {new Date(req.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="text-[10px] font-mono text-gray-400 mt-2">
                      ID: {req.hardware_fingerprint}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {req.status === 'approved' ? (
                      <span className="px-4 py-2 bg-green-500/10 text-green-600 rounded-xl font-bold text-sm">
                        {isAr ? 'تمت الموافقة ✓' : 'Approved ✓'}
                      </span>
                    ) : (
                      <>
                        <button
                          onClick={() => handleRejectRequest(req.id)}
                          className="px-4 py-2 border border-red-500/20 text-red-500 hover:bg-red-500/10 rounded-xl transition-all text-sm font-bold cursor-pointer"
                        >
                          {isAr ? 'رفض الطلب' : 'Reject'}
                        </button>
                        <button
                          onClick={() => handleApproveRequest(req)}
                          className="px-4 py-2 bg-emerald-500 text-white hover:bg-emerald-600 rounded-xl transition-all text-sm font-bold flex items-center gap-2 cursor-pointer shadow-md shadow-emerald-500/20"
                        >
                          <CheckCircle size={16} />
                          {isAr ? 'موافقة وتوليد مفتاح' : 'Approve & Generate'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FEEDBACKS TAB */}
      {activeTab === 'feedbacks' && (
        <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 animate-in fade-in zoom-in-95 duration-300">
          <div className="flex items-center justify-between mb-6 border-b border-black/5 dark:border-white/5 pb-4">
            <h2 className="text-xl font-bold text-[var(--color-primary)] flex items-center gap-2">
              <MessageSquare size={24} />
              {isAr ? 'آراء واقتراحات العملاء' : 'Customer Feedback'}
            </h2>
            <button onClick={fetchFeedbacks} className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors">
              <RefreshCw size={20} />
            </button>
          </div>

          {feedbacks.length === 0 ? (
            <div className="text-center py-10 text-gray-500">
              <MessageCircle size={48} className="mx-auto mb-4 opacity-20" />
              <p>{isAr ? 'لا توجد مقترحات أو آراء حتى الآن' : 'No feedback yet'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {feedbacks.map(fb => (
                <div key={fb.id} className="bg-black/5 dark:bg-white/5 p-4 rounded-xl border border-transparent hover:border-black/10 dark:hover:border-white/10 transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map(star => (
                        <Star key={star} size={16} className={star <= fb.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'} />
                      ))}
                    </div>
                    <span className="text-xs text-gray-500">{new Date(fb.date).toLocaleDateString(isAr ? 'ar-SA' : 'en-US')}</span>
                  </div>
                  <p className="font-medium mb-4 whitespace-pre-wrap">{fb.message}</p>
                  
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-black/5 dark:border-white/5 mt-auto">
                    <div className="text-sm text-gray-600 dark:text-gray-400">
                      <div>👤 {fb.name}</div>
                      {fb.phone && <div>📞 {fb.phone}</div>}
                    </div>
                    <div className="flex gap-2">
                      {fb.phone && (
                        <a 
                          href={`https://wa.me/${fb.phone.replace(/^0+/, '')}`} 
                          target="_blank" 
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-bold transition-colors"
                        >
                          {isAr ? 'واتساب' : 'WhatsApp'}
                        </a>
                      )}
                      <button 
                        onClick={() => deleteFeedback(fb.id)}
                        className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-600 rounded-lg transition-colors"
                        title={isAr ? 'حذف المقترح' : 'Delete'}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SETTINGS TAB */}
      {activeTab === 'settings' && (
        <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-sm border border-black/10 dark:border-white/10 animate-in fade-in zoom-in-95 duration-300">
          <div className="flex items-center gap-2 mb-6 border-b border-black/5 dark:border-white/5 pb-4">
            <Settings size={24} className="text-[var(--color-primary)]" />
            <h2 className="text-xl font-bold text-[var(--color-primary)]">{isAr ? 'إعدادات واجهة العملاء' : 'Client Interface Settings'}</h2>
          </div>

          <form onSubmit={saveDevConfig} className="space-y-6 max-w-2xl">
            <div className="flex items-center gap-3 bg-orange-50 dark:bg-orange-900/10 p-4 rounded-xl border border-orange-200 dark:border-orange-900/30">
              <input 
                type="checkbox" 
                id="show_beta"
                checked={devConfig.show_beta_warning}
                onChange={(e) => setDevConfig({...devConfig, show_beta_warning: e.target.checked})}
                className="w-5 h-5 accent-[var(--color-primary)]"
              />
              <label htmlFor="show_beta" className="font-bold text-orange-800 dark:text-orange-300 cursor-pointer">
                {isAr ? 'عرض تنبيه النسخة التجريبية (Beta) للعملاء' : 'Show Beta Warning to clients'}
              </label>
            </div>

            <div className="space-y-4">
              <h3 className="font-bold text-lg border-b border-black/5 dark:border-white/5 pb-2">{isAr ? 'قسم التحديثات' : 'Updates Section'}</h3>
              
              <div>
                <label className="block font-medium mb-1">{isAr ? 'عنوان التحديثات' : 'Updates Title'}</label>
                <input 
                  type="text"
                  value={devConfig.ads_title}
                  onChange={(e) => setDevConfig({...devConfig, ads_title: e.target.value})}
                  className="w-full px-4 py-2 bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] rounded-xl outline-none"
                  placeholder={isAr ? 'مثال: التحديثات الأخيرة' : 'e.g. Latest Updates'}
                />
              </div>

              <div>
                <label className="block font-medium mb-1">{isAr ? 'تفاصيل التحديثات أو الإعلان' : 'Updates Details or Ad'}</label>
                <textarea 
                  value={devConfig.ads_text}
                  onChange={(e) => setDevConfig({...devConfig, ads_text: e.target.value})}
                  className="w-full p-4 bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] rounded-xl outline-none min-h-[120px]"
                  placeholder={isAr ? 'اكتب تفاصيل الميزات الجديدة هنا...' : 'Write updates here...'}
                />
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="font-bold text-lg border-b border-black/5 dark:border-white/5 pb-2">{isAr ? 'الروابط المهمة' : 'Important Links'}</h3>
              
              <div>
                <label className="block font-medium mb-1 text-red-500">{isAr ? 'رابط قناة اليوتيوب (شروحات)' : 'YouTube Tutorial Link'}</label>
                <input 
                  type="url"
                  value={devConfig.youtube_link}
                  onChange={(e) => setDevConfig({...devConfig, youtube_link: e.target.value})}
                  className="w-full px-4 py-2 bg-black/5 dark:bg-white/5 border border-transparent focus:border-red-500 rounded-xl outline-none dir-ltr text-left"
                  placeholder="https://youtube.com/..."
                />
              </div>

              <div>
                <label className="block font-medium mb-1 text-blue-500">{isAr ? 'رابط قناة التليجرام' : 'Telegram Channel Link'}</label>
                <input 
                  type="url"
                  value={devConfig.telegram_link}
                  onChange={(e) => setDevConfig({...devConfig, telegram_link: e.target.value})}
                  className="w-full px-4 py-2 bg-black/5 dark:bg-white/5 border border-transparent focus:border-blue-500 rounded-xl outline-none dir-ltr text-left"
                  placeholder="https://t.me/..."
                />
              </div>

              <div>
                <label className="block font-medium mb-1 text-[var(--color-primary)]">{isAr ? 'رابط برامجنا الأخرى' : 'Other Apps Link'}</label>
                <input 
                  type="url"
                  value={devConfig.other_apps_link}
                  onChange={(e) => setDevConfig({...devConfig, other_apps_link: e.target.value})}
                  className="w-full px-4 py-2 bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] rounded-xl outline-none dir-ltr text-left"
                  placeholder="https://..."
                />
              </div>
            </div>

            <button type="submit" className="px-6 py-3 bg-[var(--color-primary)] text-white font-bold rounded-xl hover:brightness-110 active:scale-95 transition-all w-full sm:w-auto">
              {isAr ? 'حفظ التعديلات' : 'Save Settings'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL 1: ADD SUBSCRIBER */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-xl border border-black/10 dark:border-white/10 w-full max-w-md animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-black/5 dark:border-white/5 pb-3 mb-4">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <PlusCircle className="text-emerald-500" size={20} />
                {isAr ? 'إضافة مشترك جديد وتوليد ترخيص' : 'Add New Subscriber'}
              </h3>
              <button 
                onClick={() => setShowAddModal(false)}
                className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateLicense} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'اسم التاجر / المحل' : 'Merchant / Shop Name'}</label>
                <input 
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none transition-all"
                  placeholder={isAr ? 'مثال: سوبرماركت الهلال' : 'e.g. Al-Hilal Market'}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'رقم الهاتف (اختياري)' : 'Phone Number (Optional)'}</label>
                <input 
                  type="text"
                  value={merchantPhone}
                  onChange={(e) => setMerchantPhone(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none transition-all dir-ltr"
                  placeholder="07xxxxxxx"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'مدة صلاحية التفعيل' : 'License Duration'}</label>
                <select 
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none cursor-pointer"
                >
                  <option value={1}>{isAr ? 'شهر واحد (تجربة)' : '1 Month (Trial)'}</option>
                  <option value={3}>{isAr ? '3 أشهر' : '3 Months'}</option>
                  <option value={6}>{isAr ? '6 أشهر' : '6 Months'}</option>
                  <option value={12}>{isAr ? 'سنة واحدة' : '1 Year'}</option>
                  <option value={24}>{isAr ? 'سنتين' : '2 Years'}</option>
                  <option value={60}>{isAr ? '5 سنوات' : '5 Years'}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'الحد الأقصى للأجهزة' : 'Max Allowed Devices'}</label>
                <select 
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none cursor-pointer"
                >
                  <option value={1}>{isAr ? 'جهاز واحد فقط' : '1 Device Only'}</option>
                  <option value={2}>{isAr ? 'جهازين' : '2 Devices'}</option>
                  <option value={3}>{isAr ? '3 أجهزة' : '3 Devices'}</option>
                  <option value={5}>{isAr ? '5 أجهزة' : '5 Devices'}</option>
                  <option value={10}>{isAr ? '10 أجهزة' : '10 Devices'}</option>
                  <option value={0}>{isAr ? 'أجهزة مفتوحة (غير محدود)' : 'Unlimited Devices'}</option>
                </select>
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 border border-black/10 dark:border-white/10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 font-semibold text-sm cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-sm cursor-pointer active:scale-95 transition-all shadow-md shadow-emerald-500/10"
                >
                  {loading ? (isAr ? 'جاري التوليد...' : 'Generating...') : (isAr ? 'تنشيط وحفظ الترخيص' : 'Activate & Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT / EXTEND SUBSCRIBER */}
      {editingLicenseKey && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1f2028] p-6 rounded-2xl shadow-xl border border-black/10 dark:border-white/10 w-full max-w-md animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-black/5 dark:border-white/5 pb-3 mb-4">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Edit2 className="text-[var(--color-primary)]" size={20} />
                {isAr ? 'تعديل بيانات المشترك' : 'Edit Subscriber'}
              </h3>
              <button 
                onClick={() => setEditingLicenseKey(null)}
                className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateLicense} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'كود الترخيص (لا يمكن تعديله)' : 'License Key (Read-only)'}</label>
                <input 
                  type="text"
                  disabled
                  value={editingLicenseKey}
                  className="w-full px-4 py-2 bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-xl font-mono text-xs text-gray-500 outline-none select-all"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'اسم التاجر / المحل' : 'Merchant Name'}</label>
                <input 
                  type="text"
                  required
                  value={editMerchantName}
                  onChange={(e) => setEditMerchantName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none transition-all text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'حالة الاشتراك' : 'Subscription Status'}</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-sm cursor-pointer"
                >
                  <option value="active">🟢 {isAr ? 'نشط' : 'Active'}</option>
                  <option value="pending_review">🔵 {isAr ? 'قيد المراجعة' : 'Pending Review'}</option>
                  <option value="expired">⚫ {isAr ? 'منتهي' : 'Expired'}</option>
                  <option value="suspended">🟡 {isAr ? 'موقوف مؤقتاً' : 'Suspended'}</option>
                  <option value="disabled">🔴 {isAr ? 'ملغى' : 'Disabled'}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'نوع الخطة' : 'Plan Type'}</label>
                <select
                  value={editPlanType}
                  onChange={(e) => setEditPlanType(e.target.value as 'annual' | 'trial' | 'custom')}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-sm cursor-pointer"
                >
                  <option value="annual">{isAr ? 'سنوي (365 يوماً)' : 'Annual (365 days)'}</option>
                  <option value="trial">{isAr ? 'تجريبي' : 'Trial'}</option>
                  <option value="custom">{isAr ? 'مخصّص' : 'Custom'}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'الحد الأقصى للأجهزة' : 'Max Devices Limit'}</label>
                <select
                  value={editMaxDevices}
                  onChange={(e) => setEditMaxDevices(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-sm cursor-pointer"
                >
                  <option value={1}>{isAr ? 'جهاز واحد فقط' : '1 Device'}</option>
                  <option value={2}>{isAr ? 'جهازين' : '2 Devices'}</option>
                  <option value={3}>{isAr ? '3 أجهزة' : '3 Devices'}</option>
                  <option value={5}>{isAr ? '5 أجهزة' : '5 Devices'}</option>
                  <option value={10}>{isAr ? '10 أجهزة' : '10 Devices'}</option>
                  <option value={0}>{isAr ? 'أجهزة مفتوحة (غير محدود)' : 'Unlimited'}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">{isAr ? 'تاريخ انتهاء الاشتراك' : 'Subscription Expiry'}</label>
                <div className="flex gap-2">
                  <input 
                    type="date"
                    required
                    value={editExpiryDate}
                    onChange={(e) => setEditExpiryDate(e.target.value)}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-transparent focus:border-[var(--color-primary)] outline-none text-sm cursor-pointer"
                  />
                </div>
                
                {/* Quick Expiry Extenders */}
                <div className="mt-2.5 space-y-1.5">
                  <span className="text-[11px] opacity-60 block">{isAr ? '⚡ تمديد اشتراك سريع:' : '⚡ Quick subscription extension:'}</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExtendExpiry(1)}
                      className="py-1 px-2 bg-purple-500/10 text-[var(--color-primary)] text-xs font-semibold rounded-lg hover:bg-purple-500/20 transition-colors cursor-pointer"
                    >
                      + شهر
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendExpiry(3)}
                      className="py-1 px-2 bg-purple-500/10 text-[var(--color-primary)] text-xs font-semibold rounded-lg hover:bg-purple-500/20 transition-colors cursor-pointer"
                    >
                      + 3 أشهر
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendExpiry(6)}
                      className="py-1 px-2 bg-purple-500/10 text-[var(--color-primary)] text-xs font-semibold rounded-lg hover:bg-purple-500/20 transition-colors cursor-pointer"
                    >
                      + 6 أشهر
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendExpiry(12)}
                      className="py-1 px-2 bg-purple-500/10 text-[var(--color-primary)] text-xs font-semibold rounded-lg hover:bg-purple-500/20 transition-colors cursor-pointer"
                    >
                      + سنة
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingLicenseKey(null)}
                  className="flex-1 py-2.5 border border-black/10 dark:border-white/10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 font-semibold text-sm cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 bg-[var(--color-primary)] hover:brightness-110 text-white rounded-xl font-bold text-sm cursor-pointer active:scale-95 transition-all shadow-md shadow-purple-500/10"
                >
                  {loading ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ التغييرات' : 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: LICENSE GENERATION SUCCESS */}
      {showSuccessModal && newlyCreatedLicense && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1f2028] p-7 rounded-2xl shadow-xl border border-black/10 dark:border-white/10 w-full max-w-md animate-in fade-in zoom-in-95 duration-200 text-center space-y-5">
            <div className="mx-auto w-14 h-14 bg-green-500/10 text-green-500 flex items-center justify-center rounded-full">
              <CheckCircle size={32} />
            </div>
            
            <div>
              <h3 className="text-xl font-bold text-green-600 dark:text-green-400">
                {isAr ? 'تم إنشاء وتنشيط الترخيص بنجاح!' : 'License Activated Successfully!'}
              </h3>
              <p className="text-xs opacity-60 mt-1">
                {isAr ? 'الترخيص نشط الآن سحابياً وجاهز للربط على أجهزة التاجر.' : 'The license is now active in the cloud and ready to link.'}
              </p>
            </div>

            {/* License Key Card */}
            <div className="p-4 bg-purple-500/5 dark:bg-purple-500/10 border border-purple-500/20 rounded-xl space-y-2">
              <span className="text-[10px] uppercase font-bold tracking-wider opacity-60">{isAr ? 'مفتاح الترخيص' : 'LICENSE KEY'}</span>
              <div className="flex items-center justify-center gap-3">
                <span className="font-mono text-lg font-bold select-all text-[var(--color-primary)]">
                  {newlyCreatedLicense.key}
                </span>
                <button
                  onClick={() => copyToClipboard(newlyCreatedLicense.key)}
                  className="p-1.5 hover:bg-purple-500/10 rounded-lg transition-colors cursor-pointer text-[var(--color-primary)]"
                  title={isAr ? 'نسخ الترخيص' : 'Copy Key'}
                >
                  <Copy size={16} />
                </button>
              </div>
            </div>

            {/* Info details */}
            <div className="text-right text-xs space-y-2 border-b border-black/5 dark:border-white/5 pb-4 dir-auto">
              <div className="flex justify-between">
                <span className="opacity-60">{isAr ? 'اسم التاجر / المحل:' : 'Merchant:'}</span>
                <span className="font-bold">{newlyCreatedLicense.merchantName}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">{isAr ? 'تاريخ الانتهاء:' : 'Expiry Date:'}</span>
                <span className="font-bold">{new Date(newlyCreatedLicense.expiryDate).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">{isAr ? 'الحد الأقصى للأجهزة:' : 'Max Devices:'}</span>
                <span className="font-bold">{newlyCreatedLicense.maxDevices === 0 ? (isAr ? 'مفتوح (غير محدود)' : 'Unlimited') : `${newlyCreatedLicense.maxDevices} أجهزة`}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="space-y-2.5">
              <button
                onClick={() => shareViaWhatsApp(newlyCreatedLicense)}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-sm cursor-pointer flex items-center justify-center gap-2 active:scale-95 transition-all shadow-md shadow-emerald-500/15"
              >
                <Share2 size={16} />
                {isAr ? 'مشاركة الكود عبر الواتساب' : 'Share via WhatsApp'}
              </button>

              <button
                onClick={() => setShowSuccessModal(false)}
                className="w-full py-2.5 border border-black/10 dark:border-white/10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 font-semibold text-sm cursor-pointer text-gray-500 dark:text-gray-400"
              >
                {isAr ? 'إغلاق نافذة النجاح' : 'Close'}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
