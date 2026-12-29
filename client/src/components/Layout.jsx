import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  BookOpen,
  Gamepad2,
  Zap,
  MessageSquare,
  Calendar,
  Mic,
  Bell,
  BellOff,
  Settings,
  Download,
  Upload,
  RotateCcw,
  LogOut,
  X,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  BellRing,
  KeyRound,
  Users,
  Smartphone,
  Share,
  FileText,
  Menu,
  ChevronRight,
  UserPlus,
  ClipboardList,
  Layers,
  History,
  Eye,
  Lock,
  ShieldCheck,
  Radio,
  Send,
  Trash2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth, formatRelativeTime, urlBase64ToUint8Array, MEMORIZATION_METHODS } from '../utils/api';

const NAV_GROUPS = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'progress', label: 'Progress', icon: TrendingUp },
      { id: 'history', label: 'History', icon: History, roles: ['parent', 'coach'] }
    ]
  },
  {
    title: 'Study & Quizzing',
    items: [
      { id: 'study', label: 'Study Hub', icon: BookOpen, roles: ['quizzer', 'parent'] },
      { id: 'quoting', label: 'Quote & Level', icon: Mic },
      { id: 'games', label: 'Review Games', icon: Gamepad2, roles: ['quizzer', 'parent'] },
      { id: 'questionsets', label: 'Question Sets', icon: ClipboardList },
      { id: 'mockquiz', label: 'Mock Quiz', icon: Zap }
    ]
  },
  {
    title: 'Team & Resources',
    items: [
      { id: 'channels', label: 'Channels', icon: MessageSquare },
      { id: 'upcilive', label: 'UPCI Live', icon: Radio },
      { id: 'schedule', label: 'Schedule', icon: Calendar },
      { id: 'rules', label: 'Rule Manual', icon: FileText }
    ]
  }
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const MOBILE_PRIMARY_TABS = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'channels', label: 'Chat', icon: MessageSquare }
];

const COACH_MOBILE_PRIMARY_TABS = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'progress', label: 'Progress', icon: TrendingUp },
  { id: 'quoting', label: 'Quote', icon: Mic },
  { id: 'channels', label: 'Chat', icon: MessageSquare }
];

const ROLE_BADGE = {
  coach: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  parent: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  quizzer: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
};

