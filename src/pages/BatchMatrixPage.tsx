import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Grid3x3,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type Batch, type BatchStatus, type CompletionStatus, type Topic, trainerCoversCentre } from '../types';
import { calcCompletionPercent, formatDisplayDate, getTodayIST, isFutureDateIST } from '../utils/dateUtils';
import { exportMatrixToExcel } from '../utils/exportUtils';
import { EmptyState, Modal } from '../components/UI';

interface EditingCell {
  topic: Topic;
  batch: Batch;
  centreName: string;
}

export function BatchMatrixPage() {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    userSettings,
    isAdmin,
    getCentreById,
    upsertCompletion,
    assignTopicsToBatches,
    pushToast,
  } = useTracker();

  const [centreFilter, setCentreFilter] = useState('all');
  const [trainerFilter, setTrainerFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [batchStatusFilter, setBatchStatusFilter] = useState<'all' | BatchStatus>('all');
  const [topicSearch, setTopicSearch] = useState('');
  const [viewDensity, setViewDensity] = useState<'compact' | 'expanded'>('expanded');

  // Cell editor modal state
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  const [cellStatus, setCellStatus] = useState<CompletionStatus>('Not Started');
  const [cellDate, setCellDate] = useState('');
  const [cellError, setCellError] = useState('');
  const [savingCell, setSavingCell] = useState(false);
  const [syncingBatchId, setSyncingBatchId] = useState<string | null>(null);

  const todayIST = getTodayIST();

  const clearFilters = () => {
    setCentreFilter('all');
    setTrainerFilter('all');
    setBatchFilter('all');
    setBatchStatusFilter('all');
    setTopicSearch('');
  };

  const hasFilters =
    centreFilter !== 'all' ||
    trainerFilter !== 'all' ||
    batchFilter !== 'all' ||
    batchStatusFilter !== 'all' ||
    topicSearch !== '';

  const availableBatchesForDropdown = useMemo(() => {
    return batches.filter((b) => {
      if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
      if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
      if (batchStatusFilter !== 'all' && b.status !== batchStatusFilter) return false;
      return true;
    });
  }, [batches, centreFilter, trainerFilter, batchStatusFilter]);

  const filteredBatches = useMemo(() => {
    return availableBatchesForDropdown.filter((b) => {
      if (batchFilter !== 'all' && b.id !== batchFilter) return false;
      return true;
    });
  }, [availableBatchesForDropdown, batchFilter]);

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return topics
      .filter((t) => {
        if (!q) return true;
        return t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
      })
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  }, [topics, topicSearch]);

  // Fast lookup map: `${batchId}__${topicId}` -> TopicCompletion
  const completionMap = useMemo(() => {
    const map = new Map<string, (typeof completions)[number]>();
    for (const c of completions) {
      map.set(`${c.batchId}__${c.topicId}`, c);
    }
    return map;
  }, [completions]);

  // Summary metrics per batch column
  const batchSummaries = useMemo(() => {
    const map = new Map<
      string,
      { totalAssigned: number; completed: number; pending: number; percentage: number }
    >();
    for (const b of filteredBatches) {
      let totalAssigned = 0;
      let completed = 0;
      for (const t of filteredTopics) {
        const rec = completionMap.get(`${b.id}__${t.id}`);
        if (rec) {
          totalAssigned += 1;
          if (rec.status === 'Completed') completed += 1;
        }
      }
      const pending = totalAssigned - completed;
      map.set(b.id, {
        totalAssigned,
        completed,
        pending,
        percentage: calcCompletionPercent(completed, totalAssigned),
      });
    }
    return map;
  }, [filteredBatches, filteredTopics, completionMap]);

  const openCellModal = (topic: Topic, batch: Batch) => {
    if (!isAdmin && batch.status === 'Archived') {
      pushToast('info', 'Archived Batch', 'Archived batches are read-only for trainers.');
      return;
    }
    const existing = completionMap.get(`${batch.id}__${topic.id}`);
    const centreName = getCentreById(batch.trainingCentreId)?.name ?? '—';
    setEditingCell({ topic, batch, centreName });
    setCellStatus(existing?.status ?? 'Not Started');
    setCellDate(existing?.completionDate ?? '');
    setCellError('');
  };

  const handleSaveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    setCellError('');
    if (cellStatus === 'Completed' && cellDate && isFutureDateIST(cellDate)) {
      setCellError('Future completion dates are not allowed (IST).');
      return;
    }

    setSavingCell(true);
    try {
      await upsertCompletion({
        batchId: editingCell.batch.id,
        topicId: editingCell.topic.id,
        status: cellStatus,
        completionDate: cellStatus === 'Completed' ? cellDate || getTodayIST() : '',
      });
      setEditingCell(null);
    } catch (err) {
      setCellError(err instanceof Error ? err.message : 'Unable to save cell.');
    } finally {
      setSavingCell(false);
    }
  };

  const handleAssignMissingInMatrix = async (batchId: string, missingTopicIds: string[]) => {
    if (missingTopicIds.length === 0) return;
    setSyncingBatchId(batchId);
    try {
      await assignTopicsToBatches(missingTopicIds, [batchId]);
    } catch (err) {
      pushToast(
        'error',
        'Topic Assignment Failed',
        err instanceof Error ? err.message : 'Unable to assign missing topics.'
      );
    } finally {
      setSyncingBatchId(null);
    }
  };

  const handleExportMatrix = () => {
    if (filteredTopics.length === 0 || filteredBatches.length === 0) {
      pushToast('info', 'Nothing to Export', 'Add topics and batches before exporting the matrix.');
      return;
    }

    const headers = [
      'Aptitude Topic',
      ...filteredBatches.map(
        (b) =>
          `${b.name} (${b.batchCode}) - ${getCentreById(b.trainingCentreId)?.name ?? ''} / ${b.trainerName} [${batchSummaries.get(b.id)?.percentage ?? 0}%]`
      ),
    ];

    const rows: (string | number)[][] = filteredTopics.map((topic) => [
      `${topic.sequenceNumber}. ${topic.name}`,
      ...filteredBatches.map((batch) => {
        const rec = completionMap.get(`${batch.id}__${topic.id}`);
        if (!rec) return 'Not Assigned';
        if (rec.status === 'Completed') {
          return `Completed (${formatDisplayDate(rec.completionDate, userSettings.dateFormat)})`;
        }
        return rec.status;
      }),
    ]);

    rows.push([
      'Total Assigned Topics',
      ...filteredBatches.map((b) => batchSummaries.get(b.id)?.totalAssigned ?? 0),
    ]);
    rows.push([
      'Completed Topics',
      ...filteredBatches.map((b) => batchSummaries.get(b.id)?.completed ?? 0),
    ]);
    rows.push([
      'Pending Topics',
      ...filteredBatches.map((b) => batchSummaries.get(b.id)?.pending ?? 0),
    ]);
    rows.push([
      'Completion Percentage',
      ...filteredBatches.map((b) => `${batchSummaries.get(b.id)?.percentage ?? 0}%`),
    ]);

    exportMatrixToExcel(headers, rows, `Batch_Topic_Matrix_${todayIST}.xlsx`);
  };

  const isCompact = viewDensity === 'compact';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Batch-wise Topic Matrix
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Consolidated topic delivery grid across batches. Click any cell to update completion status and date.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Compact / Expanded View Toggle */}
          <div className="inline-flex items-center rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewDensity('compact')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isCompact
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Compact
            </button>
            <button
              type="button"
              onClick={() => setViewDensity('expanded')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                !isCompact
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Expanded
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportMatrix}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Matrix as Excel
          </button>
        </div>
      </div>

      {/* Filters */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-center">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={topicSearch}
              onChange={(e) => setTopicSearch(e.target.value)}
              placeholder="Search aptitude topic or category..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <select
            aria-label="Filter matrix by training centre"
            value={centreFilter}
            onChange={(e) => {
              setCentreFilter(e.target.value);
              setTrainerFilter('all');
              setBatchFilter('all');
            }}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Training Centres</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter matrix by trainer"
            value={trainerFilter}
            onChange={(e) => {
              setTrainerFilter(e.target.value);
              setBatchFilter('all');
            }}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Trainers</option>
            {trainers
              .filter((t) => centreFilter === 'all' || trainerCoversCentre(t, centreFilter))
              .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
          </select>

          <select
            aria-label="Filter matrix by batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Batches ({availableBatchesForDropdown.length})</option>
            {availableBatchesForDropdown.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.batchCode})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter matrix by batch status"
              value={batchStatusFilter}
              onChange={(e) => {
                setBatchStatusFilter(e.target.value as 'all' | BatchStatus);
                setBatchFilter('all');
              }}
              className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            >
              <option value="all">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Completed">Completed</option>
              <option value="Archived">Archived</option>
            </select>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                title="Reset filters"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Status Legend & Matrix Dimensions */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
              <span className="text-slate-700 dark:text-slate-300">Completed (with date)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              <span className="text-slate-700 dark:text-slate-300">In Progress</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block" />
              <span className="text-slate-700 dark:text-slate-300">Not Started</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-slate-400 font-bold">—</span>
              <span className="text-slate-700 dark:text-slate-300">Not Assigned</span>
            </span>
          </div>
          <span className="tabular-nums">
            <strong className="text-slate-800 dark:text-slate-200">{filteredTopics.length}</strong> topics ×{' '}
            <strong className="text-slate-800 dark:text-slate-200">{filteredBatches.length}</strong> batch(es)
          </span>
        </div>
      </section>

      {/* Matrix Grid */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {filteredTopics.length > 0 && filteredBatches.length > 0 ? (
          <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-[#E2E8F0] dark:border-slate-700">
                  <th className="sticky top-0 left-0 z-30 bg-slate-100 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-3.5 px-4 min-w-[250px] max-w-[300px] text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Aptitude Topic
                  </th>
                  {filteredBatches.map((batch) => {
                    const centreName = getCentreById(batch.trainingCentreId)?.name ?? '—';
                    const summary = batchSummaries.get(batch.id) ?? {
                      totalAssigned: 0,
                      completed: 0,
                      pending: 0,
                      percentage: 0,
                    };
                    const missingActiveTopicIds = filteredTopics
                      .filter((t) => t.status === 'Active' && !completionMap.has(`${batch.id}__${t.id}`))
                      .map((t) => t.id);
                    const hasMissingActive = missingActiveTopicIds.length > 0;

                    return (
                      <th
                        key={batch.id}
                        className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-3 px-3.5 min-w-[195px] align-top"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 leading-snug">
                            {batch.name}
                          </div>
                          <span
                            className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                              summary.percentage === 100 && !hasMissingActive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : summary.percentage >= 50 && !hasMissingActive
                                  ? 'text-[#2563EB] dark:text-blue-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {summary.percentage}%
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {batch.batchCode}
                        </div>
                        <div className="text-[11px] font-normal text-slate-600 dark:text-slate-300 mt-1">
                          {centreName} · {batch.trainerName}
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              summary.percentage === 100 && !hasMissingActive
                                ? 'bg-emerald-500'
                                : summary.percentage >= 50 && !hasMissingActive
                                  ? 'bg-[#2563EB]'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${summary.percentage}%` }}
                          />
                        </div>
                        {hasMissingActive && (
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                              {summary.totalAssigned}/{filteredTopics.length} assigned
                            </span>
                            {isAdmin && batch.status === 'Active' && (
                              <button
                                type="button"
                                disabled={syncingBatchId === batch.id}
                                onClick={() => void handleAssignMissingInMatrix(batch.id, missingActiveTopicIds)}
                                className="text-[10px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                {syncingBatchId === batch.id
                                  ? 'Assigning...'
                                  : `+ Assign ${missingActiveTopicIds.length}`}
                              </button>
                            )}
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredTopics.map((topic) => (
                  <tr key={topic.id} className="group">
                    <td
                      className={`sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/70 border-r border-[#E2E8F0] dark:border-slate-700 font-medium text-[#0F172A] dark:text-slate-100 ${
                        isCompact ? 'py-2 px-4' : 'py-3 px-4'
                      }`}
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                          {topic.sequenceNumber}.
                        </span>
                        <span className={`leading-snug ${isCompact ? 'text-xs' : 'text-sm'}`}>{topic.name}</span>
                      </div>
                      {!isCompact && topic.category && (
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-5">
                          {topic.category}
                        </span>
                      )}
                    </td>

                    {filteredBatches.map((batch) => {
                      const rec = completionMap.get(`${batch.id}__${topic.id}`);
                      const isCompleted = rec?.status === 'Completed';
                      const isInProgress = rec?.status === 'In Progress';
                      const isNotStarted = rec?.status === 'Not Started';

                      let cellBg = 'bg-slate-50/40 dark:bg-slate-950/30 hover:bg-slate-100/80 dark:hover:bg-slate-800/80';
                      if (isCompleted) {
                        cellBg =
                          'bg-emerald-50/65 dark:bg-emerald-950/25 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/45';
                      } else if (isInProgress) {
                        cellBg =
                          'bg-amber-50/75 dark:bg-amber-950/25 hover:bg-amber-100/75 dark:hover:bg-amber-950/45';
                      } else if (isNotStarted) {
                        cellBg =
                          'bg-slate-100/55 dark:bg-slate-800/35 hover:bg-slate-200/60 dark:hover:bg-slate-800/70';
                      }

                      return (
                        <td
                          key={`${batch.id}__${topic.id}`}
                          className={`border-r border-[#E2E8F0] dark:border-slate-800 p-0 ${cellBg} transition-colors`}
                        >
                          <button
                            type="button"
                            onClick={() => openCellModal(topic, batch)}
                            title={
                              rec
                                ? `${topic.name} · ${batch.name}: ${rec.status}${rec.completionDate ? ` (${formatDisplayDate(rec.completionDate, userSettings.dateFormat)})` : ''}`
                                : `${topic.name} · ${batch.name}: Not Assigned — Click to update`
                            }
                            className={`w-full h-full text-left flex flex-col justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] ${
                              isCompact ? 'min-h-[38px] px-3 py-1.5' : 'min-h-[54px] px-3.5 py-2.5'
                            }`}
                          >
                            {isCompleted ? (
                              isCompact ? (
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>{formatDisplayDate(rec.completionDate, userSettings.dateFormat)}</span>
                                </span>
                              ) : (
                                <>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>Completed</span>
                                  </span>
                                  <span className="font-mono text-[11px] text-emerald-800/80 dark:text-emerald-300/80 tabular-nums mt-0.5 pl-5">
                                    {formatDisplayDate(rec.completionDate, userSettings.dateFormat)}
                                  </span>
                                </>
                              )
                            ) : isInProgress ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>In Progress</span>
                              </span>
                            ) : isNotStarted ? (
                              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                Not Started
                              </span>
                            ) : (
                              <span className="text-sm font-mono text-slate-300 dark:text-slate-600 select-none">
                                —
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>

              {/* Bottom Batch Summary Rows */}
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 text-xs font-semibold">
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700">
                  <td className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 text-slate-700 dark:text-slate-200">
                    Total Assigned Topics
                  </td>
                  {filteredBatches.map((b) => (
                    <td
                      key={`total-${b.id}`}
                      className="border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 font-mono tabular-nums text-[#0F172A] dark:text-slate-100"
                    >
                      {batchSummaries.get(b.id)?.totalAssigned ?? 0}
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700">
                  <td className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 text-emerald-700 dark:text-emerald-400">
                    Completed Topics
                  </td>
                  {filteredBatches.map((b) => (
                    <td
                      key={`comp-${b.id}`}
                      className="border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 font-mono tabular-nums text-emerald-700 dark:text-emerald-400"
                    >
                      {batchSummaries.get(b.id)?.completed ?? 0}
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-700">
                  <td className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 text-amber-700 dark:text-amber-400">
                    Pending Topics
                  </td>
                  {filteredBatches.map((b) => (
                    <td
                      key={`pend-${b.id}`}
                      className="border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 font-mono tabular-nums text-amber-700 dark:text-amber-400"
                    >
                      {batchSummaries.get(b.id)?.pending ?? 0}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 text-[#2563EB] dark:text-blue-400">
                    Completion Percentage
                  </td>
                  {filteredBatches.map((b) => (
                    <td
                      key={`pct-${b.id}`}
                      className="border-r border-[#E2E8F0] dark:border-slate-700 py-2.5 px-4 font-mono tabular-nums text-[#2563EB] dark:text-blue-400"
                    >
                      {batchSummaries.get(b.id)?.percentage ?? 0}%
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Grid3x3 className="w-5 h-5" />}
            title="Matrix requires master topics and batches"
            description={
              topics.length === 0
                ? 'Add your aptitude topics in Manage Topics first, then create batches to populate the matrix.'
                : 'Create at least one batch or adjust your filters to view the consolidated tracking matrix.'
            }
          />
        )}
      </section>

      {/* Cell Editing Modal */}
      <Modal
        open={Boolean(editingCell)}
        title="Update Topic Completion"
        subtitle="Changes automatically sync with the dashboard, topic tracker, and reports."
        onClose={() => setEditingCell(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingCell(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="matrix-cell-form"
              disabled={savingCell}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {savingCell ? 'Saving...' : 'Save'}
            </button>
          </>
        }
      >
        {editingCell && (
          <form id="matrix-cell-form" onSubmit={(e) => void handleSaveCell(e)} className="space-y-4">
            {cellError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {cellError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
              <div>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Topic Name</span>
                <span className="font-medium text-[#0F172A] dark:text-slate-100">{editingCell.topic.name}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Batch Name</span>
                <span className="font-medium text-[#0F172A] dark:text-slate-100">
                  {editingCell.batch.name} ({editingCell.batch.batchCode})
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Training Centre</span>
                <span className="text-slate-800 dark:text-slate-200">{editingCell.centreName}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Trainer Name</span>
                <span className="text-slate-800 dark:text-slate-200">{editingCell.batch.trainerName}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={cellStatus}
                onChange={(e) => {
                  const next = e.target.value as CompletionStatus;
                  setCellStatus(next);
                  if (next === 'Completed' && !cellDate) setCellDate(getTodayIST());
                  if (next !== 'Completed') setCellDate('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Date (IST, {userSettings.dateFormat} display)
              </label>
              <input
                type="date"
                max={todayIST}
                disabled={cellStatus !== 'Completed'}
                value={cellDate}
                onChange={(e) => setCellDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-50"
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
