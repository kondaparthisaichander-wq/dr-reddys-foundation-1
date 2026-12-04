import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Grid3x3,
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
import { formatTimestampIST } from '../utils/dateUtils';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Training Management',
    items: [
      { id: 'tracker', label: 'Aptitude Topic Tracker', icon: CheckSquare },
      { id: 'matrix', label: 'Batch-wise Topic Matrix', icon: Grid3x3 },
      { id: 'batches', label: 'Manage Batches', icon: Layers },
      { id: 'topics', label: 'Manage Topics', icon: BookOpen },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'centres', label: 'Manage Training Centres', icon: Building2, adminOnly: true },
      { id: 'trainers', label: 'Manage Trainers', icon: Users, adminOnly: true },
    ],
  },
  {
    label: 'Analytics',
    items: [{ id: 'reports', label: 'Reports', icon: FileSpreadsheet }],
  },
  {
    label: 'Preferences',
    items: [{ id: 'settings', label: 'Settings', icon: Settings }],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function UserAvatar({
  name,
  photoURL,
  size = 'md',
}: {
  name: string;
  photoURL?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgError, setImgError] = useState(false);
  const initials = useMemo(() => {
    const parts = (name || 'U').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return (parts[0]?.slice(0, 2) || 'U').toUpperCase();
  }, [name]);

  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-base'
      : size === 'sm'
        ? 'w-8 h-8 text-xs'
        : 'w-9 h-9 text-xs';

  if (photoURL && !imgError) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${dims} rounded-full object-cover border border-white/20 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-[#2563EB] text-white font-display font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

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
    firebaseUser,
    isAdmin,
    linkedTrainer,
    centres,
    completions,
    activityLogs,
    logout,
    toggleTheme,
    getCentreById,
    getBatchById,
    getTopicById,
  } = useTracker();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notifOpen]);

  const activeNav = ALL_NAV_ITEMS.find((n) => n.id === activeSection) ?? ALL_NAV_ITEMS[0];
  const displayName =
    firebaseUser?.displayName || userProfile?.displayName || linkedTrainer?.name || 'User';
  const photoURL = firebaseUser?.photoURL;

  const assignedCentreLabel = useMemo(() => {
    if (isAdmin) {
      return 'All Centres';
    }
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
  }, [isAdmin, linkedTrainer, centres.length, getCentreById, userProfile?.trainingCentreId]);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || isAdmin),
    })).filter((group) => group.items.length > 0);
  }, [isAdmin]);

  // Real notifications derived from In Progress items and recent completions
  const inProgressItems = useMemo(() => {
    return completions
      .filter((c) => c.status === 'In Progress')
      .slice(0, 4)
      .map((c) => ({
        id: c.id,
        topicName: getTopicById(c.topicId)?.name ?? 'Aptitude Topic',
        batchName: getBatchById(c.batchId)?.name ?? 'Batch',
        centreName: getCentreById(c.trainingCentreId)?.name ?? '',
      }));
  }, [completions, getTopicById, getBatchById, getCentreById]);

  const recentLogs = useMemo(() => activityLogs.slice(0, 4), [activityLogs]);
  const notificationBadgeCount = inProgressItems.length;

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dark Navy Collapsible Sidebar (#111C36) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-[#111C36] text-slate-100 flex flex-col border-r border-white/10 transition-[width,transform] duration-200 no-print ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-sm">
              <BarChart3 className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="font-display font-bold text-sm tracking-tight text-white truncate">
                {globalSettings.appTitle || 'Aptitude Topic Tracker'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5" aria-label="Main navigation">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400/80 uppercase">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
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
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                      } ${collapsed ? 'justify-center px-0' : ''}`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Authenticated Profile & Sign Out */}
        <div className="p-3 border-t border-white/10 shrink-0 space-y-2">
          <div className={`flex items-center gap-3 px-2 py-1.5 ${collapsed ? 'justify-center px-0' : ''}`}>
            <UserAvatar name={displayName} photoURL={photoURL} size="sm" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  {isAdmin ? 'Administrator' : 'Trainer'}
                  {assignedCentreLabel ? ` · ${assignedCentreLabel}` : ''}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign Out"
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-[#E2E8F0] dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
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
              <span className="hidden sm:inline text-[#64748B] dark:text-slate-400 truncate">
                {globalSettings.appTitle || 'Aptitude Topic Tracker'}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600">/</span>
              <h1 className="font-display font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Notification Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Training notifications"
                className="relative p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notificationBadgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {notificationBadgeCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between">
                    <p className="text-sm font-display font-semibold text-[#0F172A] dark:text-slate-100">
                      Training Updates
                    </p>
                    <span className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                      {inProgressItems.length} in progress
                    </span>
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {inProgressItems.length > 0 && (
                      <div className="p-3 space-y-2">
                        <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 px-1">
                          In-Progress Topics Requiring Follow-up
                        </p>
                        {inProgressItems.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onSelectSection('tracker');
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-start gap-2.5 cursor-pointer"
                          >
                            <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#0F172A] dark:text-slate-100 truncate">
                                {item.topicName}
                              </p>
                              <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                                {item.batchName}
                                {item.centreName ? ` · ${item.centreName}` : ''}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 px-1">
                        Recent Workspace Activity
                      </p>
                      {recentLogs.length > 0 ? (
                        recentLogs.map((log) => (
                          <div key={log.id} className="px-2.5 py-1.5 flex items-start gap-2.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-xs text-[#0F172A] dark:text-slate-200 leading-snug">
                                {log.description}
                              </p>
                              <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 tabular-nums">
                                {log.trainerName} · {formatTimestampIST(log.timestamp)}
                              </p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-[#64748B] dark:text-slate-400 px-2 py-2">
                          No recent activity logged yet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={userSettings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {userSettings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Signed-in User Chip */}
            <button
              type="button"
              onClick={() => onSelectSection('settings')}
              className="hidden sm:flex items-center gap-2.5 pl-2 pr-3 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Open Profile & Settings"
            >
              <UserAvatar name={displayName} photoURL={photoURL} size="sm" />
              <div className="text-left leading-tight">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 max-w-[140px] truncate">
                  {displayName}
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                  {isAdmin ? 'Administrator' : 'Trainer'}
                  {assignedCentreLabel ? ` · ${assignedCentreLabel}` : ''}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
