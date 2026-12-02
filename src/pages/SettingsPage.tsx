import React, { useEffect, useState } from 'react';
import { Database, HardDrive, Moon, Save, ShieldCheck, Sun } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type DashboardViewOption, type DateFormatOption, trainerCoversCentre } from '../types';

export function SettingsPage() {
  const {
    centres,
    globalSettings,
    userSettings,
    isAdmin,
    linkedTrainer,
    storageMode,
    userProfile,
    saveGlobalSettings,
    saveUserSettings,
    toggleTheme,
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
  const [emailNotifications, setEmailNotifications] = useState(userSettings.emailNotifications);
  const [completionAlerts, setCompletionAlerts] = useState(userSettings.completionAlerts);
  const [savingUser, setSavingUser] = useState(false);

  // Admin Application Settings State
  const [appTitle, setAppTitle] = useState(globalSettings.appTitle);
  const [globalDefaultCentre, setGlobalDefaultCentre] = useState(globalSettings.defaultTrainingCentreId);
  const [allowTrainerBatchCreation, setAllowTrainerBatchCreation] = useState(
    globalSettings.allowTrainerBatchCreation
  );
  const [savingGlobal, setSavingGlobal] = useState(false);

  useEffect(() => {
    setTrainerName(linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || '');
    setDefaultTrainingCentreId(
      (isSingleCentreTrainer ? linkedTrainer?.trainingCentreId : userSettings.defaultTrainingCentreId) ||
        linkedTrainer?.trainingCentreId ||
        'centre-hyd'
    );
    setDefaultDashboardView(userSettings.defaultDashboardView);
    setDateFormat(userSettings.dateFormat);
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

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
          Settings & Preferences
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Manage your trainer profile defaults, display format, appearance, and application configuration.
        </p>
      </div>

      {/* Personalized Trainer Settings */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="pb-4 mb-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Personal & Trainer Preferences
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automatically populates your name and training centre when logging new records.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trainer Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={trainerName}
                onChange={(e) => setTrainerName(e.target.value)}
                placeholder="Your display name"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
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
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                {availableCentresForPreference.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {isSingleCentreTrainer && linkedTrainer && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Automatically locked to your assigned centre ({getCentreById(linkedTrainer.trainingCentreId)?.name}).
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
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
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
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY (Standard IST)</option>
                <option value="DD-MMM-YYYY">DD-MMM-YYYY (e.g., 01-Dec-2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              </select>
            </div>
          </div>

          {/* Notification Preferences & Appearance */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Notification Preferences</p>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                />
                <span>Weekly completion summary notifications</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={completionAlerts}
                  onChange={(e) => setCompletionAlerts(e.target.checked)}
                />
                <span>In-app save and error confirmation alerts</span>
              </label>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Appearance</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => userSettings.theme === 'dark' && toggleTheme()}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    userSettings.theme === 'light'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  Light Mode
                </button>
                <button
                  type="button"
                  onClick={() => userSettings.theme === 'light' && toggleTheme()}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    userSettings.theme === 'dark'
                      ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  Dark Mode
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingUser}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingUser ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </section>

      {/* Administrator Application Settings */}
      {isAdmin && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="pb-4 mb-5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Administrator Application Configuration
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Controls global branding, default training centre for single-user setups, and trainer batch permissions.
            </p>
          </div>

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
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Initial Default Training Centre
                </label>
                <select
                  value={globalDefaultCentre}
                  onChange={(e) => setGlobalDefaultCentre(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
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
              />
              <span>Permit authenticated trainers to create new batches within their assigned training centre</span>
            </label>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingGlobal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingGlobal ? 'Saving...' : 'Save Application Settings'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Storage & Security Architecture Info */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          {storageMode === 'firebase' ? (
            <Database className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <HardDrive className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          )}
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Data Persistence & Access Enforcement
          </h3>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {storageMode === 'firebase'
            ? 'Connected to Firebase Authentication and Cloud Firestore. All records persist across devices and sessions, and role-based access rules enforce strict trainer isolation on batches and topic completion records.'
            : 'Currently running in browser-only Local Storage Demo Mode. Data is stored only in this browser and is not synced across devices. Sign in with Google to connect to Cloud Firestore.'}
        </p>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>
            Signed in as: <strong className="text-slate-800 dark:text-slate-200">{userProfile?.email || 'Local Demo User'}</strong> · Role:{' '}
            <strong className="text-slate-800 dark:text-slate-200">{isAdmin ? 'Administrator' : 'Trainer'}</strong>
          </span>
        </div>
      </section>
    </div>
  );
}
