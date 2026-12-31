import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Calendar,
  CalendarPlus,
  MapPin,
  Clock,
  BookOpen,
  Backpack,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, getDeviceMapsUrl } from '../utils/api';
import { downloadTournamentIcs, getGoogleCalendarUrl } from '../utils/calendar';

function getTournamentSection(divisionsText) {
  const d = String(divisionsText || '').toLowerCase();
  const isJbq = d.includes('beginner') || d.includes('junior');
  const isSbq = d.includes('intermediate') || d.includes('experienced');
  if (isJbq && isSbq) return 'both';
  if (isJbq) return 'jbq';
  if (isSbq) return 'sbq';
  return 'both';
}

function formatDisplayDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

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
  const [divisionFilter, setDivisionFilter] = useState('all'); // 'all' | 'jbq' | 'sbq'
  const [syncing, setSyncing] = useState(false);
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

  const handleSyncNtx = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch('/api/tournaments/sync-ntx-2027', { method: 'POST' });
      if (Array.isArray(res?.tournaments)) {
        setTournaments(res.tournaments);
      } else {
        await loadTournaments();
      }
      const insCount = Number(res?.inserted || 0);
      const updCount = Number(res?.updated || 0);
      if (insCount > 0 || updCount > 0) {
        const parts = [];
        if (insCount > 0) parts.push(`added ${insCount}`);
        if (updCount > 0) parts.push(`updated ${updCount}`);
        addToast({
          type: 'success',
          title: 'NTX UPCI 2027 Calendar Synced',
          body: `Schedule ${parts.join(' and ')} official event${insCount + updCount === 1 ? '' : 's'}${res.removedLegacy ? ` (replaced ${res.removedLegacy} placeholder${res.removedLegacy === 1 ? '' : 's'})` : ''}.`
        });
      } else {
        addToast({
          type: 'info',
          title: 'Schedule Up to Date',
          body: 'All 14 official North Texas District UPCI 2027 events are already up to date on your schedule.'
        });
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Sync Failed', body: err.message });
    } finally {
      setSyncing(false);
    }
  };

  const counts = useMemo(() => {
    let jbq = 0;
    let sbq = 0;
    for (const t of tournaments) {
      const sec = getTournamentSection(t.divisions);
      if (sec === 'jbq' || sec === 'both') jbq += 1;
      if (sec === 'sbq' || sec === 'both') sbq += 1;
    }
    return { all: tournaments.length, jbq, sbq };
  }, [tournaments]);

  const filteredTournaments = useMemo(() => {
    if (divisionFilter === 'all') return tournaments;
    return tournaments.filter((t) => {
      const sec = getTournamentSection(t.divisions);
      return sec === divisionFilter || sec === 'both';
    });
  }, [tournaments, divisionFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">UPCI Tournament Schedule</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dates, locations, material coverage, arrival times, and packing lists for the 2027 season.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filteredTournaments.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const suffix = divisionFilter === 'all' ? 'all' : divisionFilter;
                downloadTournamentIcs(
                  filteredTournaments,
                  `sword-drills-2027-${suffix}.ics`,
                  `Sword Drills — UPCI 2027 (${suffix.toUpperCase()})`
                );
                addToast({
                  type: 'success',
                  title: 'Season Calendar Downloaded',
                  body: `Saved ${filteredTournaments.length} event${filteredTournaments.length === 1 ? '' : 's'} — open the .ics file to add them to your calendar.`
                });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-bold text-sky-200"
              title="Download all visible tournaments into your phone or computer calendar"
            >
              <CalendarPlus className="w-3.5 h-3.5" /> Add All to Calendar
            </button>
          )}

          {currentUser.role === 'coach' && (
            <>
              <button
                type="button"
                onClick={handleSyncNtx}
                disabled={syncing}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-bold text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync NTX UPCI 2027'}
              </button>
              <button
                onClick={openAdd}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-lg shadow-indigo-500/20"
              >
                <Plus className="w-4 h-4" /> Add Tournament
              </button>
            </>
          )}
        </div>
      </div>

      {/* North Texas District UPCI Calendar Info Strip */}
      <div className="rounded-2xl bg-[#0f172a] border border-slate-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="text-slate-300">
          <span className="font-bold text-white">North Texas District UPCI — 2027 Psalms Season</span>
          <span className="mx-2 text-slate-600">•</span>
          <span>NTX SBQ Coordinator: Tim &amp; Marla Jacobs (</span>
          <a
            href="mailto:brotmj@gmail.com"
            className="text-sky-400 hover:text-sky-300 underline"
          >
            brotmj@gmail.com
          </a>
          <span>)</span>
        </div>
        <a
          href="https://ntxupci.weebly.com/calendar.html"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-indigo-300 hover:text-indigo-200 font-bold shrink-0"
        >
          Official NTX UPCI Calendar <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Division Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `All (${counts.all})` },
          { id: 'jbq', label: `Junior / Beginner (JBQ) (${counts.jbq})` },
          { id: 'sbq', label: `Senior / Interm. & Exp. (SBQ) (${counts.sbq})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setDivisionFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              divisionFilter === tab.id
                ? tab.id === 'jbq'
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                  : tab.id === 'sbq'
                  ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                  : 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filteredTournaments.length === 0 ? (
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center text-xs text-slate-500">
            No tournaments match this filter yet.
          </div>
        ) : (
          filteredTournaments.map((t, idx) => {
            const section = getTournamentSection(t.divisions);
            return (
              <div
                key={t.id}
                className="rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-5 transition relative overflow-hidden"
              >
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                    section === 'jbq'
                      ? 'bg-gradient-to-b from-emerald-500 to-teal-500'
                      : section === 'sbq'
                      ? 'bg-gradient-to-b from-indigo-500 to-violet-500'
                      : 'bg-gradient-to-b from-indigo-500 to-sky-500'
                  }`}
                />
                <div className="pl-3 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[11px] font-bold">
                          Event #{idx + 1}
                        </span>
                        {section === 'jbq' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold uppercase">
                            JBQ
                          </span>
                        )}
                        {section === 'sbq' && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[10px] font-extrabold uppercase">
                            SBQ
                          </span>
                        )}
                        <span className="text-xs font-bold text-sky-300 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" /> {formatDisplayDate(t.date)}
                        </span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-extrabold text-white mt-1.5">{t.name}</h3>
                    </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadTournamentIcs(t);
                      addToast({
                        type: 'success',
                        title: 'Calendar Invite Downloaded',
                        body: `Open the .ics file to add "${t.name}" to your calendar.`
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-bold text-sky-200 transition"
                    title="Download .ics file for Apple, Outlook, or Android Calendar"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" /> Add to Calendar
                  </button>
                  {(() => {
                    const gcalUrl = getGoogleCalendarUrl(t);
                    if (!gcalUrl) return null;
                    return (
                      <a
                        href={gcalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition"
                        title="Open directly in Google Calendar"
                      >
                        Google Cal <ExternalLink className="w-3 h-3" />
                      </a>
                    );
                  })()}
                  {currentUser.role === 'coach' && (
                    <>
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
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {(() => {
                  const mapsUrl = getDeviceMapsUrl(t.location);
                  if (mapsUrl) {
                    const isHttp = /^https?:\/\//i.test(mapsUrl);
                    return (
                      <a
                        href={mapsUrl}
                        {...(isHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        className="rounded-xl bg-slate-900/80 hover:bg-slate-800/90 border border-slate-800 hover:border-rose-500/50 p-3 flex items-start gap-2 transition group cursor-pointer"
                        title="Open location in your default Maps app"
                      >
                        <MapPin className="w-4 h-4 text-rose-400 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold">Location</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 group-hover:text-rose-200">
                              Open in Maps <ExternalLink className="w-3 h-3" />
                            </span>
                          </div>
                          <div className="text-slate-200 group-hover:text-white font-medium mt-0.5 underline decoration-slate-700 group-hover:decoration-rose-400/70 underline-offset-2">
                            {t.location}
                          </div>
                        </div>
                      </a>
                    );
                  }
                  return (
                    <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-slate-500 font-semibold">Location</div>
                        <div className="text-slate-200 font-medium mt-0.5">{t.location}</div>
                      </div>
                    </div>
                  );
                })()}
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
            );
          })
        )}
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
