import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type BatchStatus, type CompletionStatus, type TopicCompletion, trainerCoversCentre } from '../types';
import { calcCompletionPercent, formatDisplayDate, getTodayIST, isFutureDateIST } from '../utils/dateUtils';
import { exportRowsToCSV, exportRowsToExcel, type ExportRow } from '../utils/exportUtils';
import { CompletionStatusLabel, ConfirmModal, EmptyState, Modal } from '../components/UI';

interface TopicTrackerPageProps {
  initialBatchId?: string | null;
  onConsumeInitialBatch?: () => void;
}

export function TopicTrackerPage({
  initialBatchId,
  onConsumeInitialBatch,
}: TopicTrackerPageProps = {}) {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    userSettings,
    isAdmin,
    getCentreById,
    getBatchById,
    getTopicById,
    upsertCompletion,
    bulkUpdateCompletions,
    deleteCompletion,
    pushToast,
  } = useTracker();

  // Search & Multi-filters
  const [searchQuery, setSearchQuery] = useState('');
  const [centreFilter, setCentreFilter] = useState('all');
  const [trainerFilter, setTrainerFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CompletionStatus>('all');
  const [batchStatusFilter, setBatchStatusFilter] = useState<'all' | BatchStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Pagination state
  const [pageSize, setPageSize] = useState<number>(userSettings.recordsPerPage ?? 25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Sync default recordsPerPage preference when loaded
  useEffect(() => {
    if (userSettings.recordsPerPage) {
      setPageSize(userSettings.recordsPerPage);
    }
  }, [userSettings.recordsPerPage]);

  // Apply deep-link batch filter when navigated from Dashboard
  useEffect(() => {
    if (initialBatchId) {
      setSearchQuery('');
      setCentreFilter('all');
      setTrainerFilter('all');
      setStatusFilter('all');
      setBatchStatusFilter('all');
      setDateFrom('');
      setDateTo('');
      setBatchFilter(initialBatchId);
      setCurrentPage(1);
      onConsumeInitialBatch?.();
    }
  }, [initialBatchId, onConsumeInitialBatch]);

  // Inline row editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<CompletionStatus>('Not Started');
  const [editDate, setEditDate] = useState('');
  const [savingInline, setSavingInline] = useState(false);

  // Add / Update Completion Record modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [formBatchId, setFormBatchId] = useState('');
  const [formTopicId, setFormTopicId] = useState('');
  const [formStatus, setFormStatus] = useState<CompletionStatus>('Completed');
  const [formDate, setFormDate] = useState(getTodayIST());
  const [formError, setFormError] = useState('');
  const [submittingForm, setSubmittingForm] = useState(false);

  // Bulk Update modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkBatchId, setBulkBatchId] = useState('');
  const [bulkSelectedTopics, setBulkSelectedTopics] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<CompletionStatus>('Completed');
  const [bulkDate, setBulkDate] = useState(getTodayIST());
  const [bulkError, setBulkError] = useState('');
  const [submittingBulk, setSubmittingBulk] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<TopicCompletion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const todayIST = getTodayIST();

  const clearFilters = () => {
    setSearchQuery('');
    setCentreFilter('all');
    setTrainerFilter('all');
    setBatchFilter('all');
    setStatusFilter('all');
    setBatchStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  const hasFilters =
    searchQuery !== '' ||
    centreFilter !== 'all' ||
    trainerFilter !== 'all' ||
    batchFilter !== 'all' ||
    statusFilter !== 'all' ||
    batchStatusFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '';

  const enrichedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return completions
      .map((rec) => {
        const batch = getBatchById(rec.batchId);
        const topic = getTopicById(rec.topicId);
        const centre = getCentreById(rec.trainingCentreId);
        return {
          rec,
          batch,
          topic,
          centre,
          topicName: topic?.name ?? 'Unknown Topic',
          topicSeq: topic?.sequenceNumber ?? 9999,
          batchName: batch?.name ?? 'Unknown Batch',
          batchCode: batch?.batchCode ?? '—',
          batchStatus: batch?.status ?? ('Active' as BatchStatus),
          trainerName: batch?.trainerName ?? '—',
          centreName: centre?.name ?? '—',
        };
      })
      .filter((item) => {
        if (!item.batch || !item.topic) return false;
        if (centreFilter !== 'all' && item.rec.trainingCentreId !== centreFilter) return false;
        if (trainerFilter !== 'all' && item.batch.trainerId !== trainerFilter) return false;
        if (batchFilter !== 'all' && item.rec.batchId !== batchFilter) return false;
        if (statusFilter !== 'all' && item.rec.status !== statusFilter) return false;
        if (batchStatusFilter !== 'all' && item.batchStatus !== batchStatusFilter) return false;
        if (dateFrom && (!item.rec.completionDate || item.rec.completionDate < dateFrom)) return false;
        if (dateTo && (!item.rec.completionDate || item.rec.completionDate > dateTo)) return false;
        if (q) {
          const hay = `${item.topicName} ${item.batchName} ${item.batchCode} ${item.trainerName} ${item.centreName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const bCmp = a.batchName.localeCompare(b.batchName);
        if (bCmp !== 0) return bCmp;
        return a.topicSeq - b.topicSeq;
      });
  }, [
    completions,
    getBatchById,
    getTopicById,
    getCentreById,
    centreFilter,
    trainerFilter,
    batchFilter,
    statusFilter,
    batchStatusFilter,
    dateFrom,
    dateTo,
    searchQuery,
  ]);

  // Reset pagination when filter result count changes
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchQuery,
    centreFilter,
    trainerFilter,
    batchFilter,
    statusFilter,
    batchStatusFilter,
    dateFrom,
    dateTo,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(enrichedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = useMemo(
    () => enrichedRows.slice(startIdx, startIdx + pageSize),
    [enrichedRows, startIdx, pageSize]
  );

  // Quick live summary counts for the filtered view
  const filteredSummary = useMemo(() => {
    const total = enrichedRows.length;
    const completed = enrichedRows.filter((r) => r.rec.status === 'Completed').length;
    const inProgress = enrichedRows.filter((r) => r.rec.status === 'In Progress').length;
    const notStarted = enrichedRows.filter((r) => r.rec.status === 'Not Started').length;
    return {
      total,
      completed,
      inProgress,
      notStarted,
      percentage: calcCompletionPercent(completed, total),
    };
  }, [enrichedRows]);

  const selectedFormBatch = useMemo(() => getBatchById(formBatchId), [getBatchById, formBatchId]);
  const selectedFormCentre = selectedFormBatch ? getCentreById(selectedFormBatch.trainingCentreId) : undefined;

  const topicsForSelectedFormBatch = useMemo(() => {
    if (!formBatchId) return [];
    const assignedTopicIds = new Set(completions.filter((c) => c.batchId === formBatchId).map((c) => c.topicId));
    const assigned = topics.filter((t) => assignedTopicIds.has(t.id));
    const unassignedActive = topics.filter((t) => !assignedTopicIds.has(t.id) && t.status === 'Active');
    return { assigned, unassignedActive };
  }, [formBatchId, completions, topics]);

  const openAddModal = () => {
    const presetBatch =
      batchFilter !== 'all'
        ? batches.find((b) => b.id === batchFilter && (isAdmin || b.status !== 'Archived'))
        : undefined;
    const defaultBatch = presetBatch ?? batches.find((b) => b.status === 'Active') ?? batches[0];
    setFormBatchId(defaultBatch?.id ?? '');
    setFormTopicId('');
    setFormStatus('Completed');
    setFormDate(getTodayIST());
    setFormError('');
    setAddModalOpen(true);
  };

  const handleFormBatchChange = (batchId: string) => {
    setFormBatchId(batchId);
    setFormTopicId('');
    setFormError('');
  };

  const handleFormTopicChange = (topicId: string) => {
    setFormTopicId(topicId);
    setFormError('');
    const existing = completions.find((c) => c.batchId === formBatchId && c.topicId === topicId);
    if (existing) {
      setFormStatus(existing.status);
      setFormDate(existing.completionDate || (existing.status === 'Completed' ? getTodayIST() : ''));
    } else {
      setFormStatus('Completed');
      setFormDate(getTodayIST());
    }
  };

  const handleFormStatusChange = (nextStatus: CompletionStatus) => {
    setFormStatus(nextStatus);
    if (nextStatus === 'Completed' && !formDate) {
      setFormDate(getTodayIST());
    } else if (nextStatus !== 'Completed') {
      setFormDate('');
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formBatchId) {
      setFormError('Please select a batch.');
      return;
    }
    if (!formTopicId) {
      setFormError('Please select an aptitude topic.');
      return;
    }
    if (formStatus === 'Completed' && formDate && isFutureDateIST(formDate)) {
      setFormError('Completion date cannot be in the future (IST).');
      return;
    }
    setSubmittingForm(true);
    try {
      await upsertCompletion({
        batchId: formBatchId,
        topicId: formTopicId,
        status: formStatus,
        completionDate: formStatus === 'Completed' ? formDate || getTodayIST() : '',
      });
      setAddModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setSubmittingForm(false);
    }
  };

  // Inline Edit handlers
  const startInlineEdit = (rec: TopicCompletion) => {
    setEditingId(rec.id);
    setEditStatus(rec.status);
    setEditDate(rec.completionDate || (rec.status === 'Completed' ? getTodayIST() : ''));
  };

  const cancelInlineEdit = () => {
    setEditingId(null);
  };

  const saveInlineEdit = async (rec: TopicCompletion) => {
    if (editStatus === 'Completed' && editDate && isFutureDateIST(editDate)) {
      pushToast('error', 'Invalid Date', 'Future completion dates are not allowed (IST).');
      return;
    }
    setSavingInline(true);
    try {
      await upsertCompletion({
        batchId: rec.batchId,
        topicId: rec.topicId,
        status: editStatus,
        completionDate: editStatus === 'Completed' ? editDate || getTodayIST() : '',
      });
      setEditingId(null);
    } catch (err) {
      pushToast('error', 'Update Failed', err instanceof Error ? err.message : 'Unable to update topic.');
    } finally {
      setSavingInline(false);
    }
  };

  // Bulk Update handlers
  const openBulkModal = () => {
    const presetBatch =
      batchFilter !== 'all'
        ? batches.find((b) => b.id === batchFilter && (isAdmin || b.status !== 'Archived'))
        : undefined;
    const defaultBatch = presetBatch ?? batches.find((b) => b.status === 'Active') ?? batches[0];
    setBulkBatchId(defaultBatch?.id ?? '');
    setBulkSelectedTopics([]);
    setBulkStatus('Completed');
    setBulkDate(getTodayIST());
    setBulkError('');
    setBulkModalOpen(true);
  };

  const bulkBatchTopics = useMemo(() => {
    if (!bulkBatchId) return [];
    const batchRecs = completions.filter((c) => c.batchId === bulkBatchId);
    const recMap = new Map(batchRecs.map((r) => [r.topicId, r]));
    return topics
      .filter((t) => recMap.has(t.id) || t.status === 'Active')
      .map((t) => ({
        topic: t,
        currentStatus: recMap.get(t.id)?.status ?? 'Not Started',
        currentDate: recMap.get(t.id)?.completionDate ?? '',
      }));
  }, [bulkBatchId, completions, topics]);

  const toggleBulkTopic = (topicId: string) => {
    setBulkSelectedTopics((prev) =>
      prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId]
    );
  };

  const handleSubmitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError('');
    if (!bulkBatchId) {
      setBulkError('Please select a batch.');
      return;
    }
    if (bulkSelectedTopics.length === 0) {
      setBulkError('Select at least one aptitude topic to update.');
      return;
    }
    if (bulkStatus === 'Completed' && bulkDate && isFutureDateIST(bulkDate)) {
      setBulkError('Completion date cannot be in the future (IST).');
      return;
    }

    setSubmittingBulk(true);
    try {
      await bulkUpdateCompletions({
        batchId: bulkBatchId,
        topicIds: bulkSelectedTopics,
        status: bulkStatus,
        completionDate: bulkStatus === 'Completed' ? bulkDate || getTodayIST() : '',
      });
      setBulkModalOpen(false);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setSubmittingBulk(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCompletion(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      pushToast('error', 'Delete Failed', err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setDeleting(false);
    }
  };

  const buildExportRows = (): ExportRow[] =>
    enrichedRows.map((item, idx) => ({
      'Serial Number': idx + 1,
      'Training Centre': item.centreName,
      'Trainer Name': item.trainerName,
      'Batch Name': item.batchName,
      'Batch ID': item.batchCode,
      'Aptitude Topic': item.topicName,
      'Completion Date': formatDisplayDate(item.rec.completionDate, userSettings.dateFormat),
      'Completion Status': item.rec.status,
    }));

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (centreFilter !== 'all') parts.push(`Centre: ${getCentreById(centreFilter)?.name ?? ''}`);
    if (trainerFilter !== 'all') {
      const tr = trainers.find((t) => t.id === trainerFilter);
      if (tr) parts.push(`Trainer: ${tr.name}`);
    }
    if (batchFilter !== 'all') {
      const bt = getBatchById(batchFilter);
      if (bt) parts.push(`Batch: ${bt.name}`);
    }
    if (statusFilter !== 'all') parts.push(`Status: ${statusFilter}`);
    if (batchStatusFilter !== 'all') parts.push(`Batch Status: ${batchStatusFilter}`);
    if (dateFrom || dateTo) parts.push(`Dates: ${dateFrom || 'Start'} to ${dateTo || 'Today'}`);
    if (searchQuery.trim()) parts.push(`Search: "${searchQuery.trim()}"`);
    return parts.length > 0 ? parts.join(' | ') : 'All Records (No Filters Applied)';
  }, [
    centreFilter,
    trainerFilter,
    batchFilter,
    statusFilter,
    batchStatusFilter,
    dateFrom,
    dateTo,
    searchQuery,
    getCentreById,
    getBatchById,
    trainers,
  ]);

  const handleExportExcel = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      pushToast('info', 'Nothing to Export', 'No matching topic completion records found.');
      return;
    }
    exportRowsToExcel(rows, `Aptitude_Topic_Tracker_${todayIST}.xlsx`, 'Topic Tracker', {
      reportTitle: 'Aptitude Topic Tracker Export',
      centreScope: centreFilter === 'all' ? 'All Training Centres' : (getCentreById(centreFilter)?.name ?? 'All'),
      appliedFilters: activeFilterSummary,
      generatedDate: formatDisplayDate(todayIST, userSettings.dateFormat),
      summary: filteredSummary,
    });
  };

  const handleExportCSV = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      pushToast('info', 'Nothing to Export', 'No matching topic completion records found.');
      return;
    }
    exportRowsToCSV(rows, `Aptitude_Topic_Tracker_${todayIST}.csv`);
  };

  const activeBatchObject = batchFilter !== 'all' ? getBatchById(batchFilter) : undefined;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Aptitude Topic Tracker
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track and update individual topic completion status and IST dates across all batches.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={openAddModal}
            disabled={batches.length === 0 || topics.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Update Topic Progress
          </button>
          <button
            type="button"
            onClick={openBulkModal}
            disabled={batches.length === 0 || topics.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            <CheckSquare className="w-4 h-4 text-[#0D9488] dark:text-teal-400" />
            Bulk Update
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Search & Filter Panel */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topic name, batch name, batch ID, trainer, or centre..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
          <select
            aria-label="Filter by training centre"
            value={centreFilter}
            onChange={(e) => {
              setCentreFilter(e.target.value);
              setBatchFilter('all');
            }}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Centres</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by trainer"
            value={trainerFilter}
            onChange={(e) => setTrainerFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Trainers</option>
            {trainers
              .filter((t) => centreFilter === 'all' || trainerCoversCentre(t, centreFilter))
              .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
          </select>

          <select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Batches</option>
            {batches
              .filter((b) => centreFilter === 'all' || b.trainingCentreId === centreFilter)
              .map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.batchCode})</option>
              ))}
          </select>

          <select
            aria-label="Filter by completion status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CompletionStatus)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Statuses</option>
            <option value="Completed">Completed</option>
            <option value="In Progress">In Progress</option>
            <option value="Not Started">Not Started</option>
          </select>

          <select
            aria-label="Filter by batch status"
            value={batchStatusFilter}
            onChange={(e) => setBatchStatusFilter(e.target.value as 'all' | BatchStatus)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Batch Statuses</option>
            <option value="Active">Active Batches</option>
            <option value="Completed">Completed Batches</option>
            <option value="Archived">Archived Batches</option>
          </select>

          <input
            type="date"
            aria-label="Completion date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />

          <input
            type="date"
            aria-label="Completion date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </div>

        {/* Contextual batch strip when deep-linked or filtered to a single batch */}
        {activeBatchObject && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-[#0F172A] dark:text-slate-100">{activeBatchObject.name}</span>
              <span className="font-mono text-slate-400">({activeBatchObject.batchCode})</span>
              <span>·</span>
              <span>{getCentreById(activeBatchObject.trainingCentreId)?.name ?? '—'}</span>
              <span>·</span>
              <span>{activeBatchObject.trainerName}</span>
            </div>
            <div className="flex items-center gap-3 tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                {filteredSummary.completed} Completed
              </span>
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                {filteredSummary.inProgress} In Progress
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {filteredSummary.notStarted} Not Started
              </span>
              <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                {filteredSummary.percentage}%
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Tracker Table */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-4 flex-wrap tabular-nums">
            <span>
              Showing{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {enrichedRows.length === 0 ? 0 : startIdx + 1}–{Math.min(startIdx + pageSize, enrichedRows.length)}
              </strong>{' '}
              of <strong className="text-slate-900 dark:text-slate-100">{enrichedRows.length}</strong> record(s)
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">|</span>
            <span className="hidden sm:inline">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">{filteredSummary.completed}</span> completed ·{' '}
              <span className="text-amber-700 dark:text-amber-400 font-medium">{filteredSummary.inProgress}</span> in progress ·{' '}
              <span className="text-slate-600 dark:text-slate-300 font-medium">{filteredSummary.notStarted}</span> not started
            </span>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                aria-label="Records per page"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200 tabular-nums"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
            <span className="hidden md:inline text-slate-400">IST ({userSettings.dateFormat})</span>
          </div>
        </div>

        {paginatedRows.length > 0 ? (
          <>
            <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 w-14 text-right">S.No</th>
                    <th className="py-3 px-4 min-w-[210px]">Aptitude Topic</th>
                    <th className="py-3 px-4 min-w-[165px]">Batch Name</th>
                    <th className="py-3 px-4 whitespace-nowrap">Batch ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trainer</th>
                    <th className="py-3 px-4 whitespace-nowrap">Training Centre</th>
                    <th className="py-3 px-4 whitespace-nowrap">Completion Date</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {paginatedRows.map((item, idx) => {
                    const isEditing = editingId === item.rec.id;
                    const isLockedForTrainer = !isAdmin && item.batchStatus === 'Archived';
                    return (
                      <tr
                        key={item.rec.id}
                        className="odd:bg-white even:bg-slate-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/20 hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-400 tabular-nums">
                          {startIdx + idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#0F172A] dark:text-slate-100">
                          {item.topicName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{item.batchName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {item.batchCode}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.trainerName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.centreName}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {isEditing ? (
                            <input
                              type="date"
                              max={todayIST}
                              disabled={editStatus !== 'Completed'}
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-40"
                            />
                          ) : (
                            formatDisplayDate(item.rec.completionDate, userSettings.dateFormat)
                          )}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isEditing ? (
                            <select
                              value={editStatus}
                              onChange={(e) => {
                                const next = e.target.value as CompletionStatus;
                                setEditStatus(next);
                                if (next === 'Completed' && !editDate) setEditDate(getTodayIST());
                                if (next !== 'Completed') setEditDate('');
                              }}
                              className="h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                            >
                              <option value="Not Started">Not Started</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Completed">Completed</option>
                            </select>
                          ) : (
                            <CompletionStatusLabel status={item.rec.status} />
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingInline}
                                onClick={() => void saveInlineEdit(item.rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                disabled={savingInline}
                                onClick={cancelInlineEdit}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isLockedForTrainer}
                                onClick={() => startInlineEdit(item.rec)}
                                title={isLockedForTrainer ? 'Archived batch locked for trainers' : 'Edit status & date'}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium disabled:opacity-40 cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(item.rec)}
                                  title="Delete record"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-900">
                <span className="tabular-nums">
                  Page <strong className="text-slate-900 dark:text-slate-100">{safePage}</strong> of{' '}
                  <strong className="text-slate-900 dark:text-slate-100">{totalPages}</strong>
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            icon={<Layers className="w-5 h-5" />}
            title={completions.length === 0 ? 'No topic completion records yet' : 'No matching records'}
            description={
              completions.length === 0
                ? 'Add master aptitude topics and create a batch to automatically generate topic assignments.'
                : 'Adjust or reset your active filters to view matching topic assignments.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  Reset Filters
                </button>
              ) : undefined
            }
          />
        )}
      </section>

      {/* Update Topic Progress Modal */}
      <Modal
        open={addModalOpen}
        title="Update Topic Progress"
        subtitle="Select a batch to automatically load its training centre, assigned trainer, and assigned topics."
        onClose={() => setAddModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-completion-form"
              disabled={submittingForm}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {submittingForm ? 'Saving...' : 'Save Progress'}
            </button>
          </>
        }
      >
        <form id="add-completion-form" onSubmit={(e) => void handleSubmitForm(e)} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Batch *
            </label>
            <select
              required
              value={formBatchId}
              onChange={(e) => handleFormBatchChange(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">Select a batch</option>
              {batches
                .filter((b) => isAdmin || b.status !== 'Archived')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.batchCode})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Training Centre
              </label>
              <input
                type="text"
                readOnly
                value={selectedFormCentre?.name ?? '—'}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-700 dark:text-slate-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Assigned Trainer
              </label>
              <input
                type="text"
                readOnly
                value={selectedFormBatch?.trainerName ?? '—'}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-700 dark:text-slate-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Aptitude Topic *
            </label>
            <select
              required
              value={formTopicId}
              onChange={(e) => handleFormTopicChange(e.target.value)}
              disabled={!formBatchId}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              <option value="">Select an aptitude topic</option>
              {!Array.isArray(topicsForSelectedFormBatch) && topicsForSelectedFormBatch.assigned.length > 0 && (
                <optgroup label="Assigned Topics (Updates existing record)">
                  {topicsForSelectedFormBatch.assigned.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.sequenceNumber}. {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {!Array.isArray(topicsForSelectedFormBatch) && topicsForSelectedFormBatch.unassignedActive.length > 0 && (
                <optgroup label="Unassigned Active Master Topics">
                  {topicsForSelectedFormBatch.unassignedActive.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.sequenceNumber}. {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Status *
              </label>
              <select
                value={formStatus}
                onChange={(e) => handleFormStatusChange(e.target.value as CompletionStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Date (IST, max today)
              </label>
              <input
                type="date"
                max={todayIST}
                disabled={formStatus !== 'Completed'}
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-50"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Marking a topic as Completed automatically sets today&apos;s Indian Standard Time date ({formatDisplayDate(todayIST, userSettings.dateFormat)}). You may select an earlier date to record previously completed topics.
          </p>
        </form>
      </Modal>

      {/* Bulk Update Modal */}
      <Modal
        open={bulkModalOpen}
        title="Bulk Update Batch Topics"
        subtitle="Mark multiple aptitude topics belonging to the same batch together."
        onClose={() => setBulkModalOpen(false)}
        maxWidth="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="bulk-update-form"
              disabled={submittingBulk || bulkSelectedTopics.length === 0}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {submittingBulk ? 'Updating...' : `Update ${bulkSelectedTopics.length} Topic(s)`}
            </button>
          </>
        }
      >
        <form id="bulk-update-form" onSubmit={(e) => void handleSubmitBulk(e)} className="space-y-4">
          {bulkError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {bulkError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target Batch *
            </label>
            <select
              value={bulkBatchId}
              onChange={(e) => {
                setBulkBatchId(e.target.value);
                setBulkSelectedTopics([]);
              }}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">Select a batch</option>
              {batches
                .filter((b) => isAdmin || b.status !== 'Archived')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.batchCode}) — {getCentreById(b.trainingCentreId)?.name ?? ''}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                New Status *
              </label>
              <select
                value={bulkStatus}
                onChange={(e) => {
                  const next = e.target.value as CompletionStatus;
                  setBulkStatus(next);
                  if (next === 'Completed' && !bulkDate) setBulkDate(getTodayIST());
                  if (next !== 'Completed') setBulkDate('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Completed">Completed</option>
                <option value="In Progress">In Progress</option>
                <option value="Not Started">Not Started</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Date (IST)
              </label>
              <input
                type="date"
                max={todayIST}
                disabled={bulkStatus !== 'Completed'}
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-50"
              />
            </div>
          </div>

          {bulkBatchId && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Select Topics ({bulkSelectedTopics.length} selected)
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setBulkSelectedTopics(
                        bulkBatchTopics.filter((x) => x.currentStatus !== 'Completed').map((x) => x.topic.id)
                      )
                    }
                    className="text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Select Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkSelectedTopics(bulkBatchTopics.map((x) => x.topic.id))}
                    className="text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkSelectedTopics([])}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                {bulkBatchTopics.map(({ topic, currentStatus }) => {
                  const checked = bulkSelectedTopics.includes(topic.id);
                  return (
                    <label
                      key={topic.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBulkTopic(topic.id)}
                          className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                        />
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {topic.sequenceNumber}.
                        </span>
                        <span className="truncate text-slate-900 dark:text-slate-100">{topic.name}</span>
                      </span>
                      <CompletionStatusLabel status={currentStatus} />
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Topic Assignment Record"
        message="Are you sure you want to delete this topic assignment record? This action removes the topic tracking cell for this batch."
        confirmLabel="Delete Record"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