export default function Layout({ children }) {
  const {
    users,
    currentUser,
    realUser,
    isRealCoach,
    coachViewAs,
    setCoachViewAs,
    isCoachPreview,
    previewQuizzer,
    isRealParent,
    isParentChildMode,
    activeChildAccount,
    enterParentChildMode,
    exitParentChildMode,
    selectedQuizzerId,
    logout,
    refreshMe,
    refreshUsers,
    activeTab,
    setActiveTab,
    socketConnected,
    notifications,
    unreadNotifCount,
    markNotificationsRead,
    openQuotingSession,
    toasts,
    addToast,
    dismissToast,
    channels,
    toggleChannelNotification,
    totalUnreadChat,
    activeDivisions,
    setSelectedQuizzerId
  } = useApp();

  const [showNotifs, setShowNotifs] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(currentUser?.notification_webhook_url || '');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushDevices, setPushDevices] = useState([]);
  const [thisDeviceEndpoint, setThisDeviceEndpoint] = useState(null);
  const [testingPush, setTestingPush] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingDefaultMethodId, setSavingDefaultMethodId] = useState(null);

  // Update Username / Password State (Coaches)
  const [pwForm, setPwForm] = useState({ newUsername: '', currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [linkedIdsDraft, setLinkedIdsDraft] = useState([]);
  const [savingLinks, setSavingLinks] = useState(false);
  const [quickChildForm, setQuickChildForm] = useState({
    name: '',
    division: activeDivisions.includes('Beginner') ? 'Beginner' : (activeDivisions[0] || 'Beginner')
  });
  const [addingQuickChild, setAddingQuickChild] = useState(false);

  // Parent Child-Mode Switcher & PIN Lock State
  const [selectedSwitchChildId, setSelectedSwitchChildId] = useState('');
  const [headerChildMenuOpen, setHeaderChildMenuOpen] = useState(false);
  const [pendingChildSwitch, setPendingChildSwitch] = useState(null);
  const [pinSetupValue, setPinSetupValue] = useState('');
  const [pinSetupError, setPinSetupError] = useState('');
  const [pinSetupBusy, setPinSetupBusy] = useState(false);

  const [showParentUnlockModal, setShowParentUnlockModal] = useState(false);
  const [unlockMode, setUnlockMode] = useState('pin');
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);

  const [settingsPinForm, setSettingsPinForm] = useState({ pin: '', currentCredential: '' });
  const [settingsPinBusy, setSettingsPinBusy] = useState(false);

  // Apple iOS / Android Installable PWA State
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsStandalone(Boolean(standalone));
    setIsIOS(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      try {
        await installPrompt.userChoice;
      } catch {}
      setInstallPrompt(null);
    } else {
      setShowIosGuide(true);
    }
  };

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.includes(currentUser.role)
  );
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || item.roles.includes(currentUser.role))
  })).filter((g) => g.items.length > 0);

  const mobilePrimaryTabs = currentUser.role === 'coach' ? COACH_MOBILE_PRIMARY_TABS : MOBILE_PRIMARY_TABS;
  const activeNavMeta = visibleNav.find((n) => n.id === activeTab) || visibleNav[0];
  const activeNavGroup = visibleGroups.find((g) => g.items.some((i) => i.id === activeTab));
  const isOverflowTabActive = !mobilePrimaryTabs.some((t) => t.id === activeTab);
  const teamQuizzers = users.filter((u) => u.role === 'quizzer');
  const realLinkedChildren = isRealParent ? realUser?.linked_quizzers || [] : [];

  const openParentUnlock = () => {
    setUnlockMode(realUser?.has_parent_pin ? 'pin' : 'password');
    setUnlockInput('');
    setUnlockError('');
    setShowParentUnlockModal(true);
    setMobileMenuOpen(false);
  };

  const requestChildSwitch = (childObj) => {
    if (!childObj) return;
    setHeaderChildMenuOpen(false);
    setMobileMenuOpen(false);
    if (realUser?.has_parent_pin) {
      enterParentChildMode(childObj.id);
      addToast({
        type: 'info',
        title: `Switched to ${childObj.name}`,
        body: 'Enter your Parent PIN or password anytime to return to Parent View.'
      });
    } else {
      setPinSetupValue('');
      setPinSetupError('');
      setPendingChildSwitch(childObj);
    }
  };

  const handleSavePinAndSwitch = async (e) => {
    e.preventDefault();
    if (!pendingChildSwitch) return;
    const clean = pinSetupValue.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      setPinSetupError('Enter a 4 to 6 digit PIN (numbers only).');
      return;
    }
    setPinSetupBusy(true);
    setPinSetupError('');
    try {
      await apiFetch('/api/auth/parent-pin', {
        method: 'PUT',
        body: JSON.stringify({ pin: clean })
      });
      await refreshMe();
      const target = pendingChildSwitch;
      setPendingChildSwitch(null);
      setPinSetupValue('');
      enterParentChildMode(target.id);
      addToast({
        type: 'success',
        title: 'Parent PIN Saved • Child Mode Active',
        body: `Switched to ${target.name}. Use your PIN or password to return.`
      });
    } catch (err) {
      setPinSetupError(err.message);
    } finally {
      setPinSetupBusy(false);
    }
  };

  const handleSkipPinAndSwitch = () => {
    if (!pendingChildSwitch) return;
    const target = pendingChildSwitch;
    setPendingChildSwitch(null);
    setPinSetupValue('');
    setPinSetupError('');
    enterParentChildMode(target.id);
    addToast({
      type: 'info',
      title: `Switched to ${target.name}`,
      body: 'Use your Parent account password to return to Parent View.'
    });
  };

  const handleUnlockParent = async (e) => {
    e.preventDefault();
    if (!unlockInput.trim()) {
      setUnlockError(unlockMode === 'pin' ? 'Enter your Parent PIN.' : 'Enter your parent password.');
      return;
    }
    setUnlockBusy(true);
    setUnlockError('');
    try {
      await exitParentChildMode(unlockInput);
      setShowParentUnlockModal(false);
      setUnlockInput('');
      addToast({
        type: 'success',
        title: 'Back in Parent View',
        body: 'Welcome back! Child Mode is now unlocked.'
      });
    } catch (err) {
      setUnlockError(err.message || 'Incorrect PIN or password.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleSaveSettingsPin = async (e) => {
    e.preventDefault();
    const clean = settingsPinForm.pin.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      addToast({ type: 'error', title: 'Invalid PIN', body: 'Parent PIN must be 4 to 6 digits.' });
      return;
    }
    setSettingsPinBusy(true);
    try {
      await apiFetch('/api/auth/parent-pin', {
        method: 'PUT',
        body: JSON.stringify({
          pin: clean,
          currentPin: settingsPinForm.currentCredential,
          currentPassword: settingsPinForm.currentCredential
        })
      });
      await refreshMe();
      setSettingsPinForm({ pin: '', currentCredential: '' });
      addToast({ type: 'success', title: 'Parent PIN Saved', body: 'Your 4–6 digit Child Mode unlock PIN is active.' });
    } catch (err) {
      addToast({ type: 'error', title: 'PIN Update Failed', body: err.message });
    } finally {
      setSettingsPinBusy(false);
    }
  };

  const handleClearSettingsPin = async () => {
    if (!settingsPinForm.currentCredential.trim()) {
      addToast({ type: 'error', title: 'Verification Needed', body: 'Enter your current PIN or password first to clear the PIN.' });
      return;
    }
    setSettingsPinBusy(true);
    try {
      await apiFetch('/api/auth/parent-pin', {
        method: 'PUT',
        body: JSON.stringify({
          clear: true,
          currentPin: settingsPinForm.currentCredential,
          currentPassword: settingsPinForm.currentCredential
        })
      });
      await refreshMe();
      setSettingsPinForm({ pin: '', currentCredential: '' });
      addToast({ type: 'info', title: 'Parent PIN Removed', body: 'Child Mode will now require your parent account password.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Clear Failed', body: err.message });
    } finally {
      setSettingsPinBusy(false);
    }
  };

  const COACH_VIEW_OPTIONS = [
    { key: null, label: 'Coach', activeCls: 'bg-indigo-600 text-white shadow-sm' },
    { key: 'parent', label: 'Parent', activeCls: 'bg-amber-500 text-slate-950 shadow-sm' },
    { key: 'quizzer', label: 'Quizzer', activeCls: 'bg-emerald-500 text-slate-950 shadow-sm' }
  ];

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    setShowNotifs(false);
  };

  const detectDeviceLabel = () => {
    const ua = navigator.userAgent || '';
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (/iPhone/i.test(ua)) return standalone ? 'iPhone (Home Screen)' : 'iPhone (Safari)';
    if (/iPad/i.test(ua)) return standalone ? 'iPad (Home Screen)' : 'iPad (Safari)';
    if (/Android/i.test(ua)) return standalone ? 'Android (App)' : 'Android Phone';
    if (/Windows/i.test(ua)) return 'Windows Desktop';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'Mac Desktop';
    if (/Linux/i.test(ua)) return 'Linux Device';
    return 'Browser Device';
  };

  const loadPushDevices = async () => {
    try {
      const res = await apiFetch('/api/push/devices');
      setPushDevices(Array.isArray(res?.devices) ? res.devices : []);
    } catch {
      setPushDevices([]);
    }
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager?.getSubscription();
        setThisDeviceEndpoint(sub?.endpoint || null);
      }
    } catch {
      setThisDeviceEndpoint(null);
    }
  };

  const openSettingsModal = () => {
    if (isParentChildMode) {
      openParentUnlock();
      return;
    }
    setWebhookUrl(currentUser?.notification_webhook_url || '');
    setPwForm({ newUsername: currentUser?.username || '', currentPassword: '', newPassword: '', confirmPassword: '' });
    setLinkedIdsDraft(currentUser?.linked_quizzer_ids || []);
    setSettingsPinForm({ pin: '', currentCredential: '' });
    setShowSettings(true);
    loadPushDevices();
  };

  const handleSaveLinkedKids = async () => {
    setSavingLinks(true);
    try {
      await apiFetch(`/api/users/${currentUser.id}/linked-quizzers`, {
        method: 'PUT',
        body: JSON.stringify({ quizzer_ids: linkedIdsDraft })
      });
      await refreshMe();
      addToast({ type: 'success', title: 'Linked Children Updated', body: 'Your parent view now tracks the selected quizzers.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setSavingLinks(false);
    }
  };

  const handleQuickAddChild = async (e) => {
    e.preventDefault();
    if (!quickChildForm.name.trim()) return;
    setAddingQuickChild(true);
    try {
      const res = await apiFetch('/api/parent/children', {
        method: 'POST',
        body: JSON.stringify({
          name: quickChildForm.name.trim(),
          division: quickChildForm.division
        })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      if (res.child?.id) {
        setLinkedIdsDraft((prev) => (prev.includes(res.child.id) ? prev : [...prev, res.child.id]));
        setSelectedQuizzerId(res.child.id);
      }
      setQuickChildForm({
        name: '',
        division: activeDivisions.includes('Beginner') ? 'Beginner' : (activeDivisions[0] || 'Beginner')
      });
      addToast({
        type: 'success',
        title: `${res.child?.name || 'Child'} Added!`,
        body: 'Coaches can now see their progress, and you can quiz or play games for them from your phone.'
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Add Failed', body: err.message });
    } finally {
      setAddingQuickChild(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.newPassword && pwForm.newPassword !== pwForm.confirmPassword) {
      addToast({ type: 'error', title: 'Mismatch', body: 'New password and confirmation do not match.' });
      return;
    }
    setPwBusy(true);
    try {
      const res = await apiFetch('/api/auth/change-credentials', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newUsername: pwForm.newUsername.trim(),
          newPassword: pwForm.newPassword
        })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      setPwForm({ newUsername: res.user?.username || pwForm.newUsername.trim(), currentPassword: '', newPassword: '', confirmPassword: '' });
      addToast({ type: 'success', title: 'Login Updated', body: res.message || 'Your username/password has been updated.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setPwBusy(false);
    }
  };

  const handleSaveDefaultMethod = async (targetUserId, methodId, targetName = '') => {
    setSavingDefaultMethodId(targetUserId);
    try {
      await apiFetch(`/api/users/${targetUserId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ default_mem_method: methodId })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      const meta = MEMORIZATION_METHODS.find((m) => m.id === methodId);
      addToast({
        type: 'success',
        title: 'Default Method Saved',
        body: `${targetName ? `${targetName} will` : 'Study Hub will'} now open to ${meta?.shortLabel || methodId} by default.`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingDefaultMethodId(null);
    }
  };

  const handleSaveParentSettings = async () => {
    setSavingSettings(true);
    try {
      await apiFetch(`/api/users/${currentUser.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ notification_webhook_url: webhookUrl.trim() || null })
      });
      await refreshUsers();
      addToast({ type: 'success', title: 'Settings Saved', body: 'Notification preferences updated.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingSettings(false);
    }
  };

  const isThisDeviceSubscribed = Boolean(
    thisDeviceEndpoint && pushDevices.some((d) => d.endpoint === thisDeviceEndpoint)
  );

  const handleToggleWebPush = async () => {
    setPushBusy(true);
    try {
      if (isThisDeviceSubscribed) {
        try {
          if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            const existingSub = await reg.pushManager?.getSubscription();
            if (existingSub) await existingSub.unsubscribe();
          }
        } catch {}
        const res = await apiFetch('/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify({ userId: currentUser.id, endpoint: thisDeviceEndpoint, subscription: null })
        });
        setPushDevices(Array.isArray(res?.devices) ? res.devices : []);
        setThisDeviceEndpoint(null);
        await refreshUsers();
        addToast({
          type: 'info',
          title: 'Notifications Turned Off on This Device',
          body: 'Any other subscribed devices will keep receiving alerts.'
        });
        return;
      }

      if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        throw new Error('Browser Push notifications are not supported in this browser.');
      }
      if (isIOS && !isStandalone) {
        throw new Error('On iPhone/iPad, tap Share → Add to Home Screen first, then open Sword Drills from your Home Screen icon.');
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        throw new Error('Notification permission was not granted.');
      }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await apiFetch('/api/push/vapid-key');
      if (!publicKey) throw new Error('VAPID public key is not configured on the server.');

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
      }

      const deviceLabel = detectDeviceLabel();
      const res = await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ userId: currentUser.id, subscription: sub, deviceLabel })
      });
      setThisDeviceEndpoint(sub.endpoint);
      setPushDevices(Array.isArray(res?.devices) ? res.devices : []);
      await refreshUsers();
      addToast({
        type: 'success',
        title: 'App & Channel Notifications Enabled!',
        body: `${deviceLabel} is now subscribed for channels, mentions, and quoting alerts.`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Web Push Error', body: err.message });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await apiFetch('/api/push/test', {
        method: 'POST',
        body: JSON.stringify({})
      });
      addToast({
        type: 'success',
        title: 'Test Notification Sent!',
        body: `Sent to ${res.sent} device(s)${res.removedExpired ? ` (${res.removedExpired} expired removed)` : ''}. Check your lock screen!`
      });
      if (res.removedExpired > 0) await loadPushDevices();
    } catch (err) {
      addToast({ type: 'error', title: 'Test Notification Failed', body: err.message });
      await loadPushDevices();
    } finally {
      setTestingPush(false);
    }
  };

  const handleRemovePushDevice = async (device) => {
    try {
      const res = await apiFetch(`/api/push/devices/${device.id}`, { method: 'DELETE' });
      setPushDevices(Array.isArray(res?.devices) ? res.devices : []);
      if (device.endpoint === thisDeviceEndpoint) {
        setThisDeviceEndpoint(null);
      }
      await refreshUsers();
      addToast({ type: 'info', title: 'Device Removed', body: device.device_label || 'Browser Device' });
    } catch (err) {
      addToast({ type: 'error', title: 'Remove Failed', body: err.message });
    }
  };

  const handleExportBackup = () => {
    downloadWithAuth('/api/export-backup');
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await apiFetch('/api/import-backup', {
        method: 'POST',
        body: JSON.stringify(json)
      });
      addToast({ type: 'success', title: 'Backup Restored', body: 'Database successfully restored from JSON.' });
      setShowSettings(false);
    } catch (err) {
      addToast({ type: 'error', title: 'Restore Failed', body: err.message });
    } finally {
      e.target.value = '';
    }
  };

  const handleResetSeed = async () => {
    if (!window.confirm('Reset database to default Brookshire UPCI seed data? A backup snapshot will be saved first.')) {
      return;
    }
    try {
      await apiFetch('/api/reset', { method: 'POST' });
      addToast({ type: 'success', title: 'Database Reset', body: 'Restored default UPCI seed data.' });
      setShowSettings(false);
    } catch (err) {
      addToast({ type: 'error', title: 'Reset Failed', body: err.message });
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar — Strictly Isolated by Authenticated Account */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0f172a] border-r border-slate-800/90 z-30">
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <img
            src="/icon-512.png?v=2"
            alt="Sword Drills"
            className="w-9 h-9 rounded-xl object-cover shadow-lg shadow-indigo-500/20 border border-slate-700/60 shrink-0"
          />
          <div>
            <div className="font-extrabold text-white tracking-tight leading-none">Sword Drills</div>
            <div className="text-[11px] text-indigo-300/90 font-semibold mt-1 truncate max-w-[165px]">
              {currentUser.team?.name || 'UPCI Bible Quizzing'}
            </div>
          </div>
        </div>

        {/* Coach View Switcher (Coach / Parent / Quizzer Preview) */}
        {isRealCoach && (
          <div className="px-3 pt-3 pb-1 border-b border-slate-800/80">
            <div className="flex items-center gap-1.5 px-1 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              <Eye className="w-3 h-3 text-indigo-400" /> View Mode
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0b0f19] border border-slate-800">
              {COACH_VIEW_OPTIONS.map((opt) => {
                const isActive = coachViewAs === opt.key;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setCoachViewAs(opt.key)}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold transition ${
                      isActive ? opt.activeCls : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Parent-to-Child Account Switcher */}
        {isRealParent && !isParentChildMode && realLinkedChildren.length > 0 && (
          <div className="px-3 pt-3 pb-2 border-b border-slate-800/80 space-y-1.5">
            <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3 h-3" /> Child View
              </span>
              {realUser?.has_parent_pin && (
                <span className="text-[9px] text-slate-400 normal-case tracking-normal">PIN Locked</span>
              )}
            </div>
            {realLinkedChildren.length === 1 ? (
              <button
                type="button"
                onClick={() => requestChildSwitch(realLinkedChildren[0])}
                className="w-full px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-extrabold text-emerald-200 transition flex items-center justify-between gap-2"
              >
                <span className="truncate">Switch to {realLinkedChildren[0].name}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedSwitchChildId || realLinkedChildren[0]?.id || ''}
                  onChange={(e) => setSelectedSwitchChildId(e.target.value)}
                  className="flex-1 min-w-0 bg-[#0b0f19] border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-bold text-white"
                >
                  {realLinkedChildren.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.name} ({child.division})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = Number(selectedSwitchChildId || realLinkedChildren[0]?.id);
                    requestChildSwitch(realLinkedChildren.find((c) => c.id === targetId));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white shrink-0"
                >
                  Go
                </button>
              </div>
            )}
          </div>
        )}

        {/* Grouped Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {visibleGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition ${
                      active
                        ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/35 shadow-sm'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </span>
                    {item.id === 'channels' && totalUnreadChat > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">
                        {totalUnreadChat}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Authenticated User Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-[#0b1120] space-y-2.5">
          <div className="flex items-center gap-3">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-extrabold text-white shrink-0"
              style={{ backgroundColor: currentUser.avatar_color || '#6366f1' }}
            >
              {currentUser.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-white truncate">{currentUser.name}</div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[11px] font-mono text-slate-400 truncate">@{currentUser.username}</span>
                <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase border ${ROLE_BADGE[currentUser.role]}`}>
                  {currentUser.role}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800/80">
            <button
              onClick={openSettingsModal}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              {isParentChildMode ? <Lock className="w-3.5 h-3.5 text-emerald-400" /> : <Settings className="w-3.5 h-3.5" />}
              {isParentChildMode ? 'Parent' : 'Settings'}
            </button>
            <button
              onClick={isParentChildMode ? openParentUnlock : logout}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/30 text-xs font-semibold text-slate-300 hover:text-rose-300 transition"
            >
              {isParentChildMode ? (
                <>
                  <Lock className="w-3.5 h-3.5" /> Unlock
                </>
              ) : (
                <>
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Clean Sticky Top Header */}
        <header className="sticky top-0 z-20 bg-[#0b0f19]/95 backdrop-blur-md border-b border-slate-800/80 px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon-512.png?v=2"
              alt="Sword Drills"
              className="md:hidden w-7 h-7 rounded-lg object-cover border border-slate-700/60 shrink-0"
            />
            {activeNavMeta?.icon && (() => {
              const ActiveIcon = activeNavMeta.icon;
              return <ActiveIcon className="w-4 h-4 text-indigo-400 shrink-0 hidden md:block" />;
            })()}
            <div className="flex items-center gap-2 min-w-0">
              {activeNavGroup && (
                <span className="hidden lg:inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  {activeNavGroup.title}
                  <ChevronRight className="w-3 h-3" />
                </span>
              )}
              <h1 className="text-sm sm:text-base font-bold text-white truncate">
                {activeNavMeta?.label || 'Sword Drills'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isRealParent && !isParentChildMode && realLinkedChildren.length > 0 && (
              <div className="md:hidden relative">
                <button
                  type="button"
                  onClick={() => {
                    if (realLinkedChildren.length === 1) requestChildSwitch(realLinkedChildren[0]);
                    else setHeaderChildMenuOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 text-[11px] font-extrabold"
                >
                  <Lock className="w-3 h-3" />
                  Child
                </button>
                {headerChildMenuOpen && realLinkedChildren.length > 1 && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setHeaderChildMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-48 rounded-xl bg-[#111827] border border-slate-700 shadow-2xl overflow-hidden z-50 divide-y divide-slate-800">
                      {realLinkedChildren.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => requestChildSwitch(child)}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-white hover:bg-emerald-600/20 transition"
                        >
                          {child.name}
                          <span className="block text-[10px] font-normal text-slate-400">{child.division} Division</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {isRealCoach && (
              <div className="md:hidden relative">
                <select
                  value={coachViewAs || 'coach'}
                  onChange={(e) => setCoachViewAs(e.target.value === 'coach' ? null : e.target.value)}
                  aria-label="Switch Coach View Mode"
                  className={`appearance-none pl-2.5 pr-6 py-1 rounded-full text-[11px] font-extrabold border outline-none ${
                    coachViewAs === 'parent'
                      ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
                      : coachViewAs === 'quizzer'
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45'
                      : 'bg-indigo-500/20 text-indigo-200 border-indigo-500/45'
                  }`}
                >
                  <option value="coach" className="bg-slate-900 text-white">Coach</option>
                  <option value="parent" className="bg-slate-900 text-white">Parent</option>
                  <option value="quizzer" className="bg-slate-900 text-white">Quizzer</option>
                </select>
                <Eye className="w-3 h-3 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-80" />
              </div>
            )}

            <span
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                socketConnected
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              }`}
              title={socketConnected ? 'Synced & Live' : 'Reconnecting'}
            >
              {socketConnected ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="hidden sm:inline">Live</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3 h-3" />
                  <span className="hidden sm:inline">Offline</span>
                </>
              )}
            </span>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifs((v) => !v)}
                className="relative p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white transition"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center animate-bounce">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowNotifs(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Notifications
                      </span>
                      {unreadNotifCount > 0 && (
                        <button
                          onClick={() => markNotificationsRead()}
                          className="text-xs text-indigo-400 hover:text-indigo-300"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => {
                              markNotificationsRead(n.id);
                              setShowNotifs(false);
                              if (n.session_id && ['parent', 'coach'].includes(currentUser.role)) {
                                openQuotingSession(n.session_id);
                              }
                            }}
                            className={`w-full text-left p-3.5 hover:bg-slate-800/70 transition flex items-start gap-3 ${
                              !n.is_read ? 'bg-indigo-500/10' : ''
                            }`}
                          >
                            <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${!n.is_read ? 'bg-amber-400' : 'bg-slate-600'}`} />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-bold text-white">{n.title}</div>
                              <div className="text-xs text-slate-300 mt-0.5 leading-snug">{n.body}</div>
                              <div className="text-[10px] text-slate-500 mt-1">
                                {formatRelativeTime(n.created_at)}
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={openSettingsModal}
              className="sm:hidden w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold text-white border border-slate-700/80 shrink-0"
              style={{ backgroundColor: currentUser.avatar_color || '#6366f1' }}
              aria-label="Open Account Settings"
            >
              {currentUser.name.slice(0, 1).toUpperCase()}
            </button>

            <button
              type="button"
              onClick={openSettingsModal}
              className={`hidden sm:inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full text-xs font-semibold border transition hover:brightness-110 ${ROLE_BADGE[currentUser.role]}`}
              title="Open Account Settings"
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-white"
                style={{ backgroundColor: currentUser.avatar_color || '#6366f1' }}
              >
                {currentUser.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-[120px] truncate">{currentUser.name}</span>
              <span className="opacity-70 uppercase text-[10px]">{currentUser.role}</span>
            </button>
          </div>
        </header>

        {/* Parent Child-Mode Lock Banner */}
        {isParentChildMode && activeChildAccount && (
          <div className="px-3 sm:px-6 py-2.5 border-b bg-emerald-500/15 border-emerald-500/35 text-emerald-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-extrabold">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                Child Mode • {activeChildAccount.name} ({activeChildAccount.division})
              </span>
              <span className="hidden sm:inline text-[11px] opacity-80">
                Parent controls are locked until unlocked.
              </span>
            </div>
            <button
              type="button"
              onClick={openParentUnlock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-emerald-400/50 text-[11px] font-extrabold text-emerald-200 transition shrink-0"
            >
              <Lock className="w-3.5 h-3.5" /> Back to Parent
            </button>
          </div>
        )}

        {/* Coach Preview Mode Banner */}
        {isCoachPreview && (
          <div
            className={`px-3 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              coachViewAs === 'parent'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-100'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-100'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-extrabold">
                <Eye className="w-4 h-4 shrink-0" />
                Previewing {coachViewAs === 'parent' ? 'Parent' : 'Quizzer'} View
              </span>
              <span className="hidden sm:inline text-[11px] opacity-80">
                Helping navigate — your coach account stays signed in.
              </span>
              {teamQuizzers.length > 0 && (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                  <span className="opacity-80">Sample:</span>
                  <select
                    value={previewQuizzer?.id || selectedQuizzerId || ''}
                    onChange={(e) => setSelectedQuizzerId(Number(e.target.value))}
                    className="bg-slate-950/80 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-white"
                  >
                    {teamQuizzers.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name} ({q.division})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setCoachViewAs(coachViewAs === 'parent' ? 'quizzer' : 'parent')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 transition"
              >
                {coachViewAs === 'parent' ? 'Quizzer View' : 'Parent View'}
              </button>
              <button
                type="button"
                onClick={() => setCoachViewAs(null)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-extrabold text-white transition"
              >
                Return to Coach View
              </button>
            </div>
          </div>
        )}

        {/* Mobile Install App Banner (iPhone / iPad / Android) */}
        {!isStandalone && !dismissedBanner && (installPrompt || isIOS) && (
          <div className="md:hidden mx-4 mt-3 rounded-xl bg-indigo-600/20 border border-indigo-500/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-indigo-300 shrink-0" />
              <span className="text-xs font-semibold text-indigo-100 truncate">
                Install Sword Drills on {isIOS ? 'iPhone / iPad' : 'Android'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleInstallApp}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold"
              >
                {installPrompt ? 'Install' : 'How To'}
              </button>
              <button
                type="button"
                onClick={() => setDismissedBanner(true)}
                className="text-slate-400 hover:text-white p-0.5"
                aria-label="Dismiss install banner"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Page Body */}
        <main className="flex-1 px-3 py-3.5 sm:p-5 lg:p-6 max-w-7xl w-full mx-auto overflow-x-hidden">{children}</main>

        {/* Clean Desktop Footer */}
        <footer className="hidden md:flex items-center justify-between px-6 py-3.5 border-t border-slate-800/70 text-[11px] text-slate-500 max-w-7xl w-full mx-auto">
          <div>
            Sword Drills • <span className="text-slate-400 font-semibold">{currentUser.team?.name || 'UPCI Bible Quizzing'}</span>
          </div>
          <div className="flex items-center gap-4">
            {['dashboard', 'history', 'study', 'questionsets', 'channels', 'upcilive', 'schedule', 'rules']
              .filter((id) => visibleNav.some((n) => n.id === id))
              .map((id) => {
                const item = visibleNav.find((n) => n.id === id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectTab(id)}
                    className={`hover:text-slate-200 transition ${
                      activeTab === id ? 'text-indigo-400 font-semibold' : ''
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={openSettingsModal}
              className="hover:text-slate-200 transition"
            >
              Settings
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Footer Bar (5 Clean Primary Items + Menu Drawer) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-[#0f172a]/95 backdrop-blur-md border-t border-slate-800 z-30 grid grid-cols-5 px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
        {mobilePrimaryTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelectTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[48px] py-1.5 rounded-xl text-[10px] font-semibold relative transition ${
                active ? 'bg-indigo-500/15 text-indigo-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
              {item.id === 'channels' && totalUnreadChat > 0 && (
                <span className="absolute top-0.5 right-3 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center">
                  {totalUnreadChat > 9 ? '9+' : totalUnreadChat}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1.5 rounded-xl text-[10px] font-semibold relative transition ${
            mobileMenuOpen || isOverflowTabActive
              ? 'bg-indigo-500/15 text-indigo-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>Menu</span>
          {isOverflowTabActive && (
            <span className="absolute top-1 right-4 w-1.5 h-1.5 rounded-full bg-indigo-400" />
          )}
        </button>
      </nav>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-[#0f172a] border-r border-slate-800 h-full flex flex-col shadow-2xl z-10">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/icon-512.png?v=2"
                  alt="Sword Drills"
                  className="w-8 h-8 rounded-xl object-cover border border-slate-700/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-white leading-none">Sword Drills</div>
                  <div className="text-[11px] text-indigo-300/90 font-semibold mt-1 truncate">
                    {currentUser.team?.name || 'UPCI Bible Quizzing'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isRealParent && !isParentChildMode && realLinkedChildren.length > 0 && (
              <div className="px-3 py-2.5 border-b border-slate-800 bg-[#0b1120] space-y-1.5">
                <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3 h-3" /> Switch to Child View
                  </span>
                  {realUser?.has_parent_pin && (
                    <span className="text-[9px] text-slate-400 normal-case tracking-normal">PIN Locked</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {realLinkedChildren.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => requestChildSwitch(child)}
                      className="w-full px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-extrabold text-emerald-200 transition flex items-center justify-between"
                    >
                      <span className="truncate">{child.name} ({child.division})</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {isRealCoach && (
              <div className="px-3 py-2.5 border-b border-slate-800 bg-[#0b1120]">
                <div className="flex items-center gap-1.5 px-1 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  <Eye className="w-3 h-3 text-indigo-400" /> View Mode
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0b0f19] border border-slate-800">
                  {COACH_VIEW_OPTIONS.map((opt) => {
                    const isActive = coachViewAs === opt.key;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setCoachViewAs(opt.key);
                          setMobileMenuOpen(false);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-extrabold transition ${
                          isActive ? opt.activeCls : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
              {visibleGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    {group.title}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelectTab(item.id)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                          active
                            ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/35'
                            : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4 shrink-0" />
                          {item.label}
                        </span>
                        {item.id === 'channels' && totalUnreadChat > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">
                            {totalUnreadChat}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-4 border-t border-slate-800 bg-[#0b1120] space-y-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold text-white shrink-0"
                  style={{ backgroundColor: currentUser.avatar_color || '#6366f1' }}
                >
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">
                    @{currentUser.username} • {currentUser.role}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openSettingsModal();
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-200"
                >
                  <Settings className="w-3.5 h-3.5" /> Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-rose-300"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settings, Password Change, Parent Push/Webhook & Coach Backup Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-400" />
                Account Settings {currentUser.role === 'coach' ? '& Data Backup' : ''}
              </h3>
              <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Install on iPhone / iPad / Android */}
              {!isStandalone && (
                <div className="rounded-xl bg-indigo-600/15 border border-indigo-500/40 p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-indigo-300" />
                      Install App on Phone / Tablet
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Add Sword Drills to your iPhone, iPad, or Android Home Screen for full-screen mode & alerts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleInstallApp}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shrink-0"
                  >
                    {installPrompt ? 'Install App' : 'Install Guide'}
                  </button>
                </div>
              )}

              {/* Username & Password Management (Coaches Only) */}
              {currentUser.role === 'coach' ? (
                <form onSubmit={handleChangePassword} className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-indigo-400" />
                    Update Username &amp; Password (@{currentUser.username})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Username"
                      value={pwForm.newUsername}
                      onChange={(e) => setPwForm({ ...pwForm, newUsername: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                      required
                    />
                    <input
                      type="password"
                      placeholder="Current password (required)"
                      value={pwForm.currentPassword}
                      onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                      required
                    />
                    <input
                      type="password"
                      placeholder="New password (blank = keep)"
                      value={pwForm.newPassword}
                      onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                      minLength={4}
                    />
                    <input
                      type="password"
                      placeholder="Confirm new password"
                      value={pwForm.confirmPassword}
                      onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                      required={Boolean(pwForm.newPassword)}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={pwBusy}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                  >
                    {pwBusy ? 'Updating...' : 'Save Login Changes'}
                  </button>
                </form>
              ) : (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 flex items-center gap-2.5 text-xs text-slate-400">
                  <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                  Need a username or password reset? Ask your team Coach to reset your login from the Coach Dashboard.
                </div>
              )}

              {/* Default Memorization Method (Quizzers & Parents for Linked Children) */}
              {(currentUser.role === 'quizzer' || currentUser.role === 'parent') && (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-400" />
                      Default Memorization Method
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Choose which method opens first in Study Hub whenever practicing a verse.
                    </p>
                  </div>

                  {currentUser.role === 'parent' && currentUser.linked_quizzers?.length > 0 ? (
                    <div className="space-y-2">
                      {currentUser.linked_quizzers.map((child) => (
                        <div
                          key={child.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#0b0f19] border border-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{child.name}</div>
                            <div className="text-[11px] text-slate-400">{child.division} Division</div>
                          </div>
                          <select
                            value={child.default_mem_method || 'phrase-chain'}
                            disabled={savingDefaultMethodId === child.id}
                            onChange={(e) => handleSaveDefaultMethod(child.id, e.target.value, child.name)}
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-semibold text-white w-full sm:w-auto disabled:opacity-50"
                          >
                            {MEMORIZATION_METHODS.map((m) => (
                              <option key={m.id} value={m.id}>{m.label}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <select
                      value={currentUser.default_mem_method || 'phrase-chain'}
                      disabled={savingDefaultMethodId === currentUser.id}
                      onChange={(e) => handleSaveDefaultMethod(currentUser.id, e.target.value)}
                      className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {MEMORIZATION_METHODS.map((m) => (
                        <option key={m.id} value={m.id}>{m.label} — {m.desc}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Parent Unlock PIN Management (Child Mode) */}
              {isRealParent && !isParentChildMode && (
                <form onSubmit={handleSaveSettingsPin} className="rounded-xl bg-slate-900/80 border border-emerald-500/30 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      Parent Unlock PIN (Child Mode)
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        realUser?.has_parent_pin
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {realUser?.has_parent_pin ? 'PIN Active ✓' : 'Not Set — Password Used'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Set a 4–6 digit PIN to quickly unlock Parent View after handing your device to your child. Your parent account password always works as a backup.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="New 4–6 digit PIN"
                      value={settingsPinForm.pin}
                      onChange={(e) => setSettingsPinForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                      className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    {realUser?.has_parent_pin && (
                      <input
                        type="password"
                        placeholder="Current PIN or Password"
                        value={settingsPinForm.currentCredential}
                        onChange={(e) => setSettingsPinForm((f) => ({ ...f, currentCredential: e.target.value }))}
                        className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={settingsPinBusy}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white"
                    >
                      {settingsPinBusy ? 'Saving…' : realUser?.has_parent_pin ? 'Update PIN' : 'Save Parent PIN'}
                    </button>
                    {realUser?.has_parent_pin && (
                      <button
                        type="button"
                        disabled={settingsPinBusy}
                        onClick={handleClearSettingsPin}
                        className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-xs font-bold text-slate-300 hover:text-rose-200"
                      >
                        Remove PIN
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Parent Linked Children Multi-Select & Quick Add */}
              {currentUser.role === 'parent' && (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    Linked Children ({linkedIdsDraft.length} selected)
                  </div>
                  <p className="text-xs text-slate-400">
                    Link multiple kids on your church team to track their progress and synced quoting sessions.
                  </p>

                  <form onSubmit={handleQuickAddChild} className="rounded-lg bg-[#0b0f19] border border-emerald-500/30 p-3 space-y-2">
                    <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" /> Add a Child (No Phone Needed)
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Child's Full Name"
                        value={quickChildForm.name}
                        onChange={(e) => setQuickChildForm({ ...quickChildForm, name: e.target.value })}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        required
                      />
                      <select
                        value={quickChildForm.division}
                        onChange={(e) => setQuickChildForm({ ...quickChildForm, division: e.target.value })}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        {activeDivisions.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={addingQuickChild}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shrink-0"
                      >
                        {addingQuickChild ? 'Adding...' : '+ Add'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {users.filter((u) => u.role === 'quizzer').map((q) => {
                      const checked = linkedIdsDraft.includes(q.id);
                      return (
                        <label
                          key={q.id}
                          className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0b0f19] border border-slate-800 cursor-pointer text-xs"
                        >
                          <span className="flex items-center gap-2 font-semibold text-white">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setLinkedIdsDraft((prev) =>
                                  prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                                )
                              }
                              className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                            />
                            {q.name}
                          </span>
                          <span className="text-slate-400">{q.division}</span>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={savingLinks}
                    onClick={handleSaveLinkedKids}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                  >
                    {savingLinks ? 'Saving...' : 'Save Linked Children'}
                  </button>
                </div>
              )}

              {/* Per-Channel Chat Notification Controls (All Roles, especially Parents) */}
              {channels.length > 0 && (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <Bell className="w-4 h-4 text-sky-400" />
                      Chat Channel Notifications
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Choose which team chat channels send you message alerts & unread badges.
                    </p>
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {channels.map((ch) => {
                      const enabled = ch.notify_enabled !== false;
                      return (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0b0f19] border border-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{ch.name}</div>
                            {ch.description && (
                              <div className="text-[11px] text-slate-400 truncate">{ch.description}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await toggleChannelNotification(ch.id, !enabled);
                              } catch (err) {
                                addToast({ type: 'error', title: 'Update Failed', body: err.message });
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 transition ${
                              enabled
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                            }`}
                          >
                            {enabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                            {enabled ? 'Alerts On' : 'Muted'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Multi-Device App & Channel Push Notifications */}
              <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
                      App &amp; Channel Notifications (Web Push)
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Get lock-screen alerts for channel messages, <span className="text-slate-200 font-semibold">@parents</span> / <span className="text-slate-200 font-semibold">@coaches</span> mentions, and paused quoting sessions. Supports multiple devices (phone + computer).
                    </p>
                  </div>
                </div>

                {isIOS && !isStandalone && (
                  <p className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                    On iPhone/iPad, tap <strong>Share → Add to Home Screen</strong> first, then open from the Home Screen icon to enable push alerts.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleToggleWebPush}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition shrink-0 ${
                      isThisDeviceSubscribed
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    }`}
                  >
                    {pushBusy
                      ? 'Working...'
                      : isThisDeviceSubscribed
                      ? 'Enabled on This Device'
                      : 'Enable on This Device'}
                  </button>

                  {(pushDevices.length > 0 || isThisDeviceSubscribed) && (
                    <button
                      type="button"
                      disabled={testingPush}
                      onClick={handleSendTestPush}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-600 text-xs font-bold text-sky-300"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {testingPush ? 'Sending...' : 'Send Test Notification'}
                    </button>
                  )}
                </div>

                {pushDevices.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Connected Devices ({pushDevices.length})
                    </div>
                    <div className="space-y-1.5">
                      {pushDevices.map((d) => {
                        const isCurrent = d.endpoint === thisDeviceEndpoint;
                        return (
                          <div
                            key={d.id}
                            className="rounded-lg bg-[#0b0f19] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="font-semibold text-white truncate">
                                {d.device_label || 'Browser Device'}
                              </span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/35 text-[10px] font-bold text-emerald-300 shrink-0">
                                  This device
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemovePushDevice(d)}
                              className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 shrink-0"
                              title="Remove device"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(currentUser.role === 'parent' || currentUser.role === 'coach') && (
                  <div className="pt-2 border-t border-slate-800">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Optional Webhook URL (Discord, Slack, ntfy, MacroDroid)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={webhookUrl}
                        onChange={(e) => setWebhookUrl(e.target.value)}
                        placeholder="https://ntfy.sh/your-topic or Discord webhook..."
                        className="flex-1 bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        disabled={savingSettings}
                        onClick={handleSaveParentSettings}
                        className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                      >
                        {savingSettings ? '...' : 'Save'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Coach-Only Database Backup & Recovery */}
              {currentUser.role === 'coach' && (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <div className="text-sm font-bold text-white">Database Backup & Recovery (Coach Only)</div>
                  <p className="text-xs text-slate-400">
                    Export your full SQLite database to a date-stamped JSON backup, restore from a previous backup, or reset to default UPCI seed data.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={handleExportBackup}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> Export JSON Backup
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> Import Backup
                      <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
                    </label>
                    <button
                      onClick={handleResetSeed}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset Seed Data
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Apple iOS / Android Install Instructions Modal */}
      {showIosGuide && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-indigo-400" /> Install on Apple & Android
              </h3>
              <button onClick={() => setShowIosGuide(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-300">
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-sky-400" /> Apple iPhone & iPad (Safari):
                </div>
                <p>1. Open this link in <strong>Safari</strong> and tap the <strong>Share</strong> icon (square with upward arrow).</p>
                <p>2. Scroll down and tap <strong>&quot;Add to Home Screen&quot;</strong>. Launching from the Home Screen unlocks full-screen mode and iOS lock-screen push notifications!</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white">Android (Chrome):</div>
                <p>Tap the <strong>⋮ Menu</strong> in Chrome and select <strong>&quot;Install app&quot;</strong> or <strong>&quot;Add to Home screen&quot;</strong>.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* First-Time Optional Parent PIN Setup Modal */}
      {pendingChildSwitch && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-extrabold text-white">Lock Child Mode for {pendingChildSwitch.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingChildSwitch(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Set a quick <strong>4–6 digit Parent PIN</strong> so only you can switch back to Parent View after handing over your phone or iPad. Your account password always works too.
            </p>
            <form onSubmit={handleSavePinAndSwitch} className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                placeholder="Create 4–6 digit PIN"
                value={pinSetupValue}
                onChange={(e) => {
                  setPinSetupValue(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setPinSetupError('');
                }}
                className="w-full bg-[#0b0f19] border border-slate-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-center text-lg font-mono tracking-[0.4em] text-white outline-none"
              />
              {pinSetupError && <p className="text-xs text-rose-300 font-semibold">{pinSetupError}</p>}
              <button
                type="submit"
                disabled={pinSetupBusy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white"
              >
                {pinSetupBusy ? 'Saving PIN…' : `Save PIN & Switch to ${pendingChildSwitch.name}`}
              </button>
            </form>
            <button
              type="button"
              onClick={handleSkipPinAndSwitch}
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
            >
              Skip — Use My Account Password Instead
            </button>
          </div>
        </div>
      )}

      {/* Parent Unlock Modal (Exit Child Mode) */}
      {showParentUnlockModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-extrabold text-white">Unlock Parent View</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowParentUnlockModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Enter your {realUser?.has_parent_pin ? 'Parent PIN or account password' : 'parent account password'} to leave Child Mode.
            </p>
            {realUser?.has_parent_pin && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0b0f19] border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setUnlockMode('pin');
                    setUnlockInput('');
                    setUnlockError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition ${
                    unlockMode === 'pin' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Parent PIN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnlockMode('password');
                    setUnlockInput('');
                    setUnlockError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition ${
                    unlockMode === 'password' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Account Password
                </button>
              </div>
            )}
            <form onSubmit={handleUnlockParent} className="space-y-3">
              <input
                type="password"
                inputMode={unlockMode === 'pin' ? 'numeric' : 'text'}
                autoFocus
                placeholder={unlockMode === 'pin' ? 'Enter Parent PIN' : 'Enter Parent Account Password'}
                value={unlockInput}
                onChange={(e) => {
                  const val = unlockMode === 'pin' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value;
                  setUnlockInput(val);
                  setUnlockError('');
                }}
                className={`w-full bg-[#0b0f19] border border-slate-700 focus:border-amber-400 rounded-xl px-4 py-3 text-white outline-none ${
                  unlockMode === 'pin' ? 'text-center text-lg font-mono tracking-[0.4em]' : 'text-sm'
                }`}
              />
              {unlockError && <p className="text-xs text-rose-300 font-semibold">{unlockError}</p>}
              <button
                type="submit"
                disabled={unlockBusy}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-extrabold text-slate-950"
              >
                {unlockBusy ? 'Verifying…' : 'Unlock Parent View'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Non-Blocking Toast Stack */}
      <div className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border p-3.5 shadow-2xl backdrop-blur-md flex items-start gap-3 ${
              t.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
                : t.type === 'warning'
                ? 'bg-amber-950/95 border-amber-500/50 text-amber-100'
                : t.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                : 'bg-slate-900/95 border-indigo-500/40 text-slate-100'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : t.type === 'warning' || t.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <Wifi className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold">{t.title}</div>
              {t.body && <div className="text-xs opacity-90 mt-0.5 leading-snug">{t.body}</div>}
              {t.actionLabel && t.onAction && (
                <button
                  onClick={() => {
                    t.onAction();
                    dismissToast(t.id);
                  }}
                  className="mt-2 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold"
                >
                  {t.actionLabel}
                </button>
              )}
            </div>
            <button onClick={() => dismissToast(t.id)} className="opacity-60 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
