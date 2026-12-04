import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Grid3x3,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import {
  type BatchStatus,
  type CompletionStatus,
  type NavSection,
  type TopicCompletion,
  trainerCoversCentre,
} from '../types';
import {
  calcCompletionPercent,
  formatDisplayDate,
  formatTimestampIST,
  getTodayIST,
  isFutureDateIST,
} from '../utils/dateUtils';
import { exportRowsToExcel, type ExportRow } from '../utils/exportUtils';
import { CompletionStatusLabel, EmptyState, EntityStatusLabel, Modal } from '../components/UI';

type DatePreset = 'all' | 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';
type BatchSortKey = 'percentage_desc' | 'pending_desc' | 'name_asc' | 'latest_desc';
type TopicCoverageTab = 'all' | 'fully' | 'partial' | 'pending';
type DeliveryView = 'daily' | 'weekly' | 'monthly';

function shiftDaysIST(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function getDateRangeForPreset(preset: DatePreset, todayIST: string): { from: string; to: string } {
  if (preset === 'today') return { from: todayIST, to: todayIST };
  if (preset === 'this_week') {
    const d = new Date(`${todayIST}T00:00:00Z`);
    const day = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? 6 : day - 1;
    return { from: shiftDaysIST(todayIST, -diffToMon), to: todayIST };
  }
  if (preset === 'this_month') {
    return { from: `${todayIST.slice(0, 7)}-01`, to: todayIST };
  }
  if (preset === 'last_month') {
    const [yStr, mStr] = todayIST.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const prevMonthStart = new Date(Date.UTC(y, m - 2, 1));
    const prevMonthEnd = new Date(Date.UTC(y, m - 1, 0));
    return {
      from: prevMonthStart.toISOString().slice(0, 10),
      to: prevMonthEnd.toISOString().slice(0, 10),
    };
  }
  return { from: '', to: '' };
}

function getCoverageCategory(pct: number, totalAssigned: number): {
  label: string;
  colorClass: string;
  barClass: string;
} {
  if (totalAssigned === 0) {
    return {
      label: 'No Data',
      colorClass: 'text-slate-500 dark:text-slate-400',
      barClass: 'bg-slate-300 dark:bg-slate-700',
    };
  }
  if (pct >= 100) {
    return {
      label: 'Fully Completed',
      colorClass: 'text-emerald-700 dark:text-emerald-400',
      barClass: 'bg-emerald-500',
    };
  }
  if (pct >= 75) {
    return {
      label: 'Near Completion',
      colorClass: 'text-[#2563EB] dark:text-blue-400',
      barClass: 'bg-[#2563EB]',
    };
  }
  if (pct >= 50) {
    return {
      label: 'Progressing',
      colorClass: 'text-amber-700 dark:text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Requires Attention',
    colorClass: 'text-orange-700 dark:text-orange-400',
    barClass: 'bg-orange-500',
  };
}

function getWeekStartISO(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay();
  const diffToMon = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - diffToMon);
  return d.toISOString().slice(0, 10);
}

export function DashboardPage({
  onNavigate,
}: {
  onNavigate: (section: NavSection, options?: { batchId?: string }) => void;
}) {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    activityLogs,
    userSettings,
    userProfile,
    firebaseUser,
    isAdmin,
    linkedTrainer,
    getCentreById,
    getTrainerById,
    getBatchById,
    getTopicById,
    upsertCompletion,
    assignTopicsToBatches,
    pushToast,
  } = useTracker();

  const todayIST = getTodayIST();
  const displayName =
    firebaseUser?.displayName || userProfile?.displayName || linkedTrainer?.name || 'User';

  const isSingleCentreTrainer =
    !isAdmin && Boolean(linkedTrainer) && (linkedTrainer?.trainingCentreIds?.length ?? 1) <= 1;

  const selectableCentres = useMemo(() => {
    if (isAdmin || !linkedTrainer) return centres;
    return centres.filter((c) => trainerCoversCentre(linkedTrainer, c.id));
  }, [centres, isAdmin, linkedTrainer]);

  // Global Interconnected Filters
  const [centreFilter, setCentreFilter] = useState<string>(() => {
    if (isSingleCentreTrainer && linkedTrainer?.trainingCentreId) return linkedTrainer.trainingCentreId;
    if (userSettings.defaultDashboardView === 'centre' && userSettings.defaultTrainingCentreId) {
      return userSettings.defaultTrainingCentreId;
    }
    return 'all';
  });
  const [trainerFilter, setTrainerFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [batchStatusFilter, setBatchStatusFilter] = useState<'all' | BatchStatus>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');

  // Section-specific interactive controls
  const [batchSort, setBatchSort] = useState<BatchSortKey>('percentage_desc');
  const [topicCoverageTab, setTopicCoverageTab] = useState<TopicCoverageTab>('all');
  const [deliveryView, setDeliveryView] = useState<DeliveryView>('daily');

  // Quick Status Edit Modal (for Pending Topics & Follow-ups)
  const [quickEditRec, setQuickEditRec] = useState<TopicCompletion | null>(null);
  const [quickStatus, setQuickStatus] = useState<CompletionStatus>('Completed');
  const [quickDate, setQuickDate] = useState<string>(todayIST);
  const [quickError, setQuickError] = useState<string>('');
  const [savingQuick, setSavingQuick] = useState(false);

  // View All Activity Modal
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  // Missing Topic Assignments Review Modal (Admin-only)
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [syncingBatchId, setSyncingBatchId] = useState<string | null>(null);

  const effectiveDateRange = useMemo(() => {
    if (datePreset === 'custom') return { from: customFrom, to: customTo };
    return getDateRangeForPreset(datePreset, todayIST);
  }, [datePreset, customFrom, customTo, todayIST]);

  const clearFilters = () => {
    setCentreFilter(isSingleCentreTrainer && linkedTrainer?.trainingCentreId ? linkedTrainer.trainingCentreId : 'all');
    setTrainerFilter('all');
    setBatchFilter('all');
    setBatchStatusFilter('all');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
  };

  const hasActiveFilters =
    (!isSingleCentreTrainer && centreFilter !== 'all') ||
    trainerFilter !== 'all' ||
    batchFilter !== 'all' ||
    batchStatusFilter !== 'all' ||
    datePreset !== 'all';

  // Interconnected dropdown options
  const availableTrainersForFilter = useMemo(() => {
    return trainers.filter((t) => centreFilter === 'all' || trainerCoversCentre(t, centreFilter));
  }, [trainers, centreFilter]);

  const availableBatchesForFilter = useMemo(() => {
    return batches.filter((b) => {
      if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
      if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
      if (batchStatusFilter !== 'all' && b.status !== batchStatusFilter) return false;
      return true;
    });
  }, [batches, centreFilter, trainerFilter, batchStatusFilter]);

  // Filtered core datasets
  const filteredCentres = useMemo(() => {
    if (centreFilter === 'all') return selectableCentres;
    return selectableCentres.filter((c) => c.id === centreFilter);
  }, [selectableCentres, centreFilter]);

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
      if (batchStatusFilter !== 'all' && b.status !== batchStatusFilter) return false;
      return true;
    });
  }, [batches, centreFilter, trainerFilter, batchFilter, batchStatusFilter]);

  const filteredBatchIds = useMemo(() => new Set(filteredBatches.map((b) => b.id)), [filteredBatches]);

  // Valid completions linked to existing batches & master topics (prevents orphaned/unassigned distortion)
  const validTopicIds = useMemo(() => new Set(topics.map((t) => t.id)), [topics]);

  const filteredCompletions = useMemo(() => {
    const { from, to } = effectiveDateRange;
    return completions.filter((rec) => {
      if (!filteredBatchIds.has(rec.batchId)) return false;
      if (!validTopicIds.has(rec.topicId)) return false;
      if (from || to) {
        if (!rec.completionDate) return false;
        if (from && rec.completionDate < from) return false;
        if (to && rec.completionDate > to) return false;
      }
      return true;
    });
  }, [completions, filteredBatchIds, validTopicIds, effectiveDateRange]);

  // KPI Metrics (strictly from real assigned topic-batch records)
  const kpis = useMemo(() => {
    const totalCentres = filteredCentres.length;
    const totalTrainers = filteredTrainers.length;
    const totalBatches = filteredBatches.length;
    const activeBatches = filteredBatches.filter((b) => b.status === 'Active').length;
    const masterTopics = topics.filter((t) => t.status === 'Active').length;
    const completed = filteredCompletions.filter((c) => c.status === 'Completed').length;
    const inProgress = filteredCompletions.filter((c) => c.status === 'In Progress').length;
    const notStarted = filteredCompletions.filter((c) => c.status === 'Not Started').length;
    const pending = inProgress + notStarted;
    const totalAssigned = filteredCompletions.length;
    const overallPct = calcCompletionPercent(completed, totalAssigned);

    return {
      totalCentres,
      totalTrainers,
      totalBatches,
      activeBatches,
      masterTopics,
      completed,
      inProgress,
      notStarted,
      pending,
      totalAssigned,
      overallPct,
    };
  }, [filteredCentres, filteredTrainers, filteredBatches, topics, filteredCompletions]);

  // Donut Chart Data
  const donutData = useMemo(() => {
    return [
      {
        name: 'Completed',
        value: kpis.completed,
        pct: calcCompletionPercent(kpis.completed, kpis.totalAssigned),
        color: '#10B981',
      },
      {
        name: 'In Progress',
        value: kpis.inProgress,
        pct: calcCompletionPercent(kpis.inProgress, kpis.totalAssigned),
        color: '#F59E0B',
      },
      {
        name: 'Not Started',
        value: kpis.notStarted,
        pct: calcCompletionPercent(kpis.notStarted, kpis.totalAssigned),
        color: '#94A3B8',
      },
    ];
  }, [kpis]);

  const activeDonutSlices = useMemo(() => donutData.filter((d) => d.value > 0), [donutData]);

  // Training Centre Performance (always shows all configured centres so user can click to filter)
  const centrePerformance = useMemo(() => {
    return selectableCentres.map((centre) => {
      const cBatches = batches.filter((b) => {
        if (b.trainingCentreId !== centre.id) return false;
        if (trainerFilter !== 'all' && b.trainerId !== trainerFilter) return false;
        if (batchFilter !== 'all' && b.id !== batchFilter) return false;
        if (batchStatusFilter !== 'all' && b.status !== batchStatusFilter) return false;
        return true;
      });
      const cBatchIds = new Set(cBatches.map((b) => b.id));
      const { from, to } = effectiveDateRange;
      const cRecs = completions.filter((r) => {
        if (!cBatchIds.has(r.batchId) || !validTopicIds.has(r.topicId)) return false;
        if (from || to) {
          if (!r.completionDate) return false;
          if (from && r.completionDate < from) return false;
          if (to && r.completionDate > to) return false;
        }
        return true;
      });
      const completed = cRecs.filter((r) => r.status === 'Completed').length;
      const inProgress = cRecs.filter((r) => r.status === 'In Progress').length;
      const notStarted = cRecs.filter((r) => r.status === 'Not Started').length;
      const pending = inProgress + notStarted;
      const totalAssigned = cRecs.length;
      return {
        id: centre.id,
        name: centre.name,
        batchesCount: cBatches.length,
        totalAssigned,
        completed,
        inProgress,
        notStarted,
        pending,
        percentage: calcCompletionPercent(completed, totalAssigned),
      };
    });
  }, [selectableCentres, batches, trainerFilter, batchFilter, batchStatusFilter, completions, validTopicIds, effectiveDateRange]);

  // Batch Progress Overview (with latest completion date & sorting)
  const batchProgressRows = useMemo(() => {
    const rows = filteredBatches.map((batch) => {
      const bRecs = filteredCompletions.filter((r) => r.batchId === batch.id);
      const completedRecs = bRecs.filter((r) => r.status === 'Completed');
      const completed = completedRecs.length;
      const pending = bRecs.length - completed;
      const latestDate = completedRecs
        .map((r) => r.completionDate)
        .filter(Boolean)
        .sort()
        .at(-1) ?? '';
      const pct = calcCompletionPercent(completed, bRecs.length);
      return {
        batch,
        centreName: getCentreById(batch.trainingCentreId)?.name ?? '—',
        totalAssigned: bRecs.length,
        completed,
        pending,
        percentage: pct,
        latestDate,
        category: getCoverageCategory(pct, bRecs.length),
      };
    });

    return rows.sort((a, b) => {
      if (batchSort === 'name_asc') return a.batch.name.localeCompare(b.batch.name);
      if (batchSort === 'pending_desc') return b.pending - a.pending || a.batch.name.localeCompare(b.batch.name);
      if (batchSort === 'latest_desc') return b.latestDate.localeCompare(a.latestDate) || a.batch.name.localeCompare(b.batch.name);
      return b.percentage - a.percentage || b.completed - a.completed;
    });
  }, [filteredBatches, filteredCompletions, getCentreById, batchSort]);

  // Topic Coverage Analytics (preserves exact master topic sequence)
  const topicCoverageRows = useMemo(() => {
    const sortedTopics = [...topics].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    return sortedTopics.map((topic) => {
      const tRecs = filteredCompletions.filter((r) => r.topicId === topic.id);
      const assignedBatches = tRecs.length;
      const completedBatches = tRecs.filter((r) => r.status === 'Completed').length;
      const pendingBatches = assignedBatches - completedBatches;
      const coveragePct = calcCompletionPercent(completedBatches, assignedBatches);
      return {
        topic,
        assignedBatches,
        completedBatches,
        pendingBatches,
        coveragePct,
      };
    });
  }, [topics, filteredCompletions]);

  const filteredTopicCoverage = useMemo(() => {
    if (topicCoverageTab === 'fully') {
      return topicCoverageRows.filter((r) => r.assignedBatches > 0 && r.completedBatches === r.assignedBatches);
    }
    if (topicCoverageTab === 'partial') {
      return topicCoverageRows.filter((r) => r.completedBatches > 0 && r.completedBatches < r.assignedBatches);
    }
    if (topicCoverageTab === 'pending') {
      return topicCoverageRows.filter((r) => r.assignedBatches > 0 && r.completedBatches === 0);
    }
    return topicCoverageRows;
  }, [topicCoverageRows, topicCoverageTab]);

  // Training Delivery Activity (Daily / Weekly / Monthly from actual completion dates)
  const deliveryActivitySeries = useMemo(() => {
    const completedWithDates = filteredCompletions.filter(
      (r) => r.status === 'Completed' && Boolean(r.completionDate)
    );
    const bucketCounts = new Map<string, { sortKey: string; label: string; count: number }>();

    for (const rec of completedWithDates) {
      const dateStr = rec.completionDate;
      let sortKey = dateStr;
      let label = formatDisplayDate(dateStr, userSettings.dateFormat);

      if (deliveryView === 'weekly') {
        const weekStart = getWeekStartISO(dateStr);
        sortKey = weekStart;
        label = `Wk ${formatDisplayDate(weekStart, 'DD-MMM-YYYY').slice(0, 6)}`;
      } else if (deliveryView === 'monthly') {
        sortKey = dateStr.slice(0, 7);
        const [y, m] = sortKey.split('-');
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        label = `${months[Math.max(0, parseInt(m, 10) - 1)]} ${y}`;
      }

      const existing = bucketCounts.get(sortKey);
      if (existing) {
        existing.count += 1;
      } else {
        bucketCounts.set(sortKey, { sortKey, label, count: 1 });
      }
    }

    return Array.from(bucketCounts.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-24);
  }, [filteredCompletions, deliveryView, userSettings.dateFormat]);

  // Recent Topic Completion Activity (actual records in reverse chronological order)
  const recentCompletionItems = useMemo(() => {
    return filteredCompletions
      .filter((r) => r.status === 'Completed' || r.status === 'In Progress')
      .map((rec) => {
        const batch = getBatchById(rec.batchId);
        const topic = getTopicById(rec.topicId);
        const centre = getCentreById(rec.trainingCentreId);
        return {
          rec,
          topicName: topic?.name ?? 'Unknown Topic',
          batchName: batch?.name ?? 'Unknown Batch',
          batchCode: batch?.batchCode ?? '',
          trainerName: batch?.trainerName ?? '—',
          centreName: centre?.name ?? '—',
          sortStamp: rec.completionDate || rec.updatedAt || '',
        };
      })
      .sort((a, b) => {
        const dCmp = (b.rec.completionDate || '').localeCompare(a.rec.completionDate || '');
        if (dCmp !== 0) return dCmp;
        return (b.rec.updatedAt || '').localeCompare(a.rec.updatedAt || '');
      });
  }, [filteredCompletions, getBatchById, getTopicById, getCentreById]);

  // Pending Topics & Follow-ups (In Progress highlighted first)
  const pendingFollowUps = useMemo(() => {
    return filteredCompletions
      .filter((r) => r.status === 'In Progress' || r.status === 'Not Started')
      .map((rec) => {
        const batch = getBatchById(rec.batchId);
        const topic = getTopicById(rec.topicId);
        const centre = getCentreById(rec.trainingCentreId);
        return {
          rec,
          topicName: topic?.name ?? 'Unknown Topic',
          topicSeq: topic?.sequenceNumber ?? 9999,
          batchName: batch?.name ?? 'Unknown Batch',
          batchCode: batch?.batchCode ?? '',
          batchStatus: batch?.status ?? ('Active' as BatchStatus),
          trainerName: batch?.trainerName ?? '—',
          centreName: centre?.name ?? '—',
        };
      })
      .sort((a, b) => {
        if (a.rec.status === 'In Progress' && b.rec.status !== 'In Progress') return -1;
        if (b.rec.status === 'In Progress' && a.rec.status !== 'In Progress') return 1;
        return a.batchName.localeCompare(b.batchName) || a.topicSeq - b.topicSeq;
      });
  }, [filteredCompletions, getBatchById, getTopicById, getCentreById]);

  // Admin Audit: Active batches missing active master topics (Review before creating)
  const missingAssignmentsAudit = useMemo(() => {
    if (!isAdmin) return [];
    const activeTopics = topics.filter((t) => t.status === 'Active');
    if (activeTopics.length === 0) return [];
    const activeBatches = batches.filter((b) => b.status === 'Active');
    return activeBatches
      .map((batch) => {
        const assignedTopicIds = new Set(
          completions.filter((c) => c.batchId === batch.id).map((c) => c.topicId)
        );
        const missingTopics = activeTopics.filter((t) => !assignedTopicIds.has(t.id));
        return {
          batch,
          centreName: getCentreById(batch.trainingCentreId)?.name ?? '—',
          missingTopics,
        };
      })
      .filter((item) => item.missingTopics.length > 0);
  }, [isAdmin, topics, batches, completions, getCentreById]);

  const handleSyncMissingForBatch = async (batchId: string, missingTopicIds: string[]) => {
    setSyncingBatchId(batchId);
    try {
      await assignTopicsToBatches(missingTopicIds, [batchId]);
      if (missingAssignmentsAudit.length <= 1) {
        setAuditModalOpen(false);
      }
    } catch (err) {
      pushToast(
        'error',
        'Topic Assignment Failed',
        err instanceof Error ? err.message : 'Unable to assign missing topics. Please try again.'
      );
    } finally {
      setSyncingBatchId(null);
    }
  };

  const handleSyncAllMissing = async () => {
    setSyncingBatchId('__all__');
    try {
      for (const entry of missingAssignmentsAudit) {
        await assignTopicsToBatches(
          entry.missingTopics.map((t) => t.id),
          [entry.batch.id]
        );
      }
      setAuditModalOpen(false);
    } catch (err) {
      pushToast(
        'error',
        'Topic Assignment Failed',
        err instanceof Error ? err.message : 'Unable to assign all missing topics. Please try again.'
      );
    } finally {
      setSyncingBatchId(null);
    }
  };

  // Quick Status Update modal handlers
  const openQuickEdit = (rec: TopicCompletion) => {
    setQuickEditRec(rec);
    setQuickStatus(rec.status === 'Not Started' ? 'Completed' : rec.status);
    setQuickDate(rec.completionDate || todayIST);
    setQuickError('');
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditRec) return;
    setQuickError('');
    if (quickStatus === 'Completed' && quickDate && isFutureDateIST(quickDate)) {
      setQuickError('Completion date cannot be in the future (IST).');
      return;
    }
    setSavingQuick(true);
    try {
      await upsertCompletion({
        batchId: quickEditRec.batchId,
        topicId: quickEditRec.topicId,
        status: quickStatus,
        completionDate: quickStatus === 'Completed' ? quickDate || todayIST : '',
      });
      setQuickEditRec(null);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Unable to update topic status.');
    } finally {
      setSavingQuick(false);
    }
  };

  // Quick Download Filtered Dashboard Report
  const handleDownloadDashboardReport = () => {
    const rows: ExportRow[] = filteredCompletions.map((rec, idx) => {
      const batch = getBatchById(rec.batchId);
      const topic = getTopicById(rec.topicId);
      const centre = getCentreById(rec.trainingCentreId);
      return {
        'Serial Number': idx + 1,
        'Training Centre': centre?.name ?? '—',
        'Trainer Name': batch?.trainerName ?? '—',
        'Batch Name': batch?.name ?? '—',
        'Batch ID': batch?.batchCode ?? '—',
        'Aptitude Topic': topic?.name ?? '—',
        'Completion Date': formatDisplayDate(rec.completionDate, userSettings.dateFormat),
        'Completion Status': rec.status,
      };
    });
    if (rows.length === 0) {
      pushToast('info', 'No Records to Export', 'Adjust dashboard filters to include topic records.');
      return;
    }
    exportRowsToExcel(rows, `Aptitude_Dashboard_Report_${todayIST}.xlsx`, 'Dashboard Report', {
      reportTitle: 'Aptitude Training Overview Report',
      centreScope: centreFilter === 'all' ? 'All Training Centres' : getCentreById(centreFilter)?.name ?? 'Selected Centre',
      appliedFilters: activeFilterChips.map((c) => `${c.label}: ${c.value}`).join(' | ') || 'None (All Records)',
      generatedDate: formatDisplayDate(todayIST, userSettings.dateFormat),
      summary: {
        total: kpis.totalAssigned,
        completed: kpis.completed,
        inProgress: kpis.inProgress,
        notStarted: kpis.notStarted,
        percentage: kpis.overallPct,
      },
    });
    pushToast('success', 'Report Downloaded', `Exported ${rows.length} filtered records to Excel.`);
  };

  // Removable Active Filter Chips
  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; value: string; onRemove: () => void }[] = [];
    if (!isSingleCentreTrainer && centreFilter !== 'all') {
      chips.push({
        key: 'centre',
        label: 'Centre',
        value: getCentreById(centreFilter)?.name ?? centreFilter,
        onRemove: () => {
          setCentreFilter('all');
          setBatchFilter('all');
        },
      });
    }
    if (trainerFilter !== 'all') {
      chips.push({
        key: 'trainer',
        label: 'Trainer',
        value: getTrainerById(trainerFilter)?.name ?? trainerFilter,
        onRemove: () => {
          setTrainerFilter('all');
          setBatchFilter('all');
        },
      });
    }
    if (batchFilter !== 'all') {
      chips.push({
        key: 'batch',
        label: 'Batch',
        value: getBatchById(batchFilter)?.name ?? batchFilter,
        onRemove: () => setBatchFilter('all'),
      });
    }
    if (batchStatusFilter !== 'all') {
      chips.push({
        key: 'batchStatus',
        label: 'Batch Status',
        value: batchStatusFilter,
        onRemove: () => setBatchStatusFilter('all'),
      });
    }
    if (datePreset !== 'all') {
      const presetLabels: Record<DatePreset, string> = {
        all: 'All Time',
        today: 'Today',
        this_week: 'This Week',
        this_month: 'This Month',
        last_month: 'Last Month',
        custom:
          customFrom || customTo
            ? `${customFrom ? formatDisplayDate(customFrom, userSettings.dateFormat) : 'Start'} – ${customTo ? formatDisplayDate(customTo, userSettings.dateFormat) : 'Today'}`
            : 'Custom Range',
      };
      chips.push({
        key: 'date',
        label: 'Date',
        value: presetLabels[datePreset],
        onRemove: () => {
          setDatePreset('all');
          setCustomFrom('');
          setCustomTo('');
        },
      });
    }
    return chips;
  }, [
    isSingleCentreTrainer,
    centreFilter,
    trainerFilter,
    batchFilter,
    batchStatusFilter,
    datePreset,
    customFrom,
    customTo,
    getCentreById,
    getTrainerById,
    getBatchById,
    userSettings.dateFormat,
  ]);

  const kpiCards = [
    {
      label: 'Total Training Centres',
      value: String(kpis.totalCentres),
      sub: centreFilter === 'all' ? 'Configured centres' : 'Selected centre',
      icon: Building2,
      iconBg: 'bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-400',
    },
    {
      label: 'Total Trainers',
      value: String(kpis.totalTrainers),
      sub: kpis.totalTrainers === 1 ? 'Active faculty' : 'Across scope',
      icon: Users,
      iconBg: 'bg-purple-50 dark:bg-purple-950/50 text-[#8B5CF6] dark:text-purple-400',
    },
    {
      label: 'Total Batches',
      value: String(kpis.totalBatches),
      sub: batchStatusFilter === 'all' ? 'All batch statuses' : `${batchStatusFilter} batches`,
      icon: Layers,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Active Batches',
      value: String(kpis.activeBatches),
      sub: 'Currently in training',
      icon: Activity,
      iconBg: 'bg-teal-50 dark:bg-teal-950/50 text-[#0D9488] dark:text-teal-400',
    },
    {
      label: 'Master Aptitude Topics',
      value: String(kpis.masterTopics),
      sub: 'Active curriculum syllabus',
      icon: BookOpen,
      iconBg: 'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400',
    },
    {
      label: 'Completed Topic Assignments',
      value: String(kpis.completed),
      sub: 'Verified deliveries',
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981] dark:text-emerald-400',
      valueClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Pending Topic Assignments',
      value: String(kpis.pending),
      sub: `${kpis.inProgress} in progress · ${kpis.notStarted} not started`,
      icon: Clock,
      iconBg: 'bg-amber-50 dark:bg-amber-950/50 text-[#F59E0B] dark:text-amber-400',
      valueClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      label: 'Overall Completion',
      value: kpis.totalAssigned > 0 ? `${kpis.overallPct}%` : 'No Data',
      sub: kpis.totalAssigned > 0 ? `${kpis.completed} of ${kpis.totalAssigned} assigned` : 'No topic assignments',
      icon: TrendingUp,
      iconBg: 'bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-400',
      valueClass: 'text-[#2563EB] dark:text-blue-400',
    },
  ];

  const selectedCentreDisplay =
    centreFilter === 'all' ? 'All Training Centres' : getCentreById(centreFilter)?.name ?? 'Selected Centre';

  return (
    <div className="space-y-6">
      {/* 1. Modern Dashboard Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] dark:text-slate-400 mb-1">
            <span>Welcome back, <strong className="font-semibold text-[#0F172A] dark:text-slate-200">{displayName}</strong></span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatDisplayDate(todayIST, 'DD-MMM-YYYY')}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedCentreDisplay}</span>
          </div>
          <h2 className="text-2xl sm:text-[28px] font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Aptitude Training Overview
          </h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
            Monitor curriculum coverage, batch progress and training performance across all centres.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('tracker')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Update Topic Progress
          </button>
          <button
            type="button"
            onClick={() => onNavigate('matrix')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Grid3x3 className="w-4 h-4 text-[#0D9488]" />
            View Batch Matrix
          </button>
          <button
            type="button"
            onClick={handleDownloadDashboardReport}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#64748B] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Report
          </button>
        </div>
      </div>

      {/* Optional Admin Audit Alert (Only shown to Admins if active batches have missing active master topics) */}
      {isAdmin && missingAssignmentsAudit.length > 0 && (
        <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Curriculum Coverage Notice:</strong> {missingAssignmentsAudit.length} active batch(es) do not yet have all {kpis.masterTopics} active master topics assigned. Historical assignments remain untouched until reviewed.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuditModalOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            Review Missing Assignments
          </button>
        </div>
      )}

      {/* 2. Compact Global Filter Bar */}
      <section
        aria-label="Global dashboard filters"
        className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgb(15,23,42,0.03)] space-y-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-400 mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
          </div>

          <select
            aria-label="Filter by training centre"
            value={centreFilter}
            disabled={isSingleCentreTrainer}
            onChange={(e) => {
              setCentreFilter(e.target.value);
              setTrainerFilter('all');
              setBatchFilter('all');
            }}
            className="h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100 disabled:opacity-60"
          >
            <option value="all">All Training Centres</option>
            {selectableCentres.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by trainer"
            value={trainerFilter}
            onChange={(e) => {
              setTrainerFilter(e.target.value);
              setBatchFilter('all');
            }}
            className="h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100"
          >
            <option value="all">All Trainers</option>
            {availableTrainersForFilter.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100 max-w-[220px]"
          >
            <option value="all">All Batches</option>
            {availableBatchesForFilter.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.batchCode})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by batch status"
            value={batchStatusFilter}
            onChange={(e) => {
              setBatchStatusFilter(e.target.value as 'all' | BatchStatus);
              setBatchFilter('all');
            }}
            className="h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100"
          >
            <option value="all">All Batch Statuses</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Archived">Archived</option>
          </select>

          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <select
              aria-label="Filter by date range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
              className="h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>

          {datePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Custom start date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums text-[#0F172A] dark:text-slate-100"
              />
              <span className="text-xs text-[#64748B]">to</span>
              <input
                type="date"
                aria-label="Custom end date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums text-[#0F172A] dark:text-slate-100"
              />
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          )}
        </div>

        {/* Removable Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-950/80 transition-colors cursor-pointer"
              >
                <span className="text-blue-500/80 dark:text-blue-400/80">{chip.label}:</span>
                <span>{chip.value}</span>
                <X className="w-3 h-3 ml-0.5" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3. Premium KPI Summary Cards (8 cards, compact responsive grid) */}
      <section aria-label="Key training metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 shadow-[0_1px_3px_rgb(15,23,42,0.03)] hover:shadow-[0_4px_12px_rgb(15,23,42,0.05)] transition-shadow flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#64748B] dark:text-slate-400 truncate">
                  {card.label}
                </p>
                <p
                  className={`text-2xl sm:text-[28px] font-display font-bold tabular-nums tracking-tight mt-1.5 ${
                    card.valueClass ?? 'text-[#0F172A] dark:text-slate-100'
                  }`}
                >
                  {card.value}
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 truncate tabular-nums">
                  {card.sub}
                </p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </section>

      {/* 4. Training Completion Overview + Training Centre Performance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Training Completion Overview */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgb(15,23,42,0.03)] flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
              Training Completion Overview
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Status breakdown across all assigned topic-batch records
            </p>
          </div>

          {kpis.totalAssigned > 0 ? (
            <div className="flex-1 flex flex-col justify-between gap-5">
              <div className="relative h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeDonutSlices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={68}
                      outerRadius={94}
                      paddingAngle={activeDonutSlices.length > 1 ? 3 : 0}
                      strokeWidth={0}
                    >
                      {activeDonutSlices.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => {
                        const n = Number(val ?? 0);
                        return [`${n} (${calcCompletionPercent(n, kpis.totalAssigned)}%)`, String(name ?? '')];
                      }}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-display font-bold text-[#0F172A] dark:text-slate-100 tabular-nums">
                    {kpis.overallPct}%
                  </span>
                  <span className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                    {kpis.completed} / {kpis.totalAssigned} assigned
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                {donutData.map((item) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>
                    <p className="text-lg font-display font-bold text-[#0F172A] dark:text-slate-100 tabular-nums">
                      {item.value}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                      {item.pct}%
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<TrendingUp className="w-5 h-5" />}
              title="No assigned topics in view"
              description="Assign topics to batches or adjust your active filters to view completion analytics."
            />
          )}
        </section>

        {/* Training Centre Performance */}
        <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgb(15,23,42,0.03)] flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
                Training Centre Performance
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Click any training centre to filter the dashboard to that location
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" /> Completed
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" /> In Progress
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]" /> Not Started
              </span>
            </div>
          </div>

          {centrePerformance.length > 0 ? (
            <div className="space-y-5 flex-1">
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={centrePerformance}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" opacity={0.6} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={86}
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 500 }}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      stackId="a"
                      fill="#10B981"
                      barSize={18}
                      onClick={(data) => {
                        if (!isSingleCentreTrainer && data?.id) {
                          setCentreFilter(centreFilter === data.id ? 'all' : String(data.id));
                          setBatchFilter('all');
                        }
                      }}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="inProgress"
                      name="In Progress"
                      stackId="a"
                      fill="#F59E0B"
                      barSize={18}
                      onClick={(data) => {
                        if (!isSingleCentreTrainer && data?.id) {
                          setCentreFilter(centreFilter === data.id ? 'all' : String(data.id));
                          setBatchFilter('all');
                        }
                      }}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="notStarted"
                      name="Not Started"
                      stackId="a"
                      fill="#94A3B8"
                      radius={[0, 4, 4, 0]}
                      barSize={18}
                      onClick={(data) => {
                        if (!isSingleCentreTrainer && data?.id) {
                          setCentreFilter(centreFilter === data.id ? 'all' : String(data.id));
                          setBatchFilter('all');
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[#64748B] dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className="py-2 pr-3 font-semibold">Centre</th>
                      <th className="py-2 px-2 text-right font-semibold">Batches</th>
                      <th className="py-2 px-2 text-right font-semibold">Assigned</th>
                      <th className="py-2 px-2 text-right font-semibold">Completed</th>
                      <th className="py-2 px-2 text-right font-semibold">Pending</th>
                      <th className="py-2 pl-2 text-right font-semibold">Completion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {centrePerformance.map((c) => {
                      const isSelected = centreFilter === c.id;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => {
                            if (isSingleCentreTrainer) return;
                            setCentreFilter(isSelected ? 'all' : c.id);
                            setBatchFilter('all');
                          }}
                          className={`transition-colors ${
                            isSingleCentreTrainer ? '' : 'cursor-pointer'
                          } ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-semibold text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
                            {c.name}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {c.batchesCount}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {c.totalAssigned}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {c.completed}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                            {c.pending}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {c.totalAssigned > 0 ? (
                              <span className="font-semibold text-[#2563EB] dark:text-blue-400">
                                {c.percentage}%
                              </span>
                            ) : (
                              <span className="text-[#64748B] dark:text-slate-500 font-sans">
                                No Training Data
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="No training centres configured"
              description="Add a training centre to track location-wise progress."
            />
          )}
        </section>
      </div>

      {/* 5. Batch Progress Overview */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgb(15,23,42,0.03)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
              Batch Progress Overview
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Curriculum coverage status and latest completion activity per batch
            </p>
          </div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#64748B]" />
            <select
              aria-label="Sort batches"
              value={batchSort}
              onChange={(e) => setBatchSort(e.target.value as BatchSortKey)}
              className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F4F7FC]/60 dark:bg-slate-950 text-xs font-medium text-[#0F172A] dark:text-slate-100"
            >
              <option value="percentage_desc">Sort: Highest Completion</option>
              <option value="pending_desc">Sort: Most Pending Topics</option>
              <option value="latest_desc">Sort: Latest Activity</option>
              <option value="name_asc">Sort: Batch Name (A–Z)</option>
            </select>
          </div>
        </div>

        {batchProgressRows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50/80 dark:bg-slate-800/70 border-b border-[#E2E8F0] dark:border-slate-800 text-xs font-semibold text-[#64748B] dark:text-slate-300">
                <tr>
                  <th className="py-3 px-5">Batch</th>
                  <th className="py-3 px-3 whitespace-nowrap">Centre & Trainer</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Assigned</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Completed</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Pending</th>
                  <th className="py-3 px-4 min-w-[200px]">Curriculum Coverage</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 whitespace-nowrap">Latest Topic Date</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {batchProgressRows.map((row) => (
                  <tr
                    key={row.batch.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-[#0F172A] dark:text-slate-100 leading-snug">
                        {row.batch.name}
                      </p>
                      <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
                        {row.batch.batchCode}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <p className="text-xs font-medium text-[#0F172A] dark:text-slate-200">{row.centreName}</p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">{row.batch.trainerName}</p>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {row.totalAssigned}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {row.completed}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                      {row.pending}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className={`font-medium ${row.category.colorClass}`}>
                          {row.category.label}
                        </span>
                        <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                          {row.totalAssigned > 0 ? `${row.percentage}%` : 'No Data'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${row.category.barClass}`}
                          style={{ width: `${Math.min(100, row.percentage)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <EntityStatusLabel status={row.batch.status} />
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-[#64748B] dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {row.latestDate ? formatDisplayDate(row.latestDate, userSettings.dateFormat) : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('tracker', { batchId: row.batch.id })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                      >
                        View Batch
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Layers className="w-5 h-5" />}
            title="No matching batches"
            description="Adjust your active filters or create a batch in Manage Batches to view progress."
          />
        )}
      </section>

      {/* 6. Aptitude Topic Coverage + Training Delivery Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Aptitude Topic Coverage */}
        <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgb(15,23,42,0.03)] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
                Aptitude Topic Coverage
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Cross-batch curriculum completion in master syllabus order
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-[#F4F7FC] dark:bg-slate-800 rounded-lg self-start">
              {(
                [
                  ['all', 'All Topics'],
                  ['fully', 'Fully Covered'],
                  ['partial', 'Partially Covered'],
                  ['pending', 'Pending'],
                ] as [TopicCoverageTab, string][]
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setTopicCoverageTab(tabKey)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    topicCoverageTab === tabKey
                      ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 shadow-sm'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>
          </div>

          {filteredTopicCoverage.length > 0 ? (
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-[#E2E8F0] dark:border-slate-700 font-semibold text-[#64748B] dark:text-slate-300">
                  <tr>
                    <th className="py-2.5 px-5">Aptitude Topic</th>
                    <th className="py-2.5 px-2 text-right whitespace-nowrap">Assigned</th>
                    <th className="py-2.5 px-2 text-right whitespace-nowrap">Completed</th>
                    <th className="py-2.5 px-2 text-right whitespace-nowrap">Pending</th>
                    <th className="py-2.5 px-5 min-w-[150px]">Coverage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTopicCoverage.map((row) => (
                    <tr key={row.topic.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-5">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[11px] text-[#64748B] tabular-nums w-5 shrink-0">
                            {row.topic.sequenceNumber}.
                          </span>
                          <span className="font-medium text-[#0F172A] dark:text-slate-100">
                            {row.topic.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.assignedBatches}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {row.completedBatches}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {row.pendingBatches}
                      </td>
                      <td className="py-2.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.assignedBatches === 0
                                  ? 'bg-slate-300'
                                  : row.coveragePct >= 100
                                    ? 'bg-[#10B981]'
                                    : row.coveragePct >= 50
                                      ? 'bg-[#2563EB]'
                                      : 'bg-[#F59E0B]'
                              }`}
                              style={{ width: `${Math.min(100, row.coveragePct)}%` }}
                            />
                          </div>
                          <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-200 tabular-nums w-11 text-right">
                            {row.assignedBatches > 0 ? `${row.coveragePct}%` : '—'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="No topics in this category"
              description="Switch tabs or adjust active filters to inspect other aptitude topics."
            />
          )}
        </section>

        {/* Training Delivery Activity */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgb(15,23,42,0.03)] flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
                Training Delivery Activity
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Completed topics by actual completion date
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-[#F4F7FC] dark:bg-slate-800 rounded-lg self-start">
              {(['daily', 'weekly', 'monthly'] as DeliveryView[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDeliveryView(v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                    deliveryView === v
                      ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 shadow-sm'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {deliveryActivitySeries.length > 0 ? (
            <div className="flex-1 min-h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={deliveryActivitySeries}
                  margin={{ top: 10, right: 8, left: -16, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.6} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    angle={-25}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val) => [`${Number(val ?? 0)} topic(s) completed`, 'Delivered']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Topics Completed"
                    fill="#2563EB"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={<Calendar className="w-5 h-5" />}
              title="No dated completions in range"
              description="Topics marked Completed with valid dates will plot automatically here."
            />
          )}
        </section>
      </div>

      {/* 7. Pending Topics & Follow-ups + Recent Topic Completion Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Pending Topics & Follow-ups */}
        <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgb(15,23,42,0.03)] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
                Pending Topics & Follow-ups
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 tabular-nums">
                {pendingFollowUps.length} pending assignment(s) · In-progress items shown first
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tracker')}
              className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Open Tracker
            </button>
          </div>

          {pendingFollowUps.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {pendingFollowUps.slice(0, 12).map((item) => {
                const isInProgress = item.rec.status === 'In Progress';
                const isLocked = !isAdmin && item.batchStatus === 'Archived';
                return (
                  <div
                    key={item.rec.id}
                    className={`px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                      isInProgress
                        ? 'bg-amber-50/50 dark:bg-amber-950/15 hover:bg-amber-50/80 dark:hover:bg-amber-950/25'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                          {item.topicName}
                        </p>
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        {item.batchName} · {item.centreName} · {item.trainerName}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <CompletionStatusLabel status={item.rec.status} />
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => openQuickEdit(item.rec)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        Update Status
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              title="All assigned topics completed"
              description="There are no pending or in-progress topic assignments for the selected filters."
            />
          )}
        </section>

        {/* Recent Topic Completion Activity */}
        <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgb(15,23,42,0.03)] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-slate-100">
                Recent Topic Completion Activity
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                Latest verified completions and updates in reverse chronological order
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivityModalOpen(true)}
              className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              View All Activity
            </button>
          </div>

          {recentCompletionItems.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {recentCompletionItems.slice(0, 10).map((item) => (
                <div
                  key={item.rec.id}
                  className="px-6 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        item.rec.status === 'Completed'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.rec.status === 'Completed' ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                        {item.topicName}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        {item.batchName} · {item.centreName} · {item.trainerName}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <CompletionStatusLabel status={item.rec.status} />
                    <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                      {item.rec.completionDate
                        ? formatDisplayDate(item.rec.completionDate, userSettings.dateFormat)
                        : '—'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="No recent completion activity"
              description="Topic status updates and completions will appear here chronologically."
            />
          )}
        </section>
      </div>

      {/* Quick Update Status Modal */}
      <Modal
        open={Boolean(quickEditRec)}
        title="Update Topic Status"
        subtitle="Changes immediately update the dashboard, batch matrix, and reports."
        onClose={() => setQuickEditRec(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickEditRec(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="dashboard-quick-status-form"
              disabled={savingQuick}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {savingQuick ? 'Saving...' : 'Save Update'}
            </button>
          </>
        }
      >
        {quickEditRec && (
          <form id="dashboard-quick-status-form" onSubmit={(e) => void handleSaveQuickEdit(e)} className="space-y-4">
            {quickError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {quickError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F4F7FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 rounded-lg p-3.5">
              <div>
                <span className="block text-[#64748B] dark:text-slate-400">Aptitude Topic</span>
                <span className="font-semibold text-[#0F172A] dark:text-slate-100 text-sm">
                  {getTopicById(quickEditRec.topicId)?.name ?? '—'}
                </span>
              </div>
              <div>
                <span className="block text-[#64748B] dark:text-slate-400">Batch</span>
                <span className="font-semibold text-[#0F172A] dark:text-slate-100 text-sm">
                  {getBatchById(quickEditRec.batchId)?.name ?? '—'}
                </span>
              </div>
              <div>
                <span className="block text-[#64748B] dark:text-slate-400">Training Centre</span>
                <span className="text-slate-800 dark:text-slate-200">
                  {getCentreById(quickEditRec.trainingCentreId)?.name ?? '—'}
                </span>
              </div>
              <div>
                <span className="block text-[#64748B] dark:text-slate-400">Assigned Trainer</span>
                <span className="text-slate-800 dark:text-slate-200">
                  {getBatchById(quickEditRec.batchId)?.trainerName ?? '—'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Status
              </label>
              <select
                value={quickStatus}
                onChange={(e) => {
                  const next = e.target.value as CompletionStatus;
                  setQuickStatus(next);
                  if (next === 'Completed' && !quickDate) setQuickDate(todayIST);
                  if (next !== 'Completed') setQuickDate('');
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-slate-100"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completion Date (IST)
              </label>
              <input
                type="date"
                max={todayIST}
                disabled={quickStatus !== 'Completed'}
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums text-[#0F172A] dark:text-slate-100 disabled:opacity-50"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* View All Activity Modal */}
      <Modal
        open={activityModalOpen}
        title="Training Activity Log"
        subtitle="Chronological record of recent topic completions and management updates."
        onClose={() => setActivityModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 -mx-2">
          {activityLogs.length > 0 ? (
            activityLogs.slice(0, 60).map((log) => (
              <div key={log.id} className="px-2 py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-[#0F172A] dark:text-slate-100 leading-snug">
                    {log.description}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                    {log.trainerName} · {log.trainingCentreName}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {formatTimestampIST(log.timestamp)}
                </span>
              </div>
            ))
          ) : (
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="No activity recorded yet"
              description="Workspace actions and topic updates will appear here."
            />
          )}
        </div>
      </Modal>

      {/* Admin Missing Topic Assignments Review Modal */}
      <Modal
        open={auditModalOpen}
        title="Review Missing Topic Assignments"
        subtitle="Approve assigning missing active master topics to active batches. Existing historical records are never modified."
        onClose={() => setAuditModalOpen(false)}
        maxWidth="max-w-2xl"
        footer={
          <>
            {missingAssignmentsAudit.length > 1 && (
              <button
                type="button"
                disabled={Boolean(syncingBatchId)}
                onClick={() => void handleSyncAllMissing()}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {syncingBatchId === '__all__' ? 'Assigning All...' : 'Assign All Missing'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuditModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Close
            </button>
          </>
        }
      >
        {missingAssignmentsAudit.length > 0 ? (
          <div className="space-y-4">
            {missingAssignmentsAudit.map((entry) => (
              <div
                key={entry.batch.id}
                className="border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    {entry.batch.name}{' '}
                    <span className="font-mono text-xs text-[#64748B]">({entry.batch.batchCode})</span>
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                    {entry.centreName} · {entry.missingTopics.length} unassigned active topic(s)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                    {entry.missingTopics.map((t) => t.name).join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(syncingBatchId)}
                  onClick={() =>
                    void handleSyncMissingForBatch(
                      entry.batch.id,
                      entry.missingTopics.map((t) => t.id)
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {syncingBatchId === entry.batch.id
                    ? 'Assigning...'
                    : `Assign ${entry.missingTopics.length} Topic(s)`}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            title="All active batches are synchronized"
            description="Every active batch has all active master aptitude topics assigned."
          />
        )}
      </Modal>
    </div>
  );
}
