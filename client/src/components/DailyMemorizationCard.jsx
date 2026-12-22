import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Target,
  Sparkles,
  ListChecks,
  CheckCircle2,
  Circle,
  BookOpen,
  Trash2,
  Calendar,
  Search,
  X,
  TrendingUp,
  ChevronDown
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, MASTERY_META } from '../utils/api';

export default function DailyMemorizationCard({ quizzerId, canManage = false }) {
  const { socket, openStudyForVerse, progressVersion, versesVersion, addToast } = useApp();

  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  // Division Verse Picker Modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [noteInput, setNoteInput] = useState('');
  const [chapterFilter, setChapterFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [onlyUnmemorized, setOnlyUnmemorized] = useState(true);
  const [savingPicker, setSavingPicker] = useState(false);
  const [levelPickerItemId, setLevelPickerItemId] = useState(null);
  const [savingItemId, setSavingItemId] = useState(null);

  const loadPlan = useCallback(async () => {
    if (!quizzerId) {
      setPlan(null);
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch(`/api/daily-assignments/${quizzerId}`);
      setPlan(data);
    } catch {
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, [quizzerId]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan, progressVersion, versesVersion]);

  useEffect(() => {
    if (!socket) return;
    const onUpdated = (ev) => {
      if (!ev?.quizzer_id || ev.quizzer_id === quizzerId) {
        loadPlan();
      }
    };
    socket.on('assignments:updated', onUpdated);
    return () => socket.off('assignments:updated', onUpdated);
  }, [socket, quizzerId, loadPlan]);

  const chapters = useMemo(() => {
    if (!plan?.divisionVerses) return [];
    return [...new Set(plan.divisionVerses.map((v) => v.chapter))].sort((a, b) => a - b);
  }, [plan?.divisionVerses]);

  const filteredModalVerses = useMemo(() => {
    if (!plan?.divisionVerses) return [];
    return plan.divisionVerses.filter((v) => {
      if (onlyUnmemorized && v.mastery_level >= 3) return false;
      if (chapterFilter !== 'all' && v.chapter !== Number(chapterFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return v.reference.toLowerCase().includes(q) || v.text.toLowerCase().includes(q);
      }
      return true;
    });
  }, [plan?.divisionVerses, onlyUnmemorized, chapterFilter, search]);

  const openPicker = () => {
    if (!plan) return;
    setSelectedIds(plan.assignments.map((a) => a.verse_id));
    setNoteInput(plan.assignments[0]?.notes || '');
    setChapterFilter('all');
    setSearch('');
    setPickerOpen(true);
  };

  const handleSavePicker = async () => {
    setSavingPicker(true);
    try {
      const updated = await apiFetch(`/api/daily-assignments/${quizzerId}`, {
        method: 'PUT',
        body: JSON.stringify({
          verse_ids: selectedIds,
          date: plan.date,
          notes: noteInput
        })
      });
      setPlan(updated);
      setPickerOpen(false);
      setPlanOpen(true);
      addToast({
        type: 'success',
        title: 'Daily Plan Updated',
        body: `Assigned ${selectedIds.length} verse(s) for ${updated.quizzer.name} today.`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingPicker(false);
    }
  };

  const handleAutoPick = async () => {
    if (!plan) return;
    setAutoBusy(true);
    try {
      const count = Math.max(1, plan.pacing.recommendedPerDay || 2);
      const updated = await apiFetch(`/api/daily-assignments/${quizzerId}/auto-pick`, {
        method: 'POST',
        body: JSON.stringify({ count, date: plan.date })
      });
      setPlan(updated);
      setPlanOpen(true);
      addToast({
        type: 'success',
        title: 'Auto-Picked Today\'s Verses',
        body: `Added next ${count} unmemorized ${updated.quizzer.division} verse(s) for 80% tournament pace.`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Auto-Pick Failed', body: err.message });
    } finally {
      setAutoBusy(false);
    }
  };

  const handleToggleItem = async (item) => {
    if (item.status !== 'completed') {
      setLevelPickerItemId((prev) => (prev === item.id ? null : item.id));
      return;
    }
    setSavingItemId(item.id);
    try {
      await apiFetch(`/api/daily-assignments/item/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'pending' })
      });
      setLevelPickerItemId(null);
      loadPlan();
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setSavingItemId(null);
    }
  };

  const handleCompleteWithLevel = async (item, level) => {
    setSavingItemId(item.id);
    try {
      await apiFetch(`/api/daily-assignments/item/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed', mastery_level: level })
      });
      setLevelPickerItemId(null);
      loadPlan();
      addToast({
        type: 'success',
        title: `${item.reference} Saved — Level ${level} (${MASTERY_META[level]?.short || `L${level}`})`,
        body: 'Marked done in today\'s memorization plan.',
        duration: 3000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setSavingItemId(null);
    }
  };

  const handleRemoveItem = async (itemId) => {
    try {
      await apiFetch(`/api/daily-assignments/item/${itemId}`, { method: 'DELETE' });
      loadPlan();
    } catch (err) {
      addToast({ type: 'error', title: 'Remove Failed', body: err.message });
    }
  };

  if (!quizzerId) return null;
  if (loading && !plan) {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 text-xs text-slate-400">
        Loading division pacing & today&apos;s memorization plan...
      </div>
    );
  }
  if (!plan) return null;

  const { pacing, firstTournament, assignments, quizzer } = plan;
  const completedToday = assignments.filter((a) => a.status === 'completed').length;

  return (
    <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 sm:p-5 space-y-4 sm:space-y-5 shadow-xl">
      {/* SECTION 1: 80% BY FIRST TOURNAMENT PACING METER */}
      <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-white">
              <Target className="w-4 h-4 text-emerald-400" />
              80% by First Tournament Goal
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[11px] font-bold">
              {quizzer.division} Division
            </span>
          </div>

          {pacing.hit80Goal ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold">
              <CheckCircle2 className="w-3.5 h-3.5" /> 80% Goal Reached!
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
              <TrendingUp className="w-3.5 h-3.5" /> Pace Needed: {pacing.recommendedPerDay} verse{pacing.recommendedPerDay === 1 ? '' : 's'} / day
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-sky-400" />
            {firstTournament
              ? `${firstTournament.name} (${firstTournament.date}) • ${pacing.daysUntilTournament} day(s) left`
              : 'No tournament scheduled yet (30-day default window)'}
          </span>
          <span className="text-slate-200 font-bold">
            {pacing.memorizedCount} / {pacing.target80Count} verses memorized ({pacing.currentPct}% of {pacing.totalDivisionVerses})
          </span>
        </div>

        {/* Progress Bar with Vertical 80% Goal Marker */}
        <div className="relative w-full h-3.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              pacing.hit80Goal ? 'bg-emerald-500' : 'bg-gradient-to-r from-indigo-500 to-sky-400'
            }`}
            style={{ width: `${Math.min(100, pacing.currentPct)}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
            style={{ left: '80%' }}
            title="80% Tournament Readiness Target"
          />
        </div>
        <div className="flex justify-between text-[10px] text-slate-500 font-semibold">
          <span>0%</span>
          <span className="text-amber-400">80% Target ({pacing.target80Count} verses at L3–L4)</span>
          <span>100%</span>
        </div>
      </div>

      {/* SECTION 2: TODAY'S MEMORIZATION PLAN (Collapsible Dropdown) */}
      <div className="rounded-xl bg-[#0b0f19]/70 border border-slate-800/90 p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setPlanOpen((o) => !o)}
            className="flex items-start gap-2.5 text-left flex-1 min-w-0 group"
          >
            <ChevronDown
              className={`w-4 h-4 text-slate-400 group-hover:text-white mt-1 shrink-0 transition-transform ${
                planOpen ? 'rotate-180' : ''
              }`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ListChecks className="w-4 h-4 text-sky-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  Today&apos;s Memorization Plan for {quizzer.name}
                </h3>
                {assignments.length > 0 ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      completedToday >= assignments.length
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    {completedToday}/{assignments.length} done{completedToday >= assignments.length ? ' ✓' : ''}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-400">
                    0 assigned
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {planOpen ? 'Click to collapse list' : 'Click to view or check off assigned verses'}
              </p>
            </div>
          </button>

          {canManage && (
            <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                disabled={autoBusy || pacing.remainingTo80 === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  handleAutoPick();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/40 text-amber-300 text-xs font-bold"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {autoBusy ? 'Picking...' : `Auto-Pick Today (${Math.max(1, pacing.recommendedPerDay)})`}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openPicker();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow"
              >
                <ListChecks className="w-3.5 h-3.5 shrink-0" /> Set Today&apos;s Verses
              </button>
            </div>
          )}
        </div>

        {planOpen && (assignments.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
            {canManage
              ? 'No verses assigned for today yet. Click "Auto-Pick Today" or "Set Today\'s Verses" above!'
              : 'No verses assigned by your parent yet today. Check Needs Attention or Practice in Study Hub!'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {assignments.map((a) => {
              const isDone = a.status === 'completed';
              const meta = MASTERY_META[a.mastery_level] || MASTERY_META[1];
              return (
                <div
                  key={a.id}
                  className={`rounded-xl border p-3.5 space-y-3 transition ${
                    isDone
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        disabled={savingItemId === a.id}
                        onClick={() => handleToggleItem(a)}
                        className="mt-0.5 text-slate-400 hover:text-emerald-400 disabled:opacity-50 shrink-0"
                        title={isDone ? 'Mark pending' : 'Choose level & mark completed'}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-extrabold text-sm ${isDone ? 'line-through text-slate-400' : 'text-white'}`}>
                            {a.reference}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLevelPickerItemId((prev) => (prev === a.id ? null : a.id))}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border hover:opacity-90 cursor-pointer ${meta.bg} ${meta.border} ${meta.color}`}
                            title="Tap to change mastery level"
                          >
                            {meta.short}
                          </button>
                          <span className="text-[10px] text-slate-500">{a.division_tag}</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 line-clamp-2">{a.text}</p>
                        {a.notes && (
                          <div className="text-[11px] text-amber-300/90 mt-1">
                            Note ({a.assigned_by_name}): {a.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => openStudyForVerse(a.verse_id, quizzerId)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-bold"
                      >
                        <BookOpen className="w-3.5 h-3.5" /> Study Now
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(a.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                          title="Remove from today's plan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {levelPickerItemId === a.id && (
                    <div className="rounded-xl bg-[#0b0f19] border border-slate-700/80 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-200">
                          Choose mastery level to record &amp; mark done:
                        </span>
                        <button
                          type="button"
                          onClick={() => setLevelPickerItemId(null)}
                          className="text-slate-400 hover:text-white font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { level: 1, label: 'L1 Exposed', sub: 'First time', cls: 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200' },
                          { level: 2, label: 'L2 Familiar', sub: 'Partial', cls: 'border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200' },
                          { level: 3, label: 'L3 Recitable', sub: 'Full w/ pauses', cls: 'border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200' },
                          { level: 4, label: 'L4 Quiz-Ready', sub: 'Automatic', cls: 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200' }
                        ].map((opt) => (
                          <button
                            key={opt.level}
                            type="button"
                            disabled={savingItemId === a.id}
                            onClick={() => handleCompleteWithLevel(a, opt.level)}
                            className={`rounded-lg border px-2.5 py-2 text-left transition disabled:opacity-50 ${opt.cls}`}
                          >
                            <div className="text-[11px] font-black">{opt.label}</div>
                            <div className="text-[10px] opacity-80">{opt.sub}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* DIVISION VERSE PICKER MODAL (Parent & Coach) */}
      {pickerOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white text-base">
                  Set Today&apos;s Verses — {quizzer.name} ({quizzer.division})
                </h3>
                <p className="text-xs text-slate-400">
                  Pace needed for 80% by first tournament: {pacing.recommendedPerDay} verse(s)/day
                </p>
              </div>
              <button onClick={() => setPickerOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-800 space-y-3 bg-[#0f172a]">
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search reference or text..."
                    className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
                  />
                </div>
                <select
                  value={chapterFilter}
                  onChange={(e) => setChapterFilter(e.target.value)}
                  className="bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="all">All Chapters</option>
                  {chapters.map((c) => (
                    <option key={c} value={c}>Chapter {c}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyUnmemorized}
                    onChange={(e) => setOnlyUnmemorized(e.target.checked)}
                    className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                  />
                  Unmemorized Only (L1–L2)
                </label>
              </div>

              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Optional note for your child (e.g., Phrase-Chaining 10x before dinner!)"
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {filteredModalVerses.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No matching verses in this filter. Try unchecking &quot;Unmemorized Only&quot;.
                </div>
              ) : (
                filteredModalVerses.map((v) => {
                  const checked = selectedIds.includes(v.verse_id);
                  const meta = MASTERY_META[v.mastery_level] || MASTERY_META[1];
                  return (
                    <label
                      key={v.verse_id}
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                        checked
                          ? 'bg-indigo-600/15 border-indigo-500/50'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            checked ? prev.filter((id) => id !== v.verse_id) : [...prev, v.verse_id]
                          )
                        }
                        className="mt-0.5 rounded border-slate-600 text-indigo-500 bg-slate-900"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-white">{v.reference}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.bg} ${meta.border} ${meta.color}`}>
                            {meta.short}
                          </span>
                          <span className="text-[10px] text-slate-500">{v.division_tag}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{v.text}</p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0f172a] flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">
                {selectedIds.length} verse(s) selected for today
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingPicker}
                  onClick={handleSavePicker}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                >
                  {savingPicker ? 'Saving...' : `Save Today's Plan (${selectedIds.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
