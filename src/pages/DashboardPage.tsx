import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Filter,
  Layers,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type NavSection, trainerCoversCentre } from '../types';
import { calcCompletionPercent, formatDisplayDate, formatTimestampIST } from '../utils/dateUtils';
import { EmptyState } from '../components/UI';

export function DashboardPage({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    activityLogs,
    userSettings,
    isAdmin,
    linkedTrainer,
    getCentreById,
    getTrainerById,
  } = useTracker();

  const isSingleCentreTrainer =
    !isAdmin && Boolean(linkedTrainer) && (linkedTrainer?.trainingCentreIds?.length ?? 1) <= 1;

  const selectableCentres = useMemo(() => {
    if (isAdmin || !linkedTrainer) return centres;
    return centres.filter((c) => trainerCoversCentre(linkedTrainer, c.id));
  }, [centres, isAdmin, linkedTrainer]);

  const [centreFilter, setCentreFilter] = useState<string>(() => {
    if (isSingleCentreTrainer && linkedTrainer?.trainingCentreId) return linkedTrainer.trainingCentreId;
    if (userSettings.defaultDashboardView === 'centre' && userSettings.defaultTrainingCentreId) {
      return userSettings.defaultTrainingCentreId;
    }
    return 'all';
  });
  const [trainerFilter, setTrainerFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const clearFilters = () => {
    setCentreFilter(isSingleCentreTrainer && linkedTrainer?.trainingCentreId ? linkedTrainer.trainingCentreId : 'all');
    setTrainerFilter('all');
    setBatchFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const hasActiveFilters =
    centreFilter !== 'all' || trainerFilter !== 'all' || batchFilter !== 'all' || dateFrom !== '' || dateTo !== '';

  const filteredCentres = useMemo(() => {
    if (centreFilter === 'all') return centres;
    return centres.filter((c) => c.id === centreFilter);
  }, [centres, centreFilter]);

  const filteredTrainers = useMemo(() => {
    return trainers.filter((t) => {
      if (centreFilter !== 'all' && !trainerCoversCentre(t, centreFilter)) return false;
      if (trainerFilter !== 'all' && t.id !== trainerFilter) return false;
      return true;
    });
  }, [trainers, centreFilter, trainerFilter]);

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
      if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
      if (batchFilter !== 'all' && b.id !== batchFilter) return false;
      return true;
    });
  }, [batches, centreFilter, trainerFilter, batchFilter]);

  const filteredBatchIds = useMemo(() => new Set(filteredBatches.map((b) => b.id)), [filteredBatches]);

  const filteredCompletions = useMemo(() => {
    return completions.filter((rec) => {
      if (!filteredBatchIds.has(rec.batchId)) return false;
      if (dateFrom || dateTo) {
        if (!rec.completionDate) return false;
        if (dateFrom && rec.completionDate < dateFrom) return false;
        if (dateTo && rec.completionDate > dateTo) return false;
      }
      return true;
    });
  }, [completions, filteredBatchIds, dateFrom, dateTo]);

  // Core KPI Calculations (safe against 0 / empty datasets)
  const kpis = useMemo(() => {
    const totalCentres = filteredCentres.length;
    const totalTrainers = filteredTrainers.length;
    const totalBatches = filteredBatches.length;
    const activeBatches = filteredBatches.filter((b) => b.status === 'Active').length;
    const totalTopics = topics.filter((t) => t.status === 'Active').length;
    const completedAssignments = filteredCompletions.filter((c) => c.status === 'Completed').length;
    const inProgressAssignments = filteredCompletions.filter((c) => c.status === 'In Progress').length;
    const notStartedAssignments = filteredCompletions.filter((c) => c.status === 'Not Started').length;
    const pendingAssignments = inProgressAssignments + notStartedAssignments;
    const totalAssignments = filteredCompletions.length;
    const overallPct = calcCompletionPercent(completedAssignments, totalAssignments);

    return {
      totalCentres,
      totalTrainers,
      totalBatches,
      activeBatches,
      totalTopics,
      completedAssignments,
      inProgressAssignments,
      notStartedAssignments,
      pendingAssignments,
      totalAssignments,
      overallPct,
    };
  }, [filteredCentres, filteredTrainers, filteredBatches, topics, filteredCompletions]);

  // Chart 1: Centre-wise comparison
  const centreComparisonData = useMemo(() => {
    return filteredCentres.map((centre) => {
      const centreBatchIds = new Set(filteredBatches.filter((b) => b.trainingCentreId === centre.id).map((b) => b.id));
      const centreRecords = filteredCompletions.filter((r) => centreBatchIds.has(r.batchId));
      const completed = centreRecords.filter((r) => r.status === 'Completed').length;
      const pending = centreRecords.length - completed;
      const pct = calcCompletionPercent(completed, centreRecords.length);
      return {
        id: centre.id,
        name: centre.name,
        trainers: trainers.filter((t) => trainerCoversCentre(t, centre.id)).length,
        batches: centreBatchIds.size,
        activeBatches: filteredBatches.filter((b) => b.trainingCentreId === centre.id && b.status === 'Active').length,
        completed,
        pending,
        total: centreRecords.length,
        percentage: pct,
      };
    });
  }, [filteredCentres, filteredBatches, filteredCompletions, trainers]);

  // Chart 2: Batch-wise completion bar chart
  const batchProgressData = useMemo(() => {
    return filteredBatches.map((batch) => {
      const recs = filteredCompletions.filter((r) => r.batchId === batch.id);
      const completed = recs.filter((r) => r.status === 'Completed').length;
      const inProgress = recs.filter((r) => r.status === 'In Progress').length;
      const notStarted = recs.filter((r) => r.status === 'Not Started').length;
      const pending = inProgress + notStarted;
      const pct = calcCompletionPercent(completed, recs.length);
      const centre = getCentreById(batch.trainingCentreId);
      return {
        id: batch.id,
        batchCode: batch.batchCode,
        name: batch.name,
        shortName: batch.name.length > 18 ? `${batch.name.slice(0, 16)}…` : batch.name,
        centreName: centre?.name ?? '—',
        trainerName: batch.trainerName,
        status: batch.status,
        completed,
        inProgress,
        notStarted,
        pending,
        total: recs.length,
        percentage: pct,
      };
    });
  }, [filteredBatches, filteredCompletions, getCentreById]);

  // Chart 3: Completed vs Pending Doughnut
  const doughnutData = useMemo(() => {
    return [
      { name: 'Completed', value: kpis.completedAssignments, color: '#16A34A' },
      { name: 'In Progress', value: kpis.inProgressAssignments, color: '#EA580C' },
      { name: 'Not Started', value: kpis.notStartedAssignments, color: '#94A3B8' },
    ].filter((d) => d.value > 0);
  }, [kpis]);

  // Trainer-wise Summary
  const trainerSummary = useMemo(() => {
    const relevantTrainers = filteredTrainers.length > 0 ? filteredTrainers : [];
    return relevantTrainers.map((trainer) => {
      const tBatches = filteredBatches.filter(
        (b) =>
          b.trainerId === trainer.id ||
          trainers.length === 1 ||
          b.trainerName.trim().toLowerCase() === trainer.name.trim().toLowerCase()
      );
      const tBatchIds = new Set(tBatches.map((b) => b.id));
      const tRecs = filteredCompletions.filter((r) => tBatchIds.has(r.batchId));
      const completed = tRecs.filter((r) => r.status === 'Completed').length;
      const pending = tRecs.length - completed;
      const allocatedIds =
        Array.isArray(trainer.trainingCentreIds) && trainer.trainingCentreIds.length > 0
          ? trainer.trainingCentreIds
          : [trainer.trainingCentreId];
      const centreNames = allocatedIds
        .map((cid) => getCentreById(cid)?.name)
        .filter((n): n is string => Boolean(n))
        .sort((a, b) => a.localeCompare(b));
      return {
        id: trainer.id,
        name: trainer.name,
        centreName: centreNames.length > 0 ? centreNames.join(', ') : '—',
        batchesCount: tBatches.length,
        completed,
        pending,
        total: tRecs.length,
        percentage: calcCompletionPercent(completed, tRecs.length),
      };
    });
  }, [filteredTrainers, filteredBatches, filteredCompletions, trainers.length, getCentreById]);

  const recentActivities = useMemo(() => {
    return activityLogs
      .filter((log) => {
        if (centreFilter !== 'all' && log.trainingCentreId && log.trainingCentreId !== centreFilter) {
          return false;
        }
        return true;
      })
      .slice(0, 12);
  }, [activityLogs, centreFilter]);

  const summaryCards = [
    { label: 'Total Training Centres', value: kpis.totalCentres, sub: 'Active & configured' },
    { label: 'Total Trainers', value: kpis.totalTrainers, sub: 'Assigned across centres' },
    { label: 'Total Batches', value: kpis.totalBatches, sub: 'All batch statuses' },
    { label: 'Active Batches', value: kpis.activeBatches, sub: 'Currently running' },
    { label: 'Total Aptitude Topics', value: kpis.totalTopics, sub: 'Active master syllabus' },
    { label: 'Completed Assignments', value: kpis.completedAssignments, sub: 'Topics delivered', accent: 'text-emerald-700 dark:text-emerald-400' },
    { label: 'Pending Assignments', value: kpis.pendingAssignments, sub: `${kpis.inProgressAssignments} in progress`, accent: 'text-orange-700 dark:text-orange-400' },
    { label: 'Overall Completion', value: `${kpis.overallPct}%`, sub: `${kpis.completedAssignments} of ${kpis.totalAssignments}`, accent: 'text-blue-700 dark:text-blue-400' },
  ];

  const availableBatchesForFilter = useMemo(() => {
    return batches.filter((b) => {
      if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
      if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
      return true;
    });
  }, [batches, centreFilter, trainerFilter]);

  const availableTrainersForFilter = useMemo(() => {
    return trainers.filter((t) => centreFilter === 'all' || trainerCoversCentre(t, centreFilter));
  }, [trainers, centreFilter]);

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Training Progress Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {centreFilter === 'all'
              ? 'Consolidated metrics across all training centres'
              : `Filtered to ${getCentreById(centreFilter)?.name ?? 'Selected Centre'}`}
            {trainerFilter !== 'all' ? ` · ${getTrainerById(trainerFilter)?.name ?? ''}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('tracker')}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            Update Topic Progress
          </button>
          <button
            type="button"
            onClick={() => onNavigate('matrix')}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Batch Matrix
          </button>
        </div>
      </div>

      {/* Global Dashboard Filters */}
      <section
        aria-label="Dashboard filters"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>Global Dashboard Filters</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Clear Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Training Centre</label>
            <select
              value={centreFilter}
              disabled={isSingleCentreTrainer}
              onChange={(e) => {
                setCentreFilter(e.target.value);
                setTrainerFilter('all');
                setBatchFilter('all');
              }}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              <option value="all">All Training Centres</option>
              {selectableCentres.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Trainer Name</label>
            <select
              value={trainerFilter}
              onChange={(e) => {
                setTrainerFilter(e.target.value);
                setBatchFilter('all');
              }}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Trainers</option>
              {availableTrainersForFilter.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Batch Name</label>
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Batches</option>
              {availableBatchesForFilter.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.batchCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Completion From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Completion To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* 8 Summary Metric Cards */}
      <section aria-label="Summary metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className={`text-2xl font-display font-bold tabular-nums mt-2 ${card.accent || 'text-slate-900 dark:text-slate-100'}`}>
              {card.value}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">{card.sub}</p>
          </div>
        ))}
      </section>

      {/* Setup Guidance Callout when no topics or batches exist yet */}
      {(topics.length === 0 || batches.length === 0) && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Getting Started with Your Training Tracker
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
            Four training centres (Hyderabad, Bangalore, Indore, Chennai) are ready. Complete these steps to start tracking real progress without fictional records:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('trainers')}
              className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">1. Add Trainers</span>
                <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {trainers.length > 0 ? `${trainers.length} trainer(s) configured` : 'Register aptitude trainers under their training centres.'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('topics')}
              className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Add Master Topics</span>
                <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {topics.length > 0 ? `${topics.length} topic(s) in master syllabus` : 'Paste your exact aptitude topics or import from Excel.'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('batches')}
              className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">3. Create Batches</span>
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {batches.length > 0 ? `${batches.length} batch(es) active` : 'Batches automatically receive all active master topics.'}
              </p>
            </button>
          </div>
        </section>
      )}

      {/* Charts Row: Centre Comparison + Doughnut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Training Centre-wise Completion Comparison Chart */}
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Training Centre-wise Completion Comparison
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Completed vs. pending topic assignments per centre
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            {kpis.totalAssignments > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={centreComparisonData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.45} />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#64748B" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#64748B" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="completed" name="Completed Topics" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pending" name="Pending Topics" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState
                icon={<Building2 className="w-5 h-5" />}
                title="No topic assignments recorded yet"
                description="Once batches and master topics are created, centre-wise completion bars appear here automatically."
              />
            )}
          </div>
        </section>

        {/* Completed vs Pending Doughnut Chart */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Completed vs. Pending Topics
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribution across filtered assignments
            </p>
          </div>
          <div className="h-56 w-full flex-1">
            {doughnutData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={doughnutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {doughnutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState
                icon={<CheckCircle2 className="w-5 h-5" />}
                title="0% Completion"
                description="No topic assignments match the current filter."
              />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-4 border-t border-slate-200 dark:border-slate-800 text-center">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
              <p className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {kpis.completedAssignments}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">In Progress</p>
              <p className="text-sm font-semibold tabular-nums text-orange-700 dark:text-orange-400">
                {kpis.inProgressAssignments}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Not Started</p>
              <p className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                {kpis.notStartedAssignments}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Batch-wise Completion Bar Chart + Individual Batch Progress Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-5">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Batch-wise Topic Completion (%)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Completion percentage across individual batches
            </p>
          </div>
          <div className="h-72 w-full">
            {batchProgressData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={batchProgressData.slice(0, 12)} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.45} />
                  <XAxis dataKey="shortName" tick={{ fontSize: 11 }} stroke="#64748B" />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} stroke="#64748B" />
                  <Tooltip
                    formatter={(val: unknown) => [`${val}%`, 'Completion']}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                  />
                  <Bar dataKey="percentage" name="Completion %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState
                icon={<Layers className="w-5 h-5" />}
                title="No batches created yet"
                description="Create your first batch to compare batch-wise completion percentages."
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('batches')}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                  >
                    Create Batch
                  </button>
                }
              />
            )}
          </div>
        </section>

        {/* Individual Batch Progress Bars */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Individual Batch Progress
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live topic completion progress per batch
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('batches')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Manage Batches
            </button>
          </div>

          {batchProgressData.length > 0 ? (
            <div className="space-y-4 overflow-y-auto max-h-72 pr-1">
              {batchProgressData.map((b) => (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate block">
                        {b.name}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {b.batchCode} · {b.centreName} · {b.trainerName}
                      </span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {b.percentage}%
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {b.completed}/{b.total}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 dark:bg-teal-500 transition-[width] duration-300"
                      style={{ width: `${Math.min(100, b.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Layers className="w-5 h-5" />}
              title="No batch progress to display"
              description="Individual batch progress bars will populate automatically once batches are added."
            />
          )}
        </section>
      </div>

      {/* Centre-wise Progress Summary & Trainer-wise Completion Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Centre-wise Training Progress Summary
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Trainers, batches, and topic completion by centre
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">Centre</th>
                  <th className="py-2.5 px-3 text-right">Trainers</th>
                  <th className="py-2.5 px-3 text-right">Batches</th>
                  <th className="py-2.5 px-3 text-right">Completed</th>
                  <th className="py-2.5 px-3 text-right">Pending</th>
                  <th className="py-2.5 px-4 text-right">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {centreComparisonData.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{row.name}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{row.trainers}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{row.batches}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">{row.completed}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-400">{row.pending}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {row.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Trainer-wise Topic Completion Summary
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Delivery progress by assigned trainer
              </p>
            </div>
          </div>
          {trainerSummary.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">Trainer</th>
                    <th className="py-2.5 px-3">Centre</th>
                    <th className="py-2.5 px-3 text-right">Batches</th>
                    <th className="py-2.5 px-3 text-right">Completed</th>
                    <th className="py-2.5 px-4 text-right">Completion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {trainerSummary.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{row.name}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{row.centreName}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{row.batchesCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                        {row.completed}/{row.total}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {row.percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No trainers registered yet"
              description="Add trainers in Manage Trainers to see trainer-wise completion metrics."
            />
          )}
        </section>
      </div>

      {/* Recent Topic Completion & Activity History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Recent Training Activity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Latest topic completions, date updates, batch creations, and configuration changes
            </p>
          </div>
          {dateFrom || dateTo ? (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Date filter: {formatDisplayDate(dateFrom, userSettings.dateFormat)} – {formatDisplayDate(dateTo, userSettings.dateFormat)}
            </span>
          ) : null}
        </div>

        {recentActivities.length > 0 ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {recentActivities.map((item) => (
              <div key={item.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-slate-900 dark:text-slate-100">{item.description}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.trainerName} · {item.trainingCentreName}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatTimestampIST(item.timestamp)}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No activity recorded yet"
            description="Every topic completion, batch creation, trainer addition, and Excel import will be logged here with timestamp and centre details."
          />
        )}
      </section>
    </div>
  );
}
