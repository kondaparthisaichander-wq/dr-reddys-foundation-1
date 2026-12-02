import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import type { BatchStatus, CompletionStatus } from '../types';
import {
  calcCompletionPercent,
  formatDisplayDate,
  getTodayIST,
  isFutureDateIST,
  parseSpreadsheetDate,
} from '../utils/dateUtils';
import {
  downloadBlankImportTemplate,
  exportMatrixToExcel,
  exportRowsToCSV,
  exportRowsToExcel,
  exportRowsToPDF,
  type ExportRow,
} from '../utils/exportUtils';
import { CompletionStatusLabel, EmptyState } from '../components/UI';

type ReportType =
  | 'centre_wise'
  | 'trainer_wise'
  | 'batch_progress'
  | 'consolidated_matrix'
  | 'topic_wise'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'pending'
  | 'completed';

const REPORT_OPTIONS: { id: ReportType; label: string; description: string }[] = [
  { id: 'centre_wise', label: 'Centre-wise Aptitude Training Report', description: 'All records grouped and filtered by training centre.' },
  { id: 'trainer_wise', label: 'Trainer-wise Aptitude Training Report', description: 'Delivery performance sorted by trainer.' },
  { id: 'batch_progress', label: 'Individual Batch Progress Report', description: 'Detailed topic completion breakdown for batches.' },
  { id: 'consolidated_matrix', label: 'Consolidated Batch-wise Topic Tracker', description: 'Excel-style matrix export across all matching batches and topics.' },
  { id: 'topic_wise', label: 'Topic-wise Completion Report', description: 'Completion breakdown sorted by master topic sequence.' },
  { id: 'daily', label: 'Daily Topic Completion Report', description: 'Topics completed on a specific date (defaults to today IST).' },
  { id: 'weekly', label: 'Weekly Training Activity Report', description: 'Topics completed within the last 7 days (IST).' },
  { id: 'monthly', label: 'Monthly Training Activity Report', description: 'Topics completed in the current calendar month (IST).' },
  { id: 'pending', label: 'Pending Topics Report', description: 'All Not Started and In Progress topic assignments.' },
  { id: 'completed', label: 'Completed Topics Report', description: 'All delivered topics with verified completion dates.' },
];

interface ColumnMapping {
  centreName: string;
  trainerName: string;
  batchName: string;
  batchCode: string;
  topicName: string;
  status: string;
  completionDate: string;
}

interface ParsedImportRow {
  rowNum: number;
  centreName: string;
  trainerName: string;
  batchName: string;
  batchCode: string;
  topicName: string;
  status: CompletionStatus;
  completionDate: string;
  errors: string[];
  isDuplicateInFile: boolean;
  existingConflict?: {
    currentStatus: CompletionStatus;
    currentDate: string;
  };
}

