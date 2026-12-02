import React, { useState } from 'react';
import { Building2, CheckSquare, Database, HardDrive, ShieldCheck } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { isFirebaseConfigured } from '../firebase';

export function LoginScreen() {
  const { signInWithGoogle, enterLocalDemoMode, globalSettings, authError } = useTracker();
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-[#0F1D3A] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-12">
            <div className="w-10 h-10 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
              <CheckSquare className="w-5 h-5" />
            </div>
            <span className="text-lg font-display font-semibold tracking-tight">
              {globalSettings.appTitle || 'Aptitude Topic Tracker'}
            </span>
          </div>

          <h1 className="text-3xl lg:text-4xl font-display font-bold leading-tight text-balance mb-5">
            Centralized Aptitude Delivery & Progress Tracking
          </h1>
          <p className="text-slate-300 text-sm lg:text-base leading-relaxed max-w-md mb-10">
            Track aptitude curriculum coverage across batches, trainers, and multi-city training centres with real-time dashboards, Excel-style batch matrices, and structured reporting.
          </p>

          <div className="space-y-4 border-t border-white/10 pt-8">
            <div className="flex items-start gap-3">
              <Building2 className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Multi-Centre Training Operations</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Preconfigured for Hyderabad, Bangalore, Indore, and Chennai with dynamic centre expansion.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Role-Based Database Security</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Administrator and Trainer permissions enforced at the Firestore security rules layer.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 mt-10">
          Dates tracked in Indian Standard Time (IST) · DD/MM/YYYY
        </p>
      </div>

      {/* Right Sign-in Panel */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mb-2">
            Sign in to workspace
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
            Authenticate with your institutional Google account to access persistent Cloud Firestore storage and role-based permissions.
          </p>

          {authError && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          {isFirebaseConfigured ? (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Database className="w-4 h-4 shrink-0" />
              <span>{signingIn ? 'Connecting to Firebase...' : 'Sign in with Google (Cloud Firestore)'}</span>
            </button>
          ) : (
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 mb-4">
              Firebase configuration was not detected. You can proceed using Local Storage Demo Mode below.
            </div>
          )}

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span className="text-xs text-slate-500 dark:text-slate-400">or evaluate locally</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <button
            type="button"
            onClick={() => enterLocalDemoMode('admin')}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer"
          >
            <HardDrive className="w-4 h-4 shrink-0 text-slate-500" />
            <span>Open Local Storage Demo Mode (Browser Only)</span>
          </button>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-4 leading-relaxed">
            Local Storage Demo Mode stores records only in your current browser and is not a shared database. Use Google Sign-In for persistent multi-device Firestore storage.
          </p>
        </div>
      </div>
    </div>
  );
}
