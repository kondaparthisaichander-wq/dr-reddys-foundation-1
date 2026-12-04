import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { SidebarLayout } from './components/SidebarLayout';
import { ToastContainer } from './components/UI';
import { TrackerProvider, useTracker } from './context/TrackerContext';
import { BatchMatrixPage } from './pages/BatchMatrixPage';
import { DashboardPage } from './pages/DashboardPage';
import { ManageBatchesPage } from './pages/ManageBatchesPage';
import { ManageCentresPage } from './pages/ManageCentresPage';
import { ManageTopicsPage } from './pages/ManageTopicsPage';
import { ManageTrainersPage } from './pages/ManageTrainersPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TopicTrackerPage } from './pages/TopicTrackerPage';
import type { NavSection } from './types';

function TrackerAppShell() {
  const { authReady, isAuthenticated, isAdmin, loadingData, toasts, dismissToast } = useTracker();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [trackerPresetBatchId, setTrackerPresetBatchId] = useState<string | null>(null);

  // Guard admin-only sections if role changes to trainer
  useEffect(() => {
    if (!isAdmin && (activeSection === 'centres' || activeSection === 'trainers')) {
      setActiveSection('dashboard');
    }
  }, [isAdmin, activeSection]);

  const handleNavigate = (section: NavSection, options?: { batchId?: string }) => {
    if (section === 'tracker' && options?.batchId) {
      setTrackerPresetBatchId(options.batchId);
    } else if (section !== 'tracker') {
      setTrackerPresetBatchId(null);
    }
    setActiveSection(section);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FC] dark:bg-slate-950 text-[#64748B] dark:text-slate-300">
        <div className="flex items-center gap-3 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
          <span>Loading Aptitude Topic Tracker...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginScreen />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <SidebarLayout activeSection={activeSection} onSelectSection={(sec) => handleNavigate(sec)}>
        {loadingData && (
          <div className="mb-4 flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 no-print">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
            <span>Loading workspace records...</span>
          </div>
        )}

        {activeSection === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
        {activeSection === 'tracker' && (
          <TopicTrackerPage
            initialBatchId={trackerPresetBatchId}
            onConsumeInitialBatch={() => setTrackerPresetBatchId(null)}
          />
        )}
        {activeSection === 'matrix' && <BatchMatrixPage />}
        {activeSection === 'batches' && <ManageBatchesPage />}
        {activeSection === 'topics' && <ManageTopicsPage />}
        {activeSection === 'centres' && isAdmin && <ManageCentresPage />}
        {activeSection === 'trainers' && isAdmin && <ManageTrainersPage />}
        {activeSection === 'reports' && <ReportsPage />}
        {activeSection === 'settings' && <SettingsPage />}
      </SidebarLayout>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TrackerProvider>
        <TrackerAppShell />
      </TrackerProvider>
    </ErrorBoundary>
  );
}
