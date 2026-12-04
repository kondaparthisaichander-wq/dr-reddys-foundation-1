import React, { useMemo, useState } from 'react';
import { CheckSquare, Edit2, Search, Users } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type Trainer, trainerCoversCentre, type TrainerStatus } from '../types';
import { calcCompletionPercent } from '../utils/dateUtils';
import { EmptyState, EntityStatusLabel, Modal } from '../components/UI';

export function ManageTrainersPage() {
  const {
    centres,
    trainers,
    batches,
    completions,
    isAdmin,
    getCentreById,
    updateTrainer,
  } = useTracker();

  const [search, setSearch] = useState('');
  const [centreFilter, setCentreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TrainerStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<Trainer | null>(null);
  const [trainerCode, setTrainerCode] = useState('');
  const [name, setName] = useState('');
  const [selectedCentreIds, setSelectedCentreIds] = useState<string[]>([]);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<TrainerStatus>('Active');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const getAllocatedCentreNames = (trainer: Trainer): string => {
    const ids =
      Array.isArray(trainer.trainingCentreIds) && trainer.trainingCentreIds.length > 0
        ? trainer.trainingCentreIds
        : [trainer.trainingCentreId];
    const names = ids
      .map((cid) => getCentreById(cid)?.name)
      .filter((n): n is string => Boolean(n))
      .sort((a, b) => a.localeCompare(b));
    if (names.length === 0) return '—';
    return names.join(', ');
  };

  const filteredTrainers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainers.filter((t) => {
      if (centreFilter !== 'all' && !trainerCoversCentre(t, centreFilter)) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q) {
        const cNames = getAllocatedCentreNames(t);
        const hay = `${t.trainerCode} ${t.name} ${t.email} ${cNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trainers, centreFilter, statusFilter, search, centres]);

  const openEditModal = (trainer: Trainer) => {
    const initialIds =
      Array.isArray(trainer.trainingCentreIds) && trainer.trainingCentreIds.length > 0
        ? trainer.trainingCentreIds
        : centres.map((c) => c.id);
    setEditingTrainer(trainer);
    setTrainerCode(trainer.trainerCode);
    setName(trainer.name);
    setSelectedCentreIds(initialIds);
    setEmail(trainer.email);
    setStatus(trainer.status);
    setFormError('');
    setModalOpen(true);
  };

  const toggleCentreId = (centreId: string) => {
    setSelectedCentreIds((prev) =>
      prev.includes(centreId) ? prev.filter((id) => id !== centreId) : [...prev, centreId]
    );
  };

  const handleToggleStatus = async (trainer: Trainer) => {
    const ids =
      Array.isArray(trainer.trainingCentreIds) && trainer.trainingCentreIds.length > 0
        ? trainer.trainingCentreIds
        : centres.map((c) => c.id);
    await updateTrainer(trainer.id, {
      trainerCode: trainer.trainerCode,
      name: trainer.name,
      trainingCentreId: ids[0] || trainer.trainingCentreId,
      trainingCentreIds: ids,
      email: trainer.email,
      status: trainer.status === 'Active' ? 'Inactive' : 'Active',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrainer) return;
    setFormError('');
    if (!name.trim()) {
      setFormError('Trainer Name is required.');
      return;
    }
    if (selectedCentreIds.length === 0) {
      setFormError('Select at least one training centre.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      await updateTrainer(editingTrainer.id, {
        trainerCode: trainerCode.trim() || editingTrainer.trainerCode,
        name: name.trim(),
        trainingCentreId: selectedCentreIds[0],
        trainingCentreIds: selectedCentreIds,
        email: cleanEmail,
        status,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save trainer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Manage Trainer
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Single aptitude trainer allocated across all configured training centres using one email address.
          </p>
        </div>
      </div>

      {/* Filters */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search trainer name, ID, email, centre..."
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
          onChange={(e) => setStatusFilter(e.target.value as 'all' | TrainerStatus)}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
        >
          <option value="all">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </section>

      {/* Single Trainer Table */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {filteredTrainers.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/95 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">Trainer ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Trainer Name</th>
                  <th className="py-3 px-4">Assigned Training Centres</th>
                  <th className="py-3 px-4">Email Address</th>
                  <th className="py-3 px-3 text-right">Batches</th>
                  <th className="py-3 px-3 text-right">Completion</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredTrainers.map((trainer) => {
                  const allocatedCentresLabel = getAllocatedCentreNames(trainer);
                  const allocatedCount = trainer.trainingCentreIds?.length || 1;
                  const tBatches = batches.filter((b) => {
                    if (centreFilter !== 'all' && b.trainingCentreId !== centreFilter) return false;
                    return (
                      b.trainerId === trainer.id ||
                      trainers.length === 1 ||
                      b.trainerName.trim().toLowerCase() === trainer.name.trim().toLowerCase()
                    );
                  });
                  const tBatchIds = new Set(tBatches.map((b) => b.id));
                  const tRecs = completions.filter((r) => tBatchIds.has(r.batchId));
                  const done = tRecs.filter((r) => r.status === 'Completed').length;
                  const pct = calcCompletionPercent(done, tRecs.length);

                  return (
                    <tr key={trainer.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {trainer.trainerCode}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {trainer.name}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {allocatedCentresLabel}
                        </span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {allocatedCount} of {centres.length} centre(s) allocated
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs font-mono">
                        {trainer.email || '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">{tBatches.length}</td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{pct}%</span>
                        <span className="text-slate-500 ml-1">({done}/{tRecs.length})</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <EntityStatusLabel status={trainer.status} />
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(trainer)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(trainer)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {trainer.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No matching trainer"
            description="Adjust your search or centre filter to view Sai Chander's allocation."
          />
        )}
      </section>

      {/* Edit Trainer Modal (Multi-Centre Allocation + Single Email) */}
      <Modal
        open={modalOpen}
        title="Edit Trainer Allocation & Email"
        subtitle="Update the trainer's single email address and allocate across any or all training centres."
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
              form="trainer-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="trainer-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trainer ID *
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={trainerCode}
                onChange={(e) => setTrainerCode(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trainer Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="saichander@drreddysfoundation.org"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trainer Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TrainerStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Allocated Training Centres ({selectedCentreIds.length} selected) *
              </label>
              <button
                type="button"
                onClick={() => setSelectedCentreIds(centres.map((c) => c.id))}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Allocate All Centres
              </button>
            </div>

            <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              {centres.map((c) => {
                const checked = selectedCentreIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCentreId(c.id)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
                    </span>
                    <span className="font-mono text-xs text-slate-500">{c.centreCode}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
