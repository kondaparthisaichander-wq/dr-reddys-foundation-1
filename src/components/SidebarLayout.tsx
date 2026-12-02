import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Grid3x3,
  HardDrive,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import type { NavSection } from '../types';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tracker', label: 'Aptitude Topic Tracker', icon: CheckSquare },
  { id: 'matrix', label: 'Batch-wise Topic Matrix', icon: Grid3x3 },
  { id: 'batches', label: 'Manage Batches', icon: Layers },
  { id: 'topics', label: 'Manage Topics', icon: BookOpen },
  { id: 'centres', label: 'Manage Training Centres', icon: Building2 },
  { id: 'trainers', label: 'Manage Trainers', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function SidebarLayout({
  activeSection,
  onSelectSection,
  children,
}: {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  children: React.ReactNode;
}) {
  const {
    globalSettings,
    userSettings,
    userProfile,
    currentRole,
    isAdmin,
    linkedTrainer,
    storageMode,
    centres,
    trainers,
    switchDemoRole,
    signInWithGoogle,
    logout,
    toggleTheme,
    getCentreById,
  } = useTracker();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];
  const assignedCentreLabel = (() => {
    if (linkedTrainer) {
      const ids =
        Array.isArray(linkedTrainer.trainingCentreIds) && linkedTrainer.trainingCentreIds.length > 0
          ? linkedTrainer.trainingCentreIds
          : [linkedTrainer.trainingCentreId];
      if (ids.length > 1) {
        return ids.length >= centres.length && centres.length > 0 ? 'All Centres' : `${ids.length} Centres`;
      }
      return getCentreById(ids[0])?.name;
    }
    return userProfile?.trainingCentreId ? getCentreById(userProfile.trainingCentreId)?.name : undefined;
  })();

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Navy Collapsible Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-[#0F1D3A] text-slate-100 flex flex-col border-r border-slate-800/70 transition-[width,transform] duration-200 no-print ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Row */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 text-teal-300 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="font-display font-semibold text-sm tracking-tight text-white truncate">
                {globalSettings.appTitle || 'Aptitude Topic Tracker'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom User Summary & Sign Out */}
        <div className="p-3 border-t border-white/10 shrink-0">
          {!collapsed && (
            <div className="px-2 pb-2.5 mb-2 border-b border-white/10">
              <p className="text-xs font-semibold text-white truncate">
                {linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || 'User'}
              </p>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                {isAdmin ? 'Administrator' : 'Trainer'}
                {assignedCentreLabel ? ` · ${assignedCentreLabel}` : ''}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign Out"
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3-zone clean SaaS contract) */}
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate">
                {globalSettings.appTitle || 'Aptitude Topic Tracker'}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600">/</span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {currentRole === 'admin' ? 'Administrator' : 'Trainer'}
              {assignedCentreLabel ? ` · ${assignedCentreLabel}` : ''}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={userSettings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {userSettings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Explicit Browser-Only Local Storage Demo Banner */}
        {storageMode === 'local' && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-4 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>
                <strong>Local Storage Demo Mode:</strong> Data is saved only in this browser and is not shared across devices.
              </span>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <label className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                <span>Role:</span>
                <select
                  value={currentRole === 'admin' ? 'admin' : `trainer:${linkedTrainer?.id ?? ''}`}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'admin') {
                      switchDemoRole('admin');
                    } else {
                      switchDemoRole('trainer', v.replace('trainer:', ''));
                    }
                  }}
                  className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="admin">Administrator (All Centres)</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={`trainer:${t.id}`}>
                      Trainer: {t.name}
                    </option>
                  ))}
                  {trainers.length === 0 && (
                    <option value="trainer:">Trainer (Add a trainer first)</option>
                  )}
                </select>
              </label>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Connect Firebase
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
