import React, { useMemo, useState } from 'react';
import {
  Archive,
  Edit2,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type Batch, type BatchStatus, trainerCoversCentre } from '../types';
import { calcCompletionPercent, formatDisplayDate } from '../utils/dateUtils';
import { ConfirmModal, EmptyState, EntityStatusLabel, Modal } from '../components/UI';

export function ManageBatchesPage() {
  const {
    centres,
    trainers,
    batches,
    topics,
    completions,
    globalSettings,
    userSettings,
    isAdmin,
    linkedTrainer,
    getCentreById,
    addBatch,
    updateBatch,
    deleteBatch,
    pushToast,
  } = useTracker();

  const [search, setSearch] = useState('');
  const [centreFilter, setCentreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | BatchStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [batchName, setBatchName] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [trainingCentreId, setTrainingCentreId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<BatchStatus>('Active');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Batch | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeCentres = useMemo(() => centres.filter((c) => c.status === 'Active'), [centres]);
  const activeTopicCount = useMemo(() => topics.filter((t) => t.status === 'Active').length, [topics]);

  const trainersForSelectedCentre = useMemo(() => {
    return trainers.filter((t) => {
      if (trainingCentreId && !trainerCoversCentre(t, trainingCentreId)) return false;
      if (!isAdmin && linkedTrainer && t.id !== linkedTrainer.id) return false;
      return t.status === 'Active' || t.id === trainerId;
    });
  }, [trainers, trainingCentreId, isAdmin, linkedTrainer, trainerId]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (q) {
        const cName = getCentreById(b.trainingCentreId)?.name ?? '';
        const hay = `${b.name} ${b.batchCode} ${b.trainerName} ${cName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [batches, centreFilter, statusFilter, search, getCentreById]);

  const canCreateBatch = isAdmin || (globalSettings.allowTrainerBatchCreation && Boolean(linkedTrainer));

  const openCreateModal = () => {
    const defaultCentre =
      (!isAdmin && linkedTrainer?.trainingCentreId) ||
      userSettings.defaultTrainingCentreId ||
      globalSettings.defaultTrainingCentreId ||
      activeCentres[0]?.id ||
      '';
    const matchingTrainers = trainers.filter(
      (t) => trainerCoversCentre(t, defaultCentre) && t.status === 'Active'
    );
    const defaultTrainer = (!isAdmin && linkedTrainer?.id) || matchingTrainers[0]?.id || '';

    setEditingBatch(null);
    setBatchName('');
    setBatchCode('');
    setTrainingCentreId(defaultCentre);
    setTrainerId(defaultTrainer);
    setStartDate('');
    setEndDate('');
    setStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (batch: Batch) => {
    setEditingBatch(batch);
    setBatchName(batch.name);
    setBatchCode(batch.batchCode);
    setTrainingCentreId(batch.trainingCentreId);
    setTrainerId(batch.trainerId);
    setStartDate(batch.startDate);
    setEndDate(batch.endDate);
    setStatus(batch.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleCentreChange = (nextCentreId: string) => {
    setTrainingCentreId(nextCentreId);
    const matching = trainers.filter((t) => trainerCoversCentre(t, nextCentreId) && t.status === 'Active');
    setTrainerId(matching[0]?.id ?? '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!batchName.trim()) {
      setFormError('Batch Name is required.');
      return;
    }
    if (!batchCode.trim()) {
      setFormError('Batch ID is required.');
      return;
    }
    if (!trainingCentreId) {
      setFormError('Please select a Training Centre.');
      return;
    }
    if (!trainerId) {
      setFormError('Please select an Assigned Trainer for this training centre.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setFormError('Batch End Date cannot be earlier than Batch Start Date.');
      return;
    }

    setSaving(true);
    try {
      if (editingBatch) {
        await updateBatch(editingBatch.id, {
          batchCode,
          name: batchName,
          trainingCentreId,
          trainerId,
          startDate,
          endDate,
          status,
        });
      } else {
        await addBatch({
          batchCode,
          name: batchName,
          trainingCentreId,
          trainerId,
          startDate,
          endDate,
          status,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save batch.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (batch: Batch) => {
    const nextStatus: BatchStatus = batch.status === 'Archived' ? 'Active' : 'Archived';
    try {
      await updateBatch(batch.id, {
        batchCode: batch.batchCode,
        name: batch.name,
        trainingCentreId: batch.trainingCentreId,
        trainerId: batch.trainerId,
        startDate: batch.startDate,
        endDate: batch.endDate,
        status: nextStatus,
      });
    } catch (err) {
      pushToast('error', 'Action Failed', err instanceof Error ? err.message : 'Unable to update batch status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBatch(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      pushToast('error', 'Delete Failed', err instanceof Error ? err.message : 'Unable to delete batch.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Manage Batches
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            New batches automatically receive all {activeTopicCount} active aptitude topic(s) with independent tracking records.
          </p>
        </div>

        {canCreateBatch && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Batch
          </button>
        )}
      </div>

      {/* Filters */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search batch name, ID, trainer..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <select
            value={centreFilter}
            onChange={(e) => setCentreFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Training Centres</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | BatchStatus)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
      </section>

      {/* Batches Table */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {filteredBatches.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/95 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Batch Name</th>
                  <th className="py-3 px-4">Batch ID</th>
                  <th className="py-3 px-4">Training Centre</th>
                  <th className="py-3 px-4">Assigned Trainer</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4 text-right">Progress</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredBatches.map((batch) => {
                  const centreName = getCentreById(batch.trainingCentreId)?.name ?? '—';
                  const recs = completions.filter((c) => c.batchId === batch.id);
                  const completed = recs.filter((c) => c.status === 'Completed').length;
                  const pct = calcCompletionPercent(completed, recs.length);
                  const canRestoreOrEdit = isAdmin || batch.status !== 'Archived';

                  return (
                    <tr
                      key={batch.id}
                      className="odd:bg-white even:bg-slate-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/20 hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-[#0F172A] dark:text-slate-100">
                        {batch.name}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {batch.batchCode}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{centreName}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{batch.trainerName}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {batch.startDate || batch.endDate
                          ? `${formatDisplayDate(batch.startDate, userSettings.dateFormat)} – ${formatDisplayDate(batch.endDate, userSettings.dateFormat)}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{pct}%</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                          ({completed}/{recs.length})
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <EntityStatusLabel status={batch.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canRestoreOrEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(batch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}
                          {(isAdmin || batch.status !== 'Archived') && (
                            <button
                              type="button"
                              onClick={() => void handleToggleArchive(batch)}
                              title={batch.status === 'Archived' ? 'Restore batch' : 'Archive batch (preserves history)'}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {batch.status === 'Archived' ? (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Restore
                                </>
                              ) : (
                                <>
                                  <Archive className="w-3.5 h-3.5" />
                                  Archive
                                </>
                              )}
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(batch)}
                              title="Delete batch"
                              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Layers className="w-5 h-5" />}
            title="No batches found"
            description={
              trainers.length === 0
                ? 'Register at least one trainer in Manage Trainers before creating your first batch.'
                : 'Create a batch to automatically assign all active master aptitude topics and begin tracking.'
            }
            action={
              canCreateBatch && trainers.length > 0 ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  Create First Batch
                </button>
              ) : undefined
            }
          />
        )}
      </section>

      {/* Create / Edit Batch Modal */}
      <Modal
        open={modalOpen}
        title={editingBatch ? 'Edit Batch' : 'Create New Batch'}
        subtitle={
          editingBatch
            ? 'Updating batch metadata preserves all existing topic completion records.'
            : `All ${activeTopicCount} active master topic(s) will be assigned automatically with status Not Started.`
        }
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="batch-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editingBatch ? 'Save Changes' : 'Create Batch'}
            </button>
          </>
        }
      >
        <form id="batch-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Batch Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="e.g., Campus Placement Batch A"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Batch ID *
              </label>
              <input
                type="text"
                required
                maxLength={48}
                disabled={Boolean(editingBatch && !isAdmin)}
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                placeholder="e.g., HYD-2026-01"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Training Centre *
              </label>
              <select
                required
                disabled={!isAdmin && !(linkedTrainer && (linkedTrainer.trainingCentreIds?.length ?? 0) > 1)}
                value={trainingCentreId}
                onChange={(e) => handleCentreChange(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="">Select centre</option>
                {centres
                  .filter((c) => {
                    const isEligible = c.status === 'Active' || c.id === trainingCentreId;
                    if (!isEligible) return false;
                    if (!isAdmin && linkedTrainer) return trainerCoversCentre(linkedTrainer, c.id);
                    return true;
                  })
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Assigned Trainer *
              </label>
              <select
                required
                disabled={!isAdmin || !trainingCentreId}
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="">Select trainer</option>
                {trainersForSelectedCentre.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.trainerCode})
                  </option>
                ))}
              </select>
              {trainingCentreId && trainersForSelectedCentre.length === 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  No active trainers found for this centre. Add one in Manage Trainers first.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start Date (Optional)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Batch Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as BatchStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Batch Permanently"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.name}" (${deleteTarget.batchCode}) and all of its topic completion records? Consider archiving instead if you want to preserve historical data.`
            : ''
        }
        confirmLabel="Delete Batch"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
