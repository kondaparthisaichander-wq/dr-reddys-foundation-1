import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  LogOut,
  Moon,
  Save,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sliders,
  Sun,
  User,
  UserPlus,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { BOOTSTRAP_ADMIN_EMAIL } from '../firebase';
import {
  type DashboardViewOption,
  type DateFormatOption,
  trainerCoversCentre,
} from '../types';
import { UserAvatar } from '../components/SidebarLayout';
import { ConfirmModal } from '../components/UI';

export function SettingsPage() {
  const {
    centres,
    globalSettings,
    userSettings,
    isAdmin,
    linkedTrainer,
    firebaseUser,
    userProfile,
    admins,
    workspaceUsers,
    saveGlobalSettings,
    saveUserSettings,
    toggleTheme,
    logout,
    grantAdminRole,
    revokeAdminRole,
    getCentreById,
  } = useTracker();

  const isSingleCentreTrainer =
    !isAdmin && Boolean(linkedTrainer) && (linkedTrainer?.trainingCentreIds?.length ?? 1) <= 1;

  const availableCentresForPreference =
    isAdmin || !linkedTrainer
      ? centres
      : centres.filter((c) => trainerCoversCentre(linkedTrainer, c.id));

  // Personal Preferences State
  const [trainerName, setTrainerName] = useState(userSettings.trainerName);
  const [defaultTrainingCentreId, setDefaultTrainingCentreId] = useState(
    (isSingleCentreTrainer ? linkedTrainer?.trainingCentreId : userSettings.defaultTrainingCentreId) ||
      linkedTrainer?.trainingCentreId ||
      'centre-hyd'
  );
  const [defaultDashboardView, setDefaultDashboardView] = useState<DashboardViewOption>(
    userSettings.defaultDashboardView
  );
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(userSettings.dateFormat);
  const [recordsPerPage, setRecordsPerPage] = useState<number>(userSettings.recordsPerPage ?? 25);
  const [emailNotifications, setEmailNotifications] = useState(userSettings.emailNotifications);
  const [completionAlerts, setCompletionAlerts] = useState(userSettings.completionAlerts);
  const [savingUser, setSavingUser] = useState(false);

  // Admin Workspace Configuration State
  const [appTitle, setAppTitle] = useState(globalSettings.appTitle);
  const [globalDefaultCentre, setGlobalDefaultCentre] = useState(globalSettings.defaultTrainingCentreId);
  const [allowTrainerBatchCreation, setAllowTrainerBatchCreation] = useState(
    globalSettings.allowTrainerBatchCreation
  );
  const [savingGlobal, setSavingGlobal] = useState(false);

  // Admin Role Management State
  const [roleActionTarget, setRoleActionTarget] = useState<{
    mode: 'grant' | 'revoke';
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [processingRole, setProcessingRole] = useState(false);

  useEffect(() => {
    setTrainerName(linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || '');
    setDefaultTrainingCentreId(
      (isSingleCentreTrainer ? linkedTrainer?.trainingCentreId : userSettings.defaultTrainingCentreId) ||
        linkedTrainer?.trainingCentreId ||
        'centre-hyd'
    );
    setDefaultDashboardView(userSettings.defaultDashboardView);
    setDateFormat(userSettings.dateFormat);
    setRecordsPerPage(userSettings.recordsPerPage ?? 25);
    setEmailNotifications(userSettings.emailNotifications);
    setCompletionAlerts(userSettings.completionAlerts);
  }, [userSettings, linkedTrainer, userProfile, isSingleCentreTrainer]);

  useEffect(() => {
    setAppTitle(globalSettings.appTitle);
    setGlobalDefaultCentre(globalSettings.defaultTrainingCentreId);
    setAllowTrainerBatchCreation(globalSettings.allowTrainerBatchCreation);
  }, [globalSettings]);

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      await saveUserSettings({
        trainerName,
        defaultTrainingCentreId:
          isSingleCentreTrainer && linkedTrainer?.trainingCentreId
            ? linkedTrainer.trainingCentreId
            : defaultTrainingCentreId,
        defaultDashboardView,
        dateFormat,
        recordsPerPage,
        emailNotifications,
        completionAlerts,
      });
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGlobal(true);
    try {
      await saveGlobalSettings({
        appTitle: appTitle.trim() || 'Aptitude Topic Tracker',
        defaultTrainingCentreId: globalDefaultCentre,
        allowTrainerBatchCreation,
      });
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleActionTarget) return;
    setProcessingRole(true);
    try {
      if (roleActionTarget.mode === 'grant') {
        await grantAdminRole(roleActionTarget.uid, roleActionTarget.email);
      } else {
        await revokeAdminRole(roleActionTarget.uid);
      }
      setRoleActionTarget(null);
    } finally {
      setProcessingRole(false);
    }
  };

  // Profile summary values derived strictly from the live signed-in account
  const profileDisplayName =
    firebaseUser?.displayName || userProfile?.displayName || userSettings.trainerName || 'Workspace User';
  const profileEmail = firebaseUser?.email || userProfile?.email || '—';
  const profilePhotoUrl = firebaseUser?.photoURL ?? null;
  const profileCentreLabel = useMemo(() => {
    if (isAdmin) {
      return 'All Training Centres';
    }
    if (linkedTrainer) {
      const ids =
        Array.isArray(linkedTrainer.trainingCentreIds) && linkedTrainer.trainingCentreIds.length > 0
          ? linkedTrainer.trainingCentreIds
          : [linkedTrainer.trainingCentreId];
      const names = ids
        .map((id) => getCentreById(id)?.name)
        .filter((n): n is string => Boolean(n));
      if (names.length > 0) return names.join(', ');
    }
    return getCentreById(userSettings.defaultTrainingCentreId)?.name || '—';
  }, [isAdmin, linkedTrainer, userSettings.defaultTrainingCentreId, getCentreById]);

  // Combined directory of workspace accounts for Administrator Settings
  const adminUidSet = useMemo(() => new Set(admins.map((a) => a.uid)), [admins]);
  const mergedDirectory = useMemo(() => {
    const bootstrapLower = BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const byUid = new Map<
      string,
      {
        uid: string;
        displayName: string;
        email: string;
        isAdminUser: boolean;
        isPrimaryAdmin: boolean;
        isCurrentUser: boolean;
      }
    >();

    for (const u of workspaceUsers) {
      const isPrimary = u.email.toLowerCase() === bootstrapLower;
      byUid.set(u.uid, {
        uid: u.uid,
        displayName: u.displayName || u.email,
        email: u.email,
        isAdminUser: isPrimary || adminUidSet.has(u.uid),
        isPrimaryAdmin: isPrimary,
        isCurrentUser: u.uid === firebaseUser?.uid,
      });
    }

    for (const a of admins) {
      if (!byUid.has(a.uid)) {
        const isPrimary = a.email.toLowerCase() === bootstrapLower;
        byUid.set(a.uid, {
          uid: a.uid,
          displayName: a.email,
          email: a.email,
          isAdminUser: true,
          isPrimaryAdmin: isPrimary,
          isCurrentUser: a.uid === firebaseUser?.uid,
        });
      }
    }

    if (firebaseUser && !byUid.has(firebaseUser.uid)) {
      const isPrimary = profileEmail.toLowerCase() === bootstrapLower;
      byUid.set(firebaseUser.uid, {
        uid: firebaseUser.uid,
        displayName: profileDisplayName,
        email: profileEmail,
        isAdminUser: isAdmin,
        isPrimaryAdmin: isPrimary,
        isCurrentUser: true,
      });
    }

    return Array.from(byUid.values()).sort((a, b) => {
      if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
      if (a.isAdminUser !== b.isAdminUser) return a.isAdminUser ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [workspaceUsers, admins, adminUidSet, firebaseUser, profileDisplayName, profileEmail, isAdmin]);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
          Settings &amp; Preferences
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Manage your account profile, workspace preferences, appearance, and access controls.
        </p>
      </div>

      {/* SECTION 1: MY PROFILE */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
          <User className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />
          <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-slate-100">
            My Profile
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <UserAvatar name={profileDisplayName} photoURL={profilePhotoUrl} size="lg" />
          <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Full Name
              </span>
              <span className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5 block truncate">
                {profileDisplayName}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Google Email Address
              </span>
              <span className="text-sm font-mono text-slate-700 dark:text-slate-300 mt-0.5 block truncate">
                {profileEmail}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Assigned Role
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2563EB] dark:text-blue-400 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
                {isAdmin ? 'Administrator' : 'Trainer'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Training Centre
              </span>
              <span className="text-sm text-slate-700 dark:text-slate-300 mt-0.5 block">
                {profileCentreLabel}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: APPLICATION PREFERENCES */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
          <Sliders className="w-4 h-4 text-[#0D9488] dark:text-teal-400" />
          <div>
            <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-slate-100">
              Application Preferences
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize your default centre, dashboard view, display format, pagination size, and theme.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={trainerName}
                onChange={(e) => setTrainerName(e.target.value)}
                placeholder="Your display name"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Training Centre
              </label>
              <select
                value={defaultTrainingCentreId}
                disabled={isSingleCentreTrainer}
                onChange={(e) => setDefaultTrainingCentreId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                {availableCentresForPreference.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {isSingleCentreTrainer && linkedTrainer && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Assigned to {getCentreById(linkedTrainer.trainingCentreId)?.name}.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Dashboard View
              </label>
              <select
                value={defaultDashboardView}
                onChange={(e) => setDefaultDashboardView(e.target.value as DashboardViewOption)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                <option value="all">All Training Centres</option>
                <option value="centre">Default Training Centre</option>
                <option value="my_batches">My Assigned Batches</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Date Display Format (IST)
              </label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as DateFormatOption)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY (Standard IST)</option>
                <option value="DD-MMM-YYYY">DD-MMM-YYYY (e.g., 04-Dec-2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Records Per Page
              </label>
              <select
                value={recordsPerPage}
                onChange={(e) => setRecordsPerPage(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                <option value={10}>10 records per page</option>
                <option value={25}>25 records per page</option>
                <option value={50}>50 records per page</option>
                <option value={100}>100 records per page</option>
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Appearance Theme
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => userSettings.theme === 'dark' && toggleTheme()}
                  className={`flex-1 h-10 inline-flex items-center justify-center gap-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    userSettings.theme === 'light'
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  Light Mode
                </button>
                <button
                  type="button"
                  onClick={() => userSettings.theme === 'light' && toggleTheme()}
                  className={`flex-1 h-10 inline-flex items-center justify-center gap-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    userSettings.theme === 'dark'
                      ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  Dark Mode
                </button>
              </div>
            </div>
          </div>

          {/* Notification Preferences */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Notification Preferences</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>Weekly completion summary reminders</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={completionAlerts}
                  onChange={(e) => setCompletionAlerts(e.target.checked)}
                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>In-app confirmation notifications</span>
              </label>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingUser}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingUser ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 3: ACCOUNT & SECURITY */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-slate-100">
            Account &amp; Security
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Authentication
              </span>
              <span className="text-sm font-medium text-[#0F172A] dark:text-slate-100 mt-0.5 block">
                Signed in with Google
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Account Status
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
                Active
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Workspace Role
              </span>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mt-0.5 block">
                {isAdmin ? 'Administrator' : 'Trainer'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-red-950/40 dark:hover:text-red-300 dark:hover:border-red-900 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </section>

      {/* SECTION 4: ADMINISTRATOR SETTINGS (ADMIN ONLY) */}
      {isAdmin && (
        <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-6">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-slate-100">
              Administrator Settings
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manage workspace defaults, trainer permissions, and administrator account access.
            </p>
          </div>

          {/* Workspace Configuration */}
          <form onSubmit={(e) => void handleSaveGlobal(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Application Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={appTitle}
                  onChange={(e) => setAppTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Initial Default Training Centre
                </label>
                <select
                  value={globalDefaultCentre}
                  onChange={(e) => setGlobalDefaultCentre(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                >
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={allowTrainerBatchCreation}
                onChange={(e) => setAllowTrainerBatchCreation(e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Allow trainers to create new batches within their assigned training centres</span>
            </label>

            <div className="pt-1">
              <button
                type="submit"
                disabled={savingGlobal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingGlobal ? 'Saving...' : 'Save Workspace Settings'}
              </button>
            </div>
          </form>

          {/* Administrator & Workspace User Access Management */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                Administrator Access Management
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                To grant administrator privileges to a new Google account, have that user sign in once with Google so their account appears below, then assign Administrator access.
              </p>
            </div>

            <div className="border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4">User</th>
                      <th className="py-2.5 px-4">Google Email</th>
                      <th className="py-2.5 px-4">Role</th>
                      <th className="py-2.5 px-4 text-right">Access Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {mergedDirectory.map((account) => (
                      <tr key={account.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-medium text-[#0F172A] dark:text-slate-100">
                          {account.displayName}
                          {account.isCurrentUser && (
                            <span className="ml-2 text-[11px] font-medium text-slate-400">(You)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {account.email}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              account.isAdminUser
                                ? 'text-[#2563EB] dark:text-blue-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {account.isAdminUser ? 'Administrator' : 'Trainer'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {account.isCurrentUser ? (
                            <span className="text-xs text-slate-400">Current Session</span>
                          ) : account.isPrimaryAdmin ? (
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Primary Admin
                            </span>
                          ) : account.isAdminUser ? (
                            <button
                              type="button"
                              onClick={() =>
                                setRoleActionTarget({
                                  mode: 'revoke',
                                  uid: account.uid,
                                  email: account.email,
                                  displayName: account.displayName,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <ShieldOff className="w-3.5 h-3.5" />
                              Revoke Admin
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setRoleActionTarget({
                                  mode: 'grant',
                                  uid: account.uid,
                                  email: account.email,
                                  displayName: account.displayName,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-900 text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              Grant Admin
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Role Change Confirmation Modal */}
      <ConfirmModal
        open={Boolean(roleActionTarget)}
        title={
          roleActionTarget?.mode === 'grant'
            ? 'Grant Administrator Access'
            : 'Revoke Administrator Access'
        }
        message={
          roleActionTarget?.mode === 'grant'
            ? `Grant full Administrator access to ${roleActionTarget.displayName} (${roleActionTarget.email})? They will be able to manage centres, trainers, batches, topics, and workspace settings.`
            : `Revoke Administrator access from ${roleActionTarget?.displayName} (${roleActionTarget?.email})? Their account will revert to standard Trainer permissions.`
        }
        confirmLabel={roleActionTarget?.mode === 'grant' ? 'Grant Admin' : 'Revoke Admin'}
        destructive={roleActionTarget?.mode === 'revoke'}
        busy={processingRole}
        onConfirm={() => void handleConfirmRoleChange()}
        onCancel={() => setRoleActionTarget(null)}
      />
    </div>
  );
}