function getPastDateIST(daysAgo: number): string {
  const today = new Date(`${getTodayIST()}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() - daysAgo);
  return today.toISOString().slice(0, 10);
}

function normalizeStatus(raw: string): CompletionStatus | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'not started' || s === 'pending' || s === 'no') return 'Not Started';
  if (s === 'in progress' || s === 'ongoing' || s === 'started') return 'In Progress';
  if (s === 'completed' || s === 'done' || s === 'yes' || s === 'complete') return 'Completed';
  return null;
}

export function ReportsPage() {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    userSettings,
    globalSettings,
    getCentreById,
    getBatchById,
    getTopicById,
    importHistoricalRecords,
    pushToast,
  } = useTracker();

  const [activeTab, setActiveTab] = useState<'reports' | 'import'>('reports');

  // Report controls
  const [reportType, setReportType] = useState<ReportType>('centre_wise');
  const [downloadScope, setDownloadScope] = useState<'filtered' | 'all'>('filtered');
  const [centreFilter, setCentreFilter] = useState('all');
  const [trainerFilter, setTrainerFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CompletionStatus>('all');
  const [batchStatusFilter, setBatchStatusFilter] = useState<'all' | BatchStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Excel Import Wizard state (Steps 1–8)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetHeaders, setSheetHeaders] = useState<string[]>([]);
  const [rawSheetRows, setRawSheetRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    centreName: '',
    trainerName: '',
    batchName: '',
    batchCode: '',
    topicName: '',
    status: '',
    completionDate: '',
  });
  const [overwriteRowNums, setOverwriteRowNums] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    created: number;
    updated: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const todayIST = getTodayIST();

  const clearReportFilters = () => {
    setCentreFilter('all');
    setTrainerFilter('all');
    setBatchFilter('all');
    setStatusFilter('all');
    setBatchStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  // Build normalized rows for report display & export
  const allNormalizedRows = useMemo(() => {
    return completions
      .map((rec) => {
        const batch = getBatchById(rec.batchId);
        const topic = getTopicById(rec.topicId);
        const centre = getCentreById(rec.trainingCentreId);
        return {
          rec,
          batch,
          topic,
          centreName: centre?.name ?? '—',
          trainerName: batch?.trainerName ?? '—',
          trainerId: batch?.trainerId ?? '',
          batchName: batch?.name ?? '—',
          batchCode: batch?.batchCode ?? '—',
          batchStatus: batch?.status ?? ('Active' as BatchStatus),
          topicName: topic?.name ?? '—',
          topicSeq: topic?.sequenceNumber ?? 9999,
        };
      })
      .filter((r) => Boolean(r.batch && r.topic));
  }, [completions, getBatchById, getTopicById, getCentreById]);

  const filteredReportRows = useMemo(() => {
    const weekAgo = getPastDateIST(6);
    const monthStart = `${todayIST.slice(0, 7)}-01`;

    const list = allNormalizedRows.filter((item) => {
      if (centreFilter !== 'all' && item.rec.trainingCentreId !== centreFilter) return false;
      if (trainerFilter !== 'all' && item.trainerId !== trainerFilter) return false;
      if (batchFilter !== 'all' && item.rec.batchId !== batchFilter) return false;
      if (statusFilter !== 'all' && item.rec.status !== statusFilter) return false;
      if (batchStatusFilter !== 'all' && item.batchStatus !== batchStatusFilter) return false;

      // Report-type specific constraints
      if (reportType === 'pending' && item.rec.status === 'Completed') return false;
      if (reportType === 'completed' && item.rec.status !== 'Completed') return false;
      if (reportType === 'daily') {
        const targetDate = dateFrom || todayIST;
        if (item.rec.status !== 'Completed' || item.rec.completionDate !== targetDate) return false;
      } else if (reportType === 'weekly') {
        const start = dateFrom || weekAgo;
        const end = dateTo || todayIST;
        if (!item.rec.completionDate || item.rec.completionDate < start || item.rec.completionDate > end) return false;
      } else if (reportType === 'monthly') {
        const start = dateFrom || monthStart;
        const end = dateTo || todayIST;
        if (!item.rec.completionDate || item.rec.completionDate < start || item.rec.completionDate > end) return false;
      } else {
        if (dateFrom && (!item.rec.completionDate || item.rec.completionDate < dateFrom)) return false;
        if (dateTo && (!item.rec.completionDate || item.rec.completionDate > dateTo)) return false;
      }

      return true;
    });

    // Sort appropriately for selected report type
    return [...list].sort((a, b) => {
      if (reportType === 'trainer_wise') {
        return a.trainerName.localeCompare(b.trainerName) || a.batchName.localeCompare(b.batchName) || a.topicSeq - b.topicSeq;
      }
      if (reportType === 'topic_wise') {
        return a.topicSeq - b.topicSeq || a.centreName.localeCompare(b.centreName) || a.batchName.localeCompare(b.batchName);
      }
      if (reportType === 'batch_progress') {
        return a.batchName.localeCompare(b.batchName) || a.topicSeq - b.topicSeq;
      }
      return a.centreName.localeCompare(b.centreName) || a.batchName.localeCompare(b.batchName) || a.topicSeq - b.topicSeq;
    });
  }, [
    allNormalizedRows,
    centreFilter,
    trainerFilter,
    batchFilter,
    statusFilter,
    batchStatusFilter,
    reportType,
    dateFrom,
    dateTo,
    todayIST,
  ]);

  const activeReportMeta = REPORT_OPTIONS.find((r) => r.id === reportType) ?? REPORT_OPTIONS[0];

  const getRowsForDownload = (): ExportRow[] => {
    const source = downloadScope === 'all' ? allNormalizedRows : filteredReportRows;
    return source.map((item, idx) => ({
      'Serial Number': idx + 1,
      'Training Centre': item.centreName,
      'Trainer Name': item.trainerName,
      'Batch Name': item.batchName,
      'Batch ID': item.batchCode,
      'Aptitude Topic': item.topicName,
      'Completion Date': formatDisplayDate(item.rec.completionDate, userSettings.dateFormat),
      'Completion Status': item.rec.status,
    }));
  };

  const handleDownloadExcel = () => {
    if (reportType === 'consolidated_matrix') {
      const targetBatches =
        downloadScope === 'all'
          ? batches
          : batches.filter((b) => {
              if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
              if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
              if (batchFilter !== 'all' && b.id !== batchFilter) return false;
              if (batchStatusFilter !== 'all' && b.status !== batchStatusFilter) return false;
              return true;
            });
      const sortedTopics = [...topics].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      if (targetBatches.length === 0 || sortedTopics.length === 0) {
        pushToast('info', 'Nothing to Export', 'No topics or batches match the current selection.');
        return;
      }
      const compMap = new Map(completions.map((c) => [`${c.batchId}__${c.topicId}`, c]));
      const headers = [
        'Aptitude Topic',
        ...targetBatches.map((b) => `${b.name} (${b.batchCode}) - ${getCentreById(b.trainingCentreId)?.name ?? ''}`),
      ];
      const rows = sortedTopics.map((t) => [
        `${t.sequenceNumber}. ${t.name}`,
        ...targetBatches.map((b) => {
          const rec = compMap.get(`${b.id}__${t.id}`);
          if (!rec) return 'Not Assigned';
          return rec.status === 'Completed'
            ? `Completed (${formatDisplayDate(rec.completionDate, userSettings.dateFormat)})`
            : rec.status;
        }),
      ]);
      exportMatrixToExcel(headers, rows, `Consolidated_Batch_Topic_Tracker_${todayIST}.xlsx`);
      return;
    }

    const rows = getRowsForDownload();
    if (rows.length === 0) {
      pushToast('info', 'No Records', 'No records match the selected report criteria.');
      return;
    }
    exportRowsToExcel(rows, `${reportType}_report_${todayIST}.xlsx`, activeReportMeta.label);
  };

  const handleDownloadCSV = () => {
    const rows = getRowsForDownload();
    if (rows.length === 0) {
      pushToast('info', 'No Records', 'No records match the selected report criteria.');
      return;
    }
    exportRowsToCSV(rows, `${reportType}_report_${todayIST}.csv`);
  };

  const handleDownloadPDF = () => {
    const rows = getRowsForDownload();
    if (rows.length === 0) {
      pushToast('info', 'No Records', 'No records match the selected report criteria.');
      return;
    }
    const subtitle = `${globalSettings.appTitle} · Generated on ${formatDisplayDate(todayIST, userSettings.dateFormat)} (IST) · ${rows.length} record(s)`;
    exportRowsToPDF(rows, activeReportMeta.label, subtitle, `${reportType}_report_${todayIST}.pdf`);
  };

  const reportSummaryStats = useMemo(() => {
    const total = filteredReportRows.length;
    const completed = filteredReportRows.filter((r) => r.rec.status === 'Completed').length;
    const inProgress = filteredReportRows.filter((r) => r.rec.status === 'In Progress').length;
    const notStarted = total - completed - inProgress;
    return {
      total,
      completed,
      inProgress,
      notStarted,
      pct: calcCompletionPercent(completed, total),
    };
  }, [filteredReportRows]);

  // ---------------------------------------------------------------------------
  // Excel Historical Import Handlers
  // ---------------------------------------------------------------------------
  const loadWorksheet = (wb: XLSX.WorkBook, sheetName: string) => {
    const ws = wb.Sheets[sheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    const headers = jsonRows.length > 0 ? Object.keys(jsonRows[0]) : [];
    setSelectedSheet(sheetName);
    setSheetHeaders(headers);
    setRawSheetRows(jsonRows);
    setOverwriteRowNums(new Set());
    setImportSummary(null);

    const findHeader = (regex: RegExp) => headers.find((h) => regex.test(h)) ?? '';
    setMapping({
      centreName: findHeader(/centre|center|city|location/i),
      trainerName: findHeader(/trainer|faculty|instructor/i),
      batchName: findHeader(/batch\s*name|batch$/i),
      batchCode: findHeader(/batch\s*id|batch\s*code|code/i),
      topicName: findHeader(/topic|aptitude/i),
      status: findHeader(/status|state/i),
      completionDate: findHeader(/date|completed/i),
    });
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      setWorkbook(wb);
      setFileName(file.name);
      setSheetNames(wb.SheetNames);
      if (wb.SheetNames.length > 0) {
        loadWorksheet(wb, wb.SheetNames[0]);
      }
    } catch (err) {
      pushToast('error', 'Unable to Read File', err instanceof Error ? err.message : 'Invalid Excel file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Validate rows, detect duplicates in file, and detect conflicts with existing Firestore/local records
  const parsedImportRows: ParsedImportRow[] = useMemo(() => {
    if (rawSheetRows.length === 0) return [];
    const batchByCode = new Map(batches.map((b) => [b.batchCode.toLowerCase(), b]));
    const batchByName = new Map(batches.map((b) => [b.name.toLowerCase(), b]));
    const topicByName = new Map(topics.map((t) => [t.name.toLowerCase(), t]));
    const existingRecMap = new Map(completions.map((c) => [`${c.batchId}__${c.topicId}`, c]));
    const seenKeys = new Set<string>();

    return rawSheetRows.map((raw, idx) => {
      const rowNum = idx + 2; // Excel row number assuming header row 1
      const centreName = mapping.centreName ? String(raw[mapping.centreName] ?? '').trim() : '';
      const trainerName = mapping.trainerName ? String(raw[mapping.trainerName] ?? '').trim() : '';
      const batchName = mapping.batchName ? String(raw[mapping.batchName] ?? '').trim() : '';
      const batchCode = mapping.batchCode ? String(raw[mapping.batchCode] ?? '').trim() : '';
      const topicName = mapping.topicName ? String(raw[mapping.topicName] ?? '').trim() : '';
      const rawStatus = mapping.status ? String(raw[mapping.status] ?? '').trim() : 'Not Started';
      const rawDate = mapping.completionDate ? raw[mapping.completionDate] : '';

      const errors: string[] = [];
      if (!centreName) errors.push('Missing Training Centre');
      if (!trainerName) errors.push('Missing Trainer Name');
      if (!batchName && !batchCode) errors.push('Missing Batch Name/ID');
      if (!topicName) errors.push('Missing Aptitude Topic');

      const parsedStatus = normalizeStatus(rawStatus);
      if (!parsedStatus) errors.push(`Invalid status "${rawStatus}"`);

      const parsedDate = parseSpreadsheetDate(rawDate);
      if (rawDate !== '' && rawDate !== null && rawDate !== undefined && !parsedDate) {
        errors.push(`Unrecognized date "${String(rawDate)}"`);
      }
      if (parsedDate && isFutureDateIST(parsedDate)) {
        errors.push(`Future date "${parsedDate}" is not allowed`);
      }

      const fileKey = `${(batchCode || batchName).toLowerCase()}__${topicName.toLowerCase()}`;
      const isDuplicateInFile = Boolean(topicName && (batchCode || batchName) && seenKeys.has(fileKey));
      if (topicName && (batchCode || batchName)) seenKeys.add(fileKey);
      if (isDuplicateInFile) errors.push('Duplicate topic-batch row in spreadsheet');

      // Check conflict against existing stored records
      let existingConflict: ParsedImportRow['existingConflict'];
      const matchedBatch =
        (batchCode && batchByCode.get(batchCode.toLowerCase())) ||
        (batchName && batchByName.get(batchName.toLowerCase()));
      const matchedTopic = topicName ? topicByName.get(topicName.toLowerCase()) : undefined;
      if (matchedBatch && matchedTopic) {
        const existingRec = existingRecMap.get(`${matchedBatch.id}__${matchedTopic.id}`);
        if (existingRec) {
          existingConflict = {
            currentStatus: existingRec.status,
            currentDate: existingRec.completionDate,
          };
        }
      }

      return {
        rowNum,
        centreName,
        trainerName,
        batchName: batchName || batchCode,
        batchCode: batchCode || batchName,
        topicName,
        status: parsedStatus ?? 'Not Started',
        completionDate: parsedDate,
        errors,
        isDuplicateInFile,
        existingConflict,
      };
    });
  }, [rawSheetRows, mapping, batches, topics, completions]);

  const importStats = useMemo(() => {
    const valid = parsedImportRows.filter((r) => r.errors.length === 0);
    const invalid = parsedImportRows.filter((r) => r.errors.length > 0);
    const conflicts = valid.filter((r) => Boolean(r.existingConflict));
    const cleanNew = valid.filter((r) => !r.existingConflict);
    return { valid, invalid, conflicts, cleanNew };
  }, [parsedImportRows]);

  const toggleOverwriteRow = (rowNum: number) => {
    setOverwriteRowNums((prev) => {
      const next = new Set(prev);
      if (next.has(rowNum)) next.delete(rowNum);
      else next.add(rowNum);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    if (importStats.valid.length === 0) {
      pushToast('error', 'No Valid Rows', 'Fix column mapping or file errors before importing.');
      return;
    }
    setImporting(true);
    try {
      const payload = importStats.valid.map((r) => ({
        centreName: r.centreName,
        trainerName: r.trainerName,
        batchName: r.batchName,
        batchCode: r.batchCode,
        topicName: r.topicName,
        status: r.status,
        completionDate: r.completionDate,
        overwriteConflict: overwriteRowNums.has(r.rowNum),
      }));
      const summary = await importHistoricalRecords(payload);
      setImportSummary(summary);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Reports & Excel Integration
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Generate filtered Excel, CSV, PDF, or printable reports, or import historical completion sheets.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Generate Reports
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'import'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Excel Historical Import
          </button>
        </div>
      </div>

      {/* TAB 1: REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          {/* Report Selector & Export Controls */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 no-print">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Report Type
                </label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value as ReportType)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {REPORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{activeReportMeta.description}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Download Scope
                </label>
                <select
                  value={downloadScope}
                  onChange={(e) => setDownloadScope(e.target.value as 'filtered' | 'all')}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="filtered">Currently Filtered Records ({filteredReportRows.length})</option>
                  <option value="all">All Authorized Records ({allNormalizedRows.length})</option>
                </select>
              </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <select
                value={centreFilter}
                onChange={(e) => {
                  setCentreFilter(e.target.value);
                  setBatchFilter('all');
                }}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Centres</option>
                {centres.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <select
                value={trainerFilter}
                onChange={(e) => setTrainerFilter(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Trainers</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>

              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Batches</option>
                {batches
                  .filter((b) => centreFilter === 'all' || b.trainingCentreId === centreFilter)
                  .map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.batchCode})</option>
                  ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | CompletionStatus)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Statuses</option>
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>

              <select
                value={batchStatusFilter}
                onChange={(e) => setBatchStatusFilter(e.target.value as 'all' | BatchStatus)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Batch Statuses</option>
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="Archived">Archived</option>
              </select>

              <input
                type="date"
                aria-label="Date from"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums text-slate-900 dark:text-slate-100"
              />

              <input
                type="date"
                aria-label="Date to"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={clearReportFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Filters
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCSV}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print Report
                </button>
              </div>
            </div>
          </section>

          {/* Report Summary Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total Records</p>
              <p className="text-xl font-display font-bold tabular-nums mt-1">{reportSummaryStats.total}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500">Completed</p>
              <p className="text-xl font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {reportSummaryStats.completed}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500">In Progress</p>
              <p className="text-xl font-display font-bold tabular-nums text-orange-700 dark:text-orange-400 mt-1">
                {reportSummaryStats.inProgress}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500">Not Started</p>
              <p className="text-xl font-display font-bold tabular-nums text-slate-600 dark:text-slate-400 mt-1">
                {reportSummaryStats.notStarted}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500">Completion %</p>
              <p className="text-xl font-display font-bold tabular-nums text-blue-700 dark:text-blue-400 mt-1">
                {reportSummaryStats.pct}%
              </p>
            </div>
          </section>

          {/* Printable / Live Report Preview Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {activeReportMeta.label}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Generated on {formatDisplayDate(todayIST, userSettings.dateFormat)} (IST)
                </p>
              </div>
            </div>

            {filteredReportRows.length > 0 ? (
              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 w-14 text-right">S.No</th>
                      <th className="py-3 px-4">Training Centre</th>
                      <th className="py-3 px-4">Trainer Name</th>
                      <th className="py-3 px-4">Batch Name</th>
                      <th className="py-3 px-4">Batch ID</th>
                      <th className="py-3 px-4">Aptitude Topic</th>
                      <th className="py-3 px-4">Completion Date</th>
                      <th className="py-3 px-4">Completion Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredReportRows.map((item, idx) => (
                      <tr key={item.rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{item.centreName}</td>
                        <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{item.trainerName}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{item.batchName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{item.batchCode}</td>
                        <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">{item.topicName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums">
                          {formatDisplayDate(item.rec.completionDate, userSettings.dateFormat)}
                        </td>
                        <td className="py-2.5 px-4">
                          <CompletionStatusLabel status={item.rec.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={<FileSpreadsheet className="w-5 h-5" />}
                title="No report rows match these filters"
                description="Add topic completion data or widen your report filters to preview and export rows."
              />
            )}
          </section>
        </div>
      )}

      {/* TAB 2: EXCEL HISTORICAL IMPORT */}
      {activeTab === 'import' && (
        <div className="space-y-6">
          {/* Step 1: Upload + Blank Template */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  1. Upload Historical Topic Completion Excel Sheet
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Supports .xlsx, .xls, and .csv files. Existing completion records are never overwritten silently.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadBlankImportTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download Blank Template (.xlsx)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Select Excel File
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleImportFileChange(e)}
                className="hidden"
              />
              {fileName && (
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                  Loaded: {fileName} ({rawSheetRows.length} rows)
                </span>
              )}
            </div>
          </section>

          {/* Steps 2 & 3: Worksheet Selection & Column Mapping */}
          {workbook && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  2. Select Worksheet & 3. Map Columns
                </h3>
                <div className="max-w-xs mb-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Worksheet
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => loadWorksheet(workbook, e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      ['centreName', 'Training Centre *'],
                      ['trainerName', 'Trainer Name *'],
                      ['batchName', 'Batch Name *'],
                      ['batchCode', 'Batch ID'],
                      ['topicName', 'Aptitude Topic *'],
                      ['status', 'Completion Status'],
                      ['completionDate', 'Completion Date'],
                    ] as [keyof ColumnMapping, string][]
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {label}
                      </label>
                      <select
                        value={mapping[field]}
                        onChange={(e) => setMapping((prev) => ({ ...prev, [field]: e.target.value }))}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">-- Not Mapped --</option>
                        {sheetHeaders.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Steps 4, 5, 6, 7: Preview, Validation, Conflict Review & Confirm */}
          {parsedImportRows.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    4–6. Preview, Validation & Conflict Review
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {importStats.cleanNew.length} new valid · {importStats.conflicts.length} existing conflict(s) · {importStats.invalid.length} error/duplicate row(s)
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  {importStats.conflicts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (overwriteRowNums.size === importStats.conflicts.length) {
                          setOverwriteRowNums(new Set());
                        } else {
                          setOverwriteRowNums(new Set(importStats.conflicts.map((c) => c.rowNum)));
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                    >
                      {overwriteRowNums.size === importStats.conflicts.length
                        ? 'Skip All Conflicts'
                        : 'Select All Conflicts to Overwrite'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={importing || importStats.valid.length === 0}
                    onClick={() => void handleConfirmImport()}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {importing ? 'Importing Records...' : `7. Confirm Import (${importStats.valid.length} Valid Row(s))`}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Centre</th>
                      <th className="py-2.5 px-3">Trainer</th>
                      <th className="py-2.5 px-3">Batch</th>
                      <th className="py-2.5 px-3">Topic</th>
                      <th className="py-2.5 px-3">Status & Date</th>
                      <th className="py-2.5 px-3">Validation / Conflict Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {parsedImportRows.slice(0, 200).map((row) => (
                      <tr key={row.rowNum} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums">{row.rowNum}</td>
                        <td className="py-2.5 px-3">{row.centreName || '—'}</td>
                        <td className="py-2.5 px-3">{row.trainerName || '—'}</td>
                        <td className="py-2.5 px-3">
                          {row.batchName} <span className="font-mono text-slate-400">({row.batchCode})</span>
                        </td>
                        <td className="py-2.5 px-3 font-medium">{row.topicName || '—'}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.status}
                          {row.completionDate ? ` · ${formatDisplayDate(row.completionDate, userSettings.dateFormat)}` : ''}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.errors.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {row.errors.join('; ')}
                            </span>
                          ) : row.existingConflict ? (
                            <label className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={overwriteRowNums.has(row.rowNum)}
                                onChange={() => toggleOverwriteRow(row.rowNum)}
                              />
                              <span>
                                Conflict (Existing: {row.existingConflict.currentStatus}) — check to overwrite
                              </span>
                            </label>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Ready to create
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Step 8: Import Summary */}
          {importSummary && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                8. Import Summary
              </h3>
              <div className="flex flex-wrap gap-6 text-sm tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Created: {importSummary.created}
                </span>
                <span className="text-blue-700 dark:text-blue-400 font-semibold">
                  Updated: {importSummary.updated}
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-semibold">
                  Skipped: {importSummary.skipped}
                </span>
              </div>
              {importSummary.errors.length > 0 && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-1">
                  {importSummary.errors.map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
