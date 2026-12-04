import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronRight,
  Edit2,
  Plus,
  Search,
} from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { type CentreStatus, trainerCoversCentre, type TrainingCentre } from '../types';
import { calcCompletionPercent } from '../utils/dateUtils';
import { EmptyState, EntityStatusLabel, Modal } from '../components/UI';

export function ManageCentresPage() {
  const {
    centres,
    trainers,
    batches,
    completions,
    isAdmin,
    addCentre,
    updateCentre,
  } = useTracker();

  const [search, setSearch] = useState('');
  const [selectedCentreId, setSelectedCentreId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCentre, setEditingCentre] = useState<TrainingCentre | null>(null);
  const [centreCode, setCentreCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [status, setStatus] = useState<CentreStatus>('Active');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const centreStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return centres
      .filter((c) => {
        if (!q) return true;
        return `${c.name} ${c.city} ${c.centreCode}`.toLowerCase().includes(q);
      })
      .map((centre) => {
        const cTrainers = trainers.filter((t) => trainerCoversCentre(t, centre.id));
        const cBatches = batches.filter((b) => b.trainingCentreId === centre.id);
        const activeBatches = cBatches.filter((b) => b.status === 'Active').length;
        const cBatchIds = new Set(cBatches.map((b) => b.id));
        const cRecs = completions.filter((r) => cBatchIds.has(r.batchId));
        const completed = cRecs.filter((r) => r.status === 'Completed').length;
        const pending = cRecs.length - completed;
        const percentage = calcCompletionPercent(completed, cRecs.length);
        return {
          centre,
          trainersList: cTrainers,
          batchesList: cBatches,
          totalTrainers: cTrainers.length,
          totalBatches: cBatches.length,
          activeBatches,
          completedTopics: completed,
          pendingTopics: pending,
          totalAssigned: cRecs.length,
          percentage,
        };
      });
  }, [centres, trainers, batches, completions, search]);

  const selectedDetail = useMemo(
    () => centreStats.find((s) => s.centre.id === selectedCentreId) ?? null,
    [centreStats, selectedCentreId]
  );

  const openAddModal = () => {
    setEditingCentre(null);
    setCentreCode('');
    setName('');
    setCity('');
    setStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (centre: TrainingCentre, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCentre(centre);
    setCentreCode(centre.centreCode);
    setName(centre.name);
    setCity(centre.city);
    setStatus(centre.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleToggleStatus = async (centre: TrainingCentre, e: React.MouseEvent) => {
    e.stopPropagation();
    await updateCentre(centre.id, {
      centreCode: centre.centreCode,
      name: centre.name,
      city: centre.city,
      status: centre.status === 'Active' ? 'Inactive' : 'Active',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Training Centre Name is required.');
      return;
    }

    setSaving(true);
    try {
      const code = centreCode.trim() || `CTR-${name.trim().slice(0, 3).toUpperCase()}`;
      if (editingCentre) {
        await updateCentre(editingCentre.id, {
          centreCode: code,
          name: name.trim(),
          city: city.trim() || name.trim(),
          status,
        });
      } else {
        await addCentre({
          centreCode: code,
          name: name.trim(),
          city: city.trim() || name.trim(),
          status,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save training centre.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-slate-100 tracking-tight">
            Manage Training Centres
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Click any training centre to inspect its trainers, batches, and topic completion progress.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-medium shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Training Centre
          </button>
        )}
      </div>

      {/* Search */}
      <div className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search centre name, city, or ID..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Centres Table */}
      <section className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {centreStats.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/95 border-b border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Centre ID</th>
                  <th className="py-3 px-4">Training Centre</th>
                  <th className="py-3 px-4">City</th>
                  <th className="py-3 px-3 text-right">Trainers</th>
                  <th className="py-3 px-3 text-right">Batches</th>
                  <th className="py-3 px-3 text-right">Active</th>
                  <th className="py-3 px-3 text-right">Completed</th>
                  <th className="py-3 px-3 text-right">Pending</th>
                  <th className="py-3 px-3 text-right">Completion</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {centreStats.map((row) => {
                  const isSelected = selectedCentreId === row.centre.id;
                  return (
                    <tr
                      key={row.centre.id}
                      onClick={() => setSelectedCentreId(isSelected ? null : row.centre.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {row.centre.centreCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-1.5">
                          <ChevronRight
                            className={`w-4 h-4 text-slate-400 transition-transform ${isSelected ? 'rotate-90 text-blue-600' : ''}`}
                          />
                          {row.centre.name}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{row.centre.city}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{row.totalTrainers}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{row.totalBatches}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{row.activeBatches}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                        {row.completedTopics}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {row.pendingTopics}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                        {row.percentage}%
                      </td>
                      <td className="py-3 px-4">
                        <EntityStatusLabel status={row.centre.status} />
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => openEditModal(row.centre, e)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={(e) => void handleToggleStatus(row.centre, e)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {row.centre.status === 'Active' ? 'Deactivate' : 'Reactivate'}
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
            icon={<Building2 className="w-5 h-5" />}
            title="No matching training centres"
            description="Adjust your search term or add a new training centre."
          />
        )}
      </section>

      {/* Selected Centre Drill-down Panel */}
      {selectedDetail && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100">
                {selectedDetail.centre.name} Training Centre Details
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedDetail.centre.centreCode} · {selectedDetail.centre.city} · Overall Completion: {selectedDetail.percentage}% ({selectedDetail.completedTopics}/{selectedDetail.totalAssigned})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCentreId(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              Close Details
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Assigned Trainers ({selectedDetail.trainersList.length})
              </h4>
              {selectedDetail.trainersList.length > 0 ? (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {selectedDetail.trainersList.map((t) => (
                    <div key={t.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{t.name}</p>
                        <p className="text-xs text-slate-500">{t.trainerCode}{t.email ? ` · ${t.email}` : ''}</p>
                      </div>
                      <EntityStatusLabel status={t.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">No trainers assigned to this centre yet.</p>
              )}
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Batches & Progress ({selectedDetail.batchesList.length})
              </h4>
              {selectedDetail.batchesList.length > 0 ? (
                <div className="space-y-3">
                  {selectedDetail.batchesList.map((b) => {
                    const recs = completions.filter((r) => r.batchId === b.id);
                    const done = recs.filter((r) => r.status === 'Completed').length;
                    const pct = calcCompletionPercent(done, recs.length);
                    return (
                      <div key={b.id} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {b.name} <span className="text-xs text-slate-500">({b.trainerName})</span>
                          </span>
                          <span className="font-mono text-xs tabular-nums font-semibold">
                            {pct}% ({done}/{recs.length})
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full bg-teal-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">No batches created for this centre yet.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Add / Edit Centre Modal */}
      <Modal
        open={modalOpen}
        title={editingCentre ? 'Edit Training Centre' : 'Add New Training Centre'}
        subtitle="Adding or updating a training centre never affects existing centres or their records."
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
              form="centre-form"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editingCentre ? 'Save Changes' : 'Add Centre'}
            </button>
          </>
        }
      >
        <form id="centre-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Training Centre ID *
            </label>
            <input
              type="text"
              required
              maxLength={32}
              value={centreCode}
              onChange={(e) => setCentreCode(e.target.value)}
              placeholder="e.g., CTR-PUN"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Training Centre Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Pune"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Pune"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Centre Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CentreStatus)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
