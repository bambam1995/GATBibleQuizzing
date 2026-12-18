import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, MapPin, Clock, BookOpen, Backpack, Plus, Pencil, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';

const EMPTY_FORM = {
  name: '',
  date: '',
  location: '',
  divisions: 'Beginner, Junior, Intermediate, Experienced',
  material_coverage: '',
  arrival_time: '8:00 AM',
  notes: '',
  packing_list: ''
};

export default function SchedulePage() {
  const { currentUser, socket, addToast } = useApp();
  const [tournaments, setTournaments] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadTournaments = useCallback(async () => {
    const data = await apiFetch('/api/tournaments');
    setTournaments(data);
  }, []);

  useEffect(() => {
    loadTournaments();
  }, [loadTournaments]);

  useEffect(() => {
    if (!socket) return;
    socket.on('tournaments:updated', loadTournaments);
    return () => socket.off('tournaments:updated', loadTournaments);
  }, [socket, loadTournaments]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (t) => {
    setEditingId(t.id);
    setForm({
      name: t.name,
      date: t.date,
      location: t.location,
      divisions: t.divisions,
      material_coverage: t.material_coverage,
      arrival_time: t.arrival_time,
      notes: t.notes || '',
      packing_list: t.packing_list || ''
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiFetch(`/api/tournaments/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form)
        });
        addToast({ type: 'success', title: 'Tournament Updated', body: form.name });
      } else {
        await apiFetch('/api/tournaments', {
          method: 'POST',
          body: JSON.stringify(form)
        });
        addToast({ type: 'success', title: 'Tournament Added', body: form.name });
      }
      setModalOpen(false);
      loadTournaments();
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    }
  };

  const handleDelete = async (t) => {
    if (!window.confirm(`Delete "${t.name}" from the tournament schedule?`)) return;
    await apiFetch(`/api/tournaments/${t.id}`, { method: 'DELETE' });
    addToast({ type: 'info', title: 'Tournament Removed', body: t.name });
    loadTournaments();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">UPCI Tournament Schedule</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dates, locations, material coverage, arrival times, and packing lists for the season.
          </p>
        </div>

        {currentUser.role === 'coach' && (
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-lg shadow-indigo-500/20"
          >
            <Plus className="w-4 h-4" /> Add Tournament
          </button>
        )}
      </div>

      <div className="space-y-4">
        {tournaments.map((t, idx) => (
          <div
            key={t.id}
            className="rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-5 transition relative overflow-hidden"
          >
            <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-indigo-500 to-sky-500" />
            <div className="pl-3 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[11px] font-bold">
                      Event #{idx + 1}
                    </span>
                    <span className="text-xs font-bold text-sky-300 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> {t.date}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-white mt-1.5">{t.name}</h3>
                </div>

                {currentUser.role === 'coach' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(t)}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(t)}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-slate-500 font-semibold">Location</div>
                    <div className="text-slate-200 font-medium mt-0.5">{t.location}</div>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 flex items-start gap-2">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-slate-500 font-semibold">Arrival Time</div>
                    <div className="text-slate-200 font-medium mt-0.5">{t.arrival_time}</div>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 flex items-start gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-slate-500 font-semibold">Material Coverage</div>
                    <div className="text-slate-200 font-medium mt-0.5">{t.material_coverage}</div>
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-400">
                <span className="font-bold text-slate-300">Divisions:</span> {t.divisions}
              </div>

              {t.notes && (
                <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-xl p-3">
                  <span className="font-bold text-indigo-300 mr-1.5">Coach Notes:</span>
                  {t.notes}
                </div>
              )}

              {t.packing_list && (
                <div className="flex items-start gap-2 text-xs text-slate-300">
                  <Backpack className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-200 mr-1.5">Packing List:</span>
                    {t.packing_list}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Tournament Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-white">
                {editingId ? 'Edit Tournament' : 'Add Tournament'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <label className="block">
                <span className="text-slate-400">Tournament Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-400">Date *</span>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Arrival Time</span>
                  <input
                    value={form.arrival_time}
                    onChange={(e) => setForm({ ...form, arrival_time: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-slate-400">Location *</span>
                <input
                  required
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-400">Divisions Competing</span>
                  <input
                    value={form.divisions}
                    onChange={(e) => setForm({ ...form, divisions: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Material Coverage</span>
                  <input
                    value={form.material_coverage}
                    onChange={(e) => setForm({ ...form, material_coverage: e.target.value })}
                    placeholder="e.g., Acts Chapters 1–4"
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-slate-400">Notes</span>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-400">Packing List</span>
                <input
                  value={form.packing_list}
                  onChange={(e) => setForm({ ...form, packing_list: e.target.value })}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0f172a] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
              >
                Save Tournament
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
