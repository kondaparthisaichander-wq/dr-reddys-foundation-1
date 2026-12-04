import React, { useState } from 'react';
import { BarChart3, CheckCircle2, Layers, TrendingUp } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';

function GoogleLogo({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function LoginScreen() {
  const { signInWithGoogle, globalSettings, authError } = useTracker();
  const [signingIn, setSigningIn] = useState(false);

  const appName = globalSettings.appTitle || 'Aptitude Topic Tracker';

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Enterprise Brand Panel */}
      <div className="relative lg:w-[48%] bg-[#0F172A] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between overflow-hidden">
        {/* Subtle Abstract Geometric Vectors */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="login-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#login-grid)" />
        </svg>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-28 w-96 h-96 rounded-full bg-blue-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-teal-500/15 blur-3xl"
        />

        <div className="relative z-10">
          {/* Application Logo */}
          <div className="flex items-center gap-3 mb-14">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm">
              <BarChart3 className="w-5 h-5" />
            </div>
            <span className="text-lg font-display font-bold tracking-tight text-white">
              {appName}
            </span>
          </div>

          <div className="max-w-lg">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-display font-bold leading-[1.15] tracking-tight text-white text-balance mb-5">
              Welcome to Aptitude Topic Tracker
            </h1>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed mb-12">
              Track aptitude training progress, manage batches and monitor topic completion across training centres.
            </p>
          </div>

          {/* Concise Capability Highlights */}
          <div className="space-y-5 border-t border-white/10 pt-8 max-w-md">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-teal-400 shrink-0 mt-0.5">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Real-Time Curriculum Visibility</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Monitor completion rates across centres, batches, and master aptitude topics in one unified dashboard.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-blue-400 shrink-0 mt-0.5">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Consolidated Batch Matrix & Reports</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Update topic delivery status, inspect batch matrices, and export executive Excel and PDF reports.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Multi-Centre Training Operations</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Structured for Hyderabad, Bangalore, Indore, Chennai, and expanding training locations.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400 mt-12">
          {appName} · Aptitude Training Management Platform
        </p>
      </div>

      {/* Right Sign-in Card Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-[440px] bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl shadow-[0_8px_30px_rgb(15,23,42,0.06)] p-8 sm:p-10">
          {/* Card Brand Mark */}
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-[#2563EB] dark:text-blue-400 mb-6">
            <BarChart3 className="w-6 h-6" />
          </div>

          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight mb-2">
            Welcome to {appName}
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 leading-relaxed mb-8">
            Track aptitude training progress, manage batches and monitor topic completion across training centres.
          </p>

          {authError && (
            <div className="mb-6 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="w-full h-12 px-5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-slate-700 text-[#0F172A] dark:text-slate-100 text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
          >
            <GoogleLogo className="w-5 h-5 shrink-0" />
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <p className="text-xs text-[#64748B] dark:text-slate-400 text-center mt-5 leading-relaxed">
            Sign in with your authorized Google account to access your workspace.
          </p>
        </div>
      </div>
    </div>
  );
}
