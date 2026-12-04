import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ClipboardList,
  Download,
  Edit2,
  Link2,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type Topic, TOPICS_PLACEHOLDER_TOKEN, type TopicStatus } from '../types';
import { downloadTopicListTemplate } from '../utils/exportUtils';
import { EmptyState, EntityStatusLabel, Modal } from '../components/UI';

export function ManageTopicsPage() {
  const {
    topics,
    batches,
    isAdmin,
    addTopic,
    bulkAddTopics,
    updateTopic,
    reorderTopics,
    assignTopicsToBatches,
    getCentreById,
    pushToast,
  } = useTracker();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TopicStatus>('all');

  // Add / Edit single topic modal
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [topicCode, setTopicCode] = useState('');
  const [topicName, setTopicName] = useState('');
  const [topicCategory, setTopicCategory] = useState('');
  const [sequenceNumber, setSequenceNumber] = useState(1);
  const [topicStatus, setTopicStatus] = useState<TopicStatus>('Active');
  const [assignOnCreateMode, setAssignOnCreateMode] = useState<'none' | 'all_active' | 'selected'>('all_active');
  const [selectedBatchIdsForCreate, setSelectedBatchIdsForCreate] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [savingTopic, setSavingTopic] = useState(false);

  // Paste list modal
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [pasteCategory, setPasteCategory] = useState('');
  const [pasteAssignActive, setPasteAssignActive] = useState(true);
  const [savingPaste, setSavingPaste] = useState(false);

  // Assign existing topics to batches modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignTopicIds, setAssignTopicIds] = useState<string[]>([]);
  const [assignTargetBatchIds, setAssignTargetBatchIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeBatches = useMemo(() => batches.filter((b) => b.status === 'Active'), [batches]);
  const sortedTopics = useMemo(() => [...topics].sort((a, b) => a.sequenceNumber - b.sequenceNumber), [topics]);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedTopics.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q) {
        const hay = `${t.topicCode} ${t.name} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedTopics, search, statusFilter]);

  const openAddModal = () => {
    const nextSeq = topics.reduce((m, t) => Math.max(m, t.sequenceNumber), 0) + 1;
    setEditingTopic(null);
    setTopicCode(`TOP-${String(nextSeq).padStart(3, '0')}`);
    setTopicName('');
    setTopicCategory('');
    setSequenceNumber(nextSeq);
    setTopicStatus('Active');
    setAssignOnCreateMode(activeBatches.length > 0 ? 'all_active' : 'none');
    setSelectedBatchIdsForCreate([]);
    setFormError('');
    setTopicModalOpen(true);
  };

  const openEditModal = (topic: Topic) => {
    setEditingTopic(topic);
    setTopicCode(topic.topicCode);
    setTopicName(topic.name);
    setTopicCategory(topic.category);
    setSequenceNumber(topic.sequenceNumber);
    setTopicStatus(topic.status);
    setFormError('');
    setTopicModalOpen(true);
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = topicName.trim();
    if (!cleanName || cleanName === TOPICS_PLACEHOLDER_TOKEN) {
      setFormError('Please provide an actual aptitude topic name.');
      return;
    }

    setSavingTopic(true);
    try {
      if (editingTopic) {
        await updateTopic(editingTopic.id, {
          topicCode: topicCode.trim() || editingTopic.topicCode,
          name: cleanName,
          category: topicCategory.trim(),
          sequenceNumber,
          status: topicStatus,
        });
      } else {
        const targetBatches =
          assignOnCreateMode === 'all_active'
            ? activeBatches.map((b) => b.id)
            : assignOnCreateMode === 'selected'
              ? selectedBatchIdsForCreate
              : [];
        await addTopic(
          {
            topicCode: topicCode.trim() || `TOP-${String(sequenceNumber).padStart(3, '0')}`,
            name: cleanName,
            category: topicCategory.trim(),
            sequenceNumber,
            status: topicStatus,
          },
          targetBatches
        );
      }
      setTopicModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save topic.');
    } finally {
      setSavingTopic(false);
    }
  };

  const handlePasteImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = pastedText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && line !== TOPICS_PLACEHOLDER_TOKEN);

    if (lines.length === 0) {
      pushToast('error', 'No Valid Topics', 'Paste at least one aptitude topic name (one per line).');
      return;
    }

    setSavingPaste(true);
    try {
      await bulkAddTopics(
        lines.map((name) => ({ name, category: pasteCategory.trim(), status: 'Active' })),
        pasteAssignActive ? activeBatches.map((b) => b.id) : []
      );
      setPastedText('');
      setPasteCategory('');
      setPasteModalOpen(false);
    } catch (err) {
      pushToast('error', 'Import Failed', err instanceof Error ? err.message : 'Unable to add topics.');
    } finally {
      setSavingPaste(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const items: { name: string; category?: string; sequenceNumber?: number; status?: TopicStatus }[] = [];
      for (const row of rows) {
        const keys = Object.keys(row);
        const nameKey = keys.find((k) => /topic|name|title/i.test(k)) ?? keys[0];
        const catKey = keys.find((k) => /category|module|section/i.test(k));
        const seqKey = keys.find((k) => /seq|order|s\.?no|number/i.test(k));
        const statusKey = keys.find((k) => /status/i.test(k));

        const rawName = String(row[nameKey] ?? '').trim();
        if (!rawName || rawName === TOPICS_PLACEHOLDER_TOKEN) continue;
        const seqNum = seqKey ? Number(row[seqKey]) : undefined;
        const rawStatus = statusKey ? String(row[statusKey]).trim().toLowerCase() : 'active';
        items.push({
          name: rawName,
          category: catKey ? String(row[catKey] ?? '').trim() : '',
          sequenceNumber: seqNum && Number.isFinite(seqNum) && seqNum >= 1 ? seqNum : undefined,
          status: rawStatus === 'inactive' ? 'Inactive' : 'Active',
        });
      }

      if (items.length === 0) {
        pushToast('error', 'No Topics Found', 'Could not detect any valid topic names in the uploaded sheet.');
      } else {
        await bulkAddTopics(items, activeBatches.map((b) => b.id));
      }
    } catch (err) {
      pushToast('error', 'Excel Read Failed', err instanceof Error ? err.message : 'Could not read Excel file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const moveTopic = async (topicId: string, direction: -1 | 1) => {
    const idx = sortedTopics.findIndex((t) => t.id === topicId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sortedTopics.length) return;
    const nextOrder = [...sortedTopics];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    await reorderTopics(nextOrder.map((t) => t.id));
  };

  const toggleTopicStatus = async (topic: Topic) => {
    const nextStatus: TopicStatus = topic.status === 'Active' ? 'Inactive' : 'Active';
    await updateTopic(topic.id, {
      topicCode: topic.topicCode,
      name: topic.name,
      category: topic.category,
      sequenceNumber: topic.sequenceNumber,
      status: nextStatus,
    });
  };

  const openAssignModal = () => {
    setAssignTopicIds(topics.filter((t) => t.status === 'Active').map((t) => t.id));
    setAssignTargetBatchIds(activeBatches.map((b) => b.id));
    setAssignModalOpen(true);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assignTopicIds.length === 0 || assignTargetBatchIds.length === 0) {
      pushToast('error', 'Selection Required', 'Choose at least one topic and one batch.');
      return;
    }
    setAssigning(true);
    try {
      const count = await assignTopicsToBatches(assignTopicIds, assignTargetBatchIds);
      if (count === 0) {
        pushToast('info', 'Already Assigned', 'All selected topics are already assigned to the chosen batches.');
      }
      setAssignModalOpen(false);
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Manage Topics
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Centralized aptitude curriculum shared across all training centres. Exact topic names and sequence are preserved.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Topic
            </button>
            <button
              type="button"
              onClick={() => setPasteModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 text-[#0D9488] dark:text-teal-400" />
              Paste List
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Import Excel
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleExcelUpload(e)}
              className="hidden"
            />
            {topics.length > 0 && batches.length > 0 && (
              <button
                type="button"
                onClick={openAssignModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap cursor-pointer"
              >
                <Link2 className="w-4 h-4" />
                Assign to Batches
              </button>
            )}
          </div>
        )}
      </div>

      {/* Explicit Placeholder Banner until user provides exact Excel list */}
      {topics.length === 0 && (
        <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <p className="font-mono text-xs text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg px-3.5 py-2.5 inline-block mb-3">
            {TOPICS_PLACEHOLDER_TOKEN}
          </p>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-slate-100 mb-1">
            Awaiting Your Official Aptitude Syllabus
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4 max-w-2xl leading-relaxed">
            No synthetic or placeholder topics have been generated. Use <strong>Paste List</strong> to paste your exact Excel column of topics, upload an Excel sheet directly, or add topics individually.
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setPasteModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  Paste Topics from Excel
                </button>
                <button
                  type="button"
                  onClick={downloadTopicListTemplate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Topic Template (.xlsx)
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Search & Filter */}
      {topics.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topic ID, name, or category..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TopicStatus)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </section>
      )}

      {/* Topics Table */}
      {topics.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
          {filteredTopics.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/95 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 w-20 text-right">Seq #</th>
                    <th className="py-3 px-4 whitespace-nowrap">Topic ID</th>
                    <th className="py-3 px-4">Topic Name</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Status</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {filteredTopics.map((topic, index) => (
                    <tr key={topic.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                        {topic.sequenceNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {topic.topicCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {topic.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                        {topic.category || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <EntityStatusLabel status={topic.status} />
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={index === 0 || search !== '' || statusFilter !== 'all'}
                              onClick={() => void moveTopic(topic.id, -1)}
                              title="Move up"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={index === filteredTopics.length - 1 || search !== '' || statusFilter !== 'all'}
                              onClick={() => void moveTopic(topic.id, 1)}
                              title="Move down"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(topic)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleTopicStatus(topic)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {topic.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="No matching topics"
              description="Try clearing your search or status filter."
            />
          )}
        </section>
      )}

      {/* Add / Edit Topic Modal */}
      <Modal
        open={topicModalOpen}
        title={editingTopic ? 'Edit Aptitude Topic' : 'Add Aptitude Topic'}
        subtitle={
          editingTopic
            ? 'Deactivating a topic preserves all historical completion records.'
            : 'Add an exact aptitude topic to the master curriculum.'
        }
        onClose={() => setTopicModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setTopicModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="topic-form"
              disabled={savingTopic}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {savingTopic ? 'Saving...' : editingTopic ? 'Save Topic' : 'Add Topic'}
            </button>
          </>
        }
      >
        <form id="topic-form" onSubmit={(e) => void handleSaveTopic(e)} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Topic ID *
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={topicCode}
                onChange={(e) => setTopicCode(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Sequence Number *
              </label>
              <input
                type="number"
                required
                min={1}
                max={10000}
                value={sequenceNumber}
                onChange={(e) => setSequenceNumber(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Topic Name *
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              placeholder="Enter exact aptitude topic name"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Topic Category (Optional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={topicCategory}
                onChange={(e) => setTopicCategory(e.target.value)}
                placeholder="e.g., Quantitative, Logical"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Topic Status
              </label>
              <select
                value={topicStatus}
                onChange={(e) => setTopicStatus(e.target.value as TopicStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {!editingTopic && batches.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Assign newly added topic to existing batches
              </label>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={assignOnCreateMode === 'all_active'}
                    onChange={() => setAssignOnCreateMode('all_active')}
                  />
                  <span>All Active Batches ({activeBatches.length})</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={assignOnCreateMode === 'selected'}
                    onChange={() => setAssignOnCreateMode('selected')}
                  />
                  <span>Selected Batches</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={assignOnCreateMode === 'none'}
                    onChange={() => setAssignOnCreateMode('none')}
                  />
                  <span>Future Batches Only</span>
                </label>
              </div>

              {assignOnCreateMode === 'selected' && (
                <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {batches.map((b) => (
                    <label key={b.id} className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedBatchIdsForCreate.includes(b.id)}
                        onChange={() =>
                          setSelectedBatchIdsForCreate((prev) =>
                            prev.includes(b.id) ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                          )
                        }
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">{b.name}</span>
                      <span className="text-slate-500">({getCentreById(b.trainingCentreId)?.name ?? ''})</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Paste Multiple Topics Modal */}
      <Modal
        open={pasteModalOpen}
        title="Paste Aptitude Topic List"
        subtitle="Paste topic names (one per line) directly from your Excel sheet. Exact names and sequence will be preserved."
        onClose={() => setPasteModalOpen(false)}
        maxWidth="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPasteModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="paste-topics-form"
              disabled={savingPaste}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {savingPaste ? 'Adding Topics...' : 'Add Topics'}
            </button>
          </>
        }
      >
        <form id="paste-topics-form" onSubmit={(e) => void handlePasteImport(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Optional Category for Pasted Topics
            </label>
            <input
              type="text"
              maxLength={80}
              value={pasteCategory}
              onChange={(e) => setPasteCategory(e.target.value)}
              placeholder="Leave blank or enter category"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Topic Names (One per line) *
            </label>
            <textarea
              required
              rows={9}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste exact aptitude topic names here, one topic per line..."
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-sans"
            />
          </div>

          {activeBatches.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pasteAssignActive}
                onChange={(e) => setPasteAssignActive(e.target.checked)}
              />
              <span>Automatically assign newly added topics to all {activeBatches.length} active batch(es)</span>
            </label>
          )}
        </form>
      </Modal>

      {/* Assign Existing Topics to Batches Modal */}
      <Modal
        open={assignModalOpen}
        title="Assign Topics to Existing Batches"
        subtitle="Creates Not Started records only where a topic is not yet assigned to a batch (existing completions are never overwritten)."
        onClose={() => setAssignModalOpen(false)}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-topics-form"
              disabled={assigning}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {assigning ? 'Assigning...' : 'Assign Selected'}
            </button>
          </>
        }
      >
        <form id="assign-topics-form" onSubmit={(e) => void handleAssignSubmit(e)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Topics ({assignTopicIds.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setAssignTopicIds(
                    assignTopicIds.length === sortedTopics.length ? [] : sortedTopics.map((t) => t.id)
                  )
                }
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Toggle All
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              {sortedTopics.map((t) => (
                <label key={t.id} className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignTopicIds.includes(t.id)}
                    onChange={() =>
                      setAssignTopicIds((prev) =>
                        prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                      )
                    }
                  />
                  <span className="truncate text-slate-900 dark:text-slate-100">
                    {t.sequenceNumber}. {t.name}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Batches ({assignTargetBatchIds.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTargetBatchIds(activeBatches.map((b) => b.id))}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Active Only
                </button>
                <button
                  type="button"
                  onClick={() => setAssignTargetBatchIds(batches.map((b) => b.id))}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  All
                </button>
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              {batches.map((b) => (
                <label key={b.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={assignTargetBatchIds.includes(b.id)}
                      onChange={() =>
                        setAssignTargetBatchIds((prev) =>
                          prev.includes(b.id) ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                        )
                      }
                    />
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">{b.name}</span>
                  </span>
                  <span className="text-slate-500 shrink-0">{getCentreById(b.trainingCentreId)?.name ?? ''}</span>
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
