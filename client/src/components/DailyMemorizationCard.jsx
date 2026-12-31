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
  ChevronDown,
  Gamepad2,
  Trophy
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, MASTERY_META, formatVerseRef } from '../utils/api';
import { getNeedToReviewVerses } from '../utils/review';
import {
  filterVersesForTournament,
  getMatchingTournamentsForDivision,
  pickDefaultTournament
} from '../utils/tournamentMaterial';

const ASSIGNABLE_GAMES = [
  { id: 'buzzer', label: '🎙️ Quizmaster Buzzer Drill' },
  { id: 'quotecomp', label: '✍️ Quotation Completion Sprint' },
  { id: 'accordingto', label: '📋 "According To" & Multi-Part Match' },
  { id: 'referee', label: '⚖️ UPCI Rules & PoI Referee' },
  { id: 'uniquebeg', label: '🔤 Unique Beginnings Match' },
  { id: 'jumpword', label: '⚡ Jump Word Blitz (1x)' },
  { id: 'crossref', label: '🔀 Cross-Ref Showdown (2x/3x)' },
  { id: 'rush', label: '🌧️ Verse Rush' },
  { id: 'climb', label: '⛰️ Verse Climb' },
  { id: 'clock', label: '⏱️ Beat the Clock' },
  { id: 'snake', label: '🐍 Verse Snake' }
];

export default function DailyMemorizationCard({ quizzerId, canManage = false }) {
  const {
    currentUser,
    socket,
    openStudyForVerse,
    openStudyForChapter,
    launchAssignedGame,
    progressVersion,
    versesVersion,
    addToast
  } = useApp();
  const isBeginnerQuizzer =
    currentUser?.role === 'quizzer' &&
    String(currentUser?.division || '').trim().toLowerCase() === 'beginner';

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

  // Assign Chapter / Game Modal State
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskTab, setTaskTab] = useState('chapter'); // 'chapter' | 'game'
  const [taskChapter, setTaskChapter] = useState('');
  const [taskAlsoAddVerses, setTaskAlsoAddVerses] = useState(false);
  const [taskGameType, setTaskGameType] = useState('uniquebeg');
  const [taskGameScope, setTaskGameScope] = useState('all'); // 'all' | 'tournament' | 'review'
  const [taskGameChapters, setTaskGameChapters] = useState([]);
  const [taskGameLevels, setTaskGameLevels] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [taskTournamentId, setTaskTournamentId] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState(null);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    apiFetch('/api/tournaments')
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setTournaments(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canManage]);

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

  const needToReviewList = useMemo(
    () => getNeedToReviewVerses(plan?.divisionVerses || []),
    [plan?.divisionVerses]
  );

  const matchingTournaments = useMemo(
    () => getMatchingTournamentsForDivision(tournaments, plan?.quizzer?.division),
    [tournaments, plan?.quizzer?.division]
  );

  const selectedTaskTournament = useMemo(() => {
    return (
      matchingTournaments.find((t) => String(t.id) === String(taskTournamentId)) ||
      pickDefaultTournament(matchingTournaments, plan?.quizzer?.division) ||
      null
    );
  }, [matchingTournaments, taskTournamentId, plan?.quizzer?.division]);

  const taskTournamentResult = useMemo(
    () => filterVersesForTournament(plan?.divisionVerses || [], selectedTaskTournament, plan?.quizzer?.division),
    [plan?.divisionVerses, selectedTaskTournament, plan?.quizzer?.division]
  );

  const taskGameBaseVerses = useMemo(() => {
    let base = plan?.divisionVerses || [];
    if (taskGameScope === 'review') base = needToReviewList;
    else if (taskGameScope === 'tournament') base = taskTournamentResult.verses;
    return taskGameChapters.length > 0
      ? base.filter((v) => taskGameChapters.includes(v.chapter))
      : base;
  }, [taskGameScope, needToReviewList, taskTournamentResult.verses, plan?.divisionVerses, taskGameChapters]);

  const taskGameLevelCounts = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const v of taskGameBaseVerses) {
      const lvl = Number(v.mastery_level || 1);
      c[lvl] = (c[lvl] || 0) + 1;
    }
    return c;
  }, [taskGameBaseVerses]);

  const taskGameMatchCount = useMemo(() => {
    if (taskGameLevels.length === 0) return taskGameBaseVerses.length;
    return taskGameBaseVerses.filter((v) => taskGameLevels.includes(Number(v.mastery_level || 1))).length;
  }, [taskGameBaseVerses, taskGameLevels]);

  const filteredModalVerses = useMemo(() => {
    if (!plan?.divisionVerses) return [];
    return plan.divisionVerses.filter((v) => {
      if (onlyUnmemorized && v.mastery_level >= 4) return false;
      if (chapterFilter !== 'all' && v.chapter !== Number(chapterFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return formatVerseRef(v).toLowerCase().includes(q) || v.text.toLowerCase().includes(q);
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
      if (isBeginnerQuizzer) {
        setSavingItemId(item.id);
        try {
          await apiFetch(`/api/daily-assignments/item/${item.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'completed' })
          });
          setLevelPickerItemId(null);
          loadPlan();
          addToast({
            type: 'success',
            title: `${formatVerseRef(item)} Marked Done!`,
            body: 'Your parent will set your mastery level.',
            duration: 3000
          });
        } catch (err) {
          addToast({ type: 'error', title: 'Update Failed', body: err.message });
        } finally {
          setSavingItemId(null);
        }
        return;
      }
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
        title: `${formatVerseRef(item)} Saved — Level ${level} (${MASTERY_META[level]?.short || `L${level}`})`,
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

  const openAssignTaskModal = (initialTab = 'chapter') => {
    setTaskTab(initialTab);
    setTaskChapter(chapters[0] ? String(chapters[0]) : '');
    setTaskAlsoAddVerses(false);
    setTaskGameType('uniquebeg');
    setTaskGameScope('all');
    const defT = pickDefaultTournament(tournaments, plan?.quizzer?.division);
    setTaskTournamentId(defT ? String(defT.id) : '');
    setTaskGameChapters([]);
    setTaskGameLevels([]);
    setTaskNotes('');
    setTaskModalOpen(true);
    if (tournaments.length === 0) {
      apiFetch('/api/tournaments')
        .then((rows) => {
          if (Array.isArray(rows)) {
            setTournaments(rows);
            const first = pickDefaultTournament(rows, plan?.quizzer?.division);
            if (first) setTaskTournamentId(String(first.id));
          }
        })
        .catch(() => {});
    }
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!plan) return;
    setSavingTask(true);
    try {
      const book = plan.divisionVerses?.[0]?.book || '';
      if (taskTab === 'chapter') {
        const ch = Number(taskChapter);
        if (!ch) throw new Error('Pick a chapter to assign.');
        const updated = await apiFetch(`/api/daily-tasks/${quizzerId}`, {
          method: 'POST',
          body: JSON.stringify({
            task_type: 'chapter',
            chapter: ch,
            book,
            notes: taskNotes.trim(),
            date: plan.date
          })
        });
        setPlan(updated);

        if (taskAlsoAddVerses) {
          const chVerseIds = (plan.divisionVerses || [])
            .filter((v) => v.chapter === ch)
            .map((v) => v.verse_id);
          const merged = [...new Set([...(updated.assignments || []).map((a) => a.verse_id), ...chVerseIds])];
          const withVerses = await apiFetch(`/api/daily-assignments/${quizzerId}`, {
            method: 'PUT',
            body: JSON.stringify({ verse_ids: merged, date: plan.date, notes: taskNotes.trim() })
          });
          setPlan(withVerses);
        }
        addToast({
          type: 'success',
          title: `Chapter ${ch} Assigned!`,
          body: `Added to ${plan.quizzer.name}'s plan for today.`
        });
      } else {
        const updated = await apiFetch(`/api/daily-tasks/${quizzerId}`, {
          method: 'POST',
          body: JSON.stringify({
            task_type: 'game',
            game_type: taskGameType,
            scope: {
              scope: taskGameScope,
              chapters: taskGameChapters,
              levels: taskGameLevels,
              book,
              tournament_id:
                taskGameScope === 'tournament' && selectedTaskTournament
                  ? Number(selectedTaskTournament.id)
                  : null,
              tournament_name:
                taskGameScope === 'tournament' && selectedTaskTournament
                  ? selectedTaskTournament.name
                  : ''
            },
            notes: taskNotes.trim(),
            date: plan.date
          })
        });
        setPlan(updated);
        addToast({
          type: 'success',
          title: 'Review Game Assigned!',
          body: `Added to ${plan.quizzer.name}'s plan for today.`
        });
      }
      setTaskModalOpen(false);
      setPlanOpen(true);
    } catch (err) {
      addToast({ type: 'error', title: 'Assign Failed', body: err.message });
    } finally {
      setSavingTask(false);
    }
  };

  const handleToggleTask = async (task) => {
    setBusyTaskId(task.id);
    try {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      await apiFetch(`/api/daily-tasks/item/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      loadPlan();
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleRemoveTask = async (taskId) => {
    try {
      await apiFetch(`/api/daily-tasks/item/${taskId}`, { method: 'DELETE' });
      loadPlan();
    } catch (err) {
      addToast({ type: 'error', title: 'Remove Failed', body: err.message });
    }
  };

  const handleToggleWholeChapterInPicker = () => {
    if (chapterFilter === 'all' || !plan?.divisionVerses) return;
    const ch = Number(chapterFilter);
    const chIds = plan.divisionVerses.filter((v) => v.chapter === ch).map((v) => v.verse_id);
    if (!chIds.length) return;
    const allSelected = chIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !chIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...chIds])]);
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

  const { pacing, firstTournament, assignments, tasks = [], quizzer } = plan;
  const completedVersesToday = assignments.filter((a) => a.status === 'completed').length;
  const completedTasksToday = tasks.filter((t) => t.status === 'completed').length;
  const totalItemsToday = assignments.length + tasks.length;
  const completedItemsToday = completedVersesToday + completedTasksToday;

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
            {pacing.masteredCount ?? pacing.memorizedCount} / {pacing.target80Count} verses at L4 ({pacing.currentPct}% of {pacing.totalDivisionVerses})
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
          <span className="text-amber-400">80% Target ({pacing.target80Count} verses at L4)</span>
          <span>100%</span>
        </div>
      </div>

      {/* SECTION 2: TODAY'S MEMORIZATION PLAN (Collapsible Dropdown) */}
      <div className="rounded-xl bg-[#0b0f19]/70 border border-slate-800/90 p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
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
                {totalItemsToday > 0 ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      completedItemsToday >= totalItemsToday
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    {completedItemsToday}/{totalItemsToday} done{completedItemsToday >= totalItemsToday ? ' ✓' : ''}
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
            <div className="grid grid-cols-2 sm:flex flex-wrap gap-2 w-full sm:w-auto shrink-0">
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
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openAssignTaskModal('chapter');
                }}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold"
              >
                <Gamepad2 className="w-3.5 h-3.5 shrink-0" /> Assign Chapter / Game
              </button>
            </div>
          )}
        </div>

        {planOpen && (totalItemsToday === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
            {canManage
              ? 'No verses, chapters, or games assigned for today yet. Use the buttons above to set today\'s plan!'
              : 'No verses, chapters, or games assigned yet today. Check Needs Attention or Practice in Study Hub!'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {tasks.map((t) => {
              const isDone = t.status === 'completed';
              const isChapter = t.task_type === 'chapter';
              return (
                <div
                  key={`task-${t.id}`}
                  className={`rounded-xl border p-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isDone
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : isChapter
                      ? 'bg-emerald-950/20 border-emerald-500/30 hover:border-emerald-400/50'
                      : 'bg-indigo-950/25 border-indigo-500/30 hover:border-indigo-400/50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={busyTaskId === t.id}
                      onClick={() => handleToggleTask(t)}
                      className="mt-0.5 text-slate-400 hover:text-emerald-400 disabled:opacity-50 shrink-0"
                      title={isDone ? 'Mark pending' : 'Mark completed'}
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
                          {isChapter ? '📖' : '🎮'} {t.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isChapter
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300'
                          }`}
                        >
                          {isChapter ? 'Chapter Assignment' : 'Assigned Game'}
                        </span>
                      </div>
                      {!isChapter && (t.scope?.scope === 'review' || t.scope?.chapters?.length > 0 || t.scope?.levels?.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {t.scope?.scope === 'review' && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/35 text-[10px] font-semibold text-sky-200">
                              Need to Review
                            </span>
                          )}
                          {t.scope?.chapters?.length > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-semibold text-emerald-300">
                              Ch. {t.scope.chapters.join(', ')}
                            </span>
                          )}
                          {t.scope?.levels?.length > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-semibold text-sky-300">
                              {t.scope.levels.map((l) => `L${l}`).join(' + ')}
                            </span>
                          )}
                        </div>
                      )}
                      {t.notes && (
                        <div className="text-[11px] text-amber-300/90 mt-1">
                          Note ({t.assigned_by_name}): {t.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                    {isChapter ? (
                      <button
                        type="button"
                        onClick={() => openStudyForChapter(t.chapter, quizzerId, 'memorize')}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold"
                      >
                        <BookOpen className="w-3.5 h-3.5" /> Study Ch. {t.chapter}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => launchAssignedGame(t, quizzerId)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-bold"
                      >
                        <Gamepad2 className="w-3.5 h-3.5" /> Play Game
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTask(t.id)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                        title="Remove assigned task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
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
                            {formatVerseRef(a)}
                          </span>
                          {isBeginnerQuizzer ? (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.bg} ${meta.border} ${meta.color}`}>
                              {meta.short}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setLevelPickerItemId((prev) => (prev === a.id ? null : a.id))}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border hover:opacity-90 cursor-pointer ${meta.bg} ${meta.border} ${meta.color}`}
                              title="Tap to change mastery level"
                            >
                              {meta.short}
                            </button>
                          )}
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

                  {!isBeginnerQuizzer && levelPickerItemId === a.id && (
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
                {chapterFilter !== 'all' && (() => {
                  const chNum = Number(chapterFilter);
                  const chIds = (plan.divisionVerses || []).filter((v) => v.chapter === chNum).map((v) => v.verse_id);
                  const allChecked = chIds.length > 0 && chIds.every((id) => selectedIds.includes(id));
                  return (
                    <button
                      type="button"
                      onClick={handleToggleWholeChapterInPicker}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                        allChecked
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30'
                      }`}
                    >
                      {allChecked ? `Uncheck Ch. ${chNum}` : `Select Whole Ch. ${chNum} (${chIds.length}v)`}
                    </button>
                  );
                })()}
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyUnmemorized}
                    onChange={(e) => setOnlyUnmemorized(e.target.checked)}
                    className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                  />
                  Not L4 Yet (L1–L3)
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
                          <span className="text-xs font-extrabold text-white">{formatVerseRef(v)}</span>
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

      {/* ASSIGN CHAPTER / REVIEW GAME MODAL (Parent & Coach) */}
      {taskModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTask}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white text-base">
                  Assign Chapter or Game — {quizzer.name}
                </h3>
                <p className="text-xs text-slate-400">
                  {quizzer.division} Division • Shows up with a 1-tap launch button in today&apos;s plan.
                </p>
              </div>
              <button type="button" onClick={() => setTaskModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-1.5 bg-[#0b0f19] border border-slate-800 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setTaskTab('chapter')}
                  className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                    taskTab === 'chapter' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" /> Assign Chapter
                </button>
                <button
                  type="button"
                  onClick={() => setTaskTab('game')}
                  className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                    taskTab === 'game' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" /> Assign Game
                </button>
              </div>

              {taskTab === 'chapter' ? (
                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-300">Which chapter should {quizzer.name} study?</span>
                    <select
                      value={taskChapter}
                      onChange={(e) => setTaskChapter(e.target.value)}
                      className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white"
                      required
                    >
                      {chapters.map((c) => {
                        const cnt = (plan.divisionVerses || []).filter((v) => v.chapter === c).length;
                        return (
                          <option key={c} value={String(c)}>
                            Chapter {c} ({cnt} verses)
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#0b0f19] border border-slate-800 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={taskAlsoAddVerses}
                      onChange={(e) => setTaskAlsoAddVerses(e.target.checked)}
                      className="mt-0.5 rounded border-slate-600 text-emerald-500 bg-slate-900"
                    />
                    <span>
                      <strong className="text-white">Also add all verses in Chapter {taskChapter || '—'}</strong> to today&apos;s individual verse checklist.
                    </span>
                  </label>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-300">Choose Game</span>
                    <select
                      value={taskGameType}
                      onChange={(e) => setTaskGameType(e.target.value)}
                      className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white"
                    >
                      {ASSIGNABLE_GAMES.map((g) => (
                        <option key={g.id} value={g.id}>{g.label}</option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setTaskGameScope('all')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold ${
                        taskGameScope === 'all'
                          ? 'bg-indigo-600/25 border-indigo-400 text-white'
                          : 'bg-[#0b0f19] border-slate-800 text-slate-400'
                      }`}
                    >
                      Full Division Pool ({(plan?.divisionVerses || []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskGameScope('tournament')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 ${
                        taskGameScope === 'tournament'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-[#0b0f19] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">Tournament ({taskTournamentResult.verses.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskGameScope('review')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold ${
                        taskGameScope === 'review'
                          ? 'bg-sky-600/25 border-sky-400 text-white'
                          : 'bg-[#0b0f19] border-slate-800 text-slate-400'
                      }`}
                    >
                      Need to Review ({needToReviewList.length})
                    </button>
                  </div>

                  {taskGameScope === 'tournament' && (
                    <div className="rounded-xl bg-[#0b0f19] border border-amber-500/35 p-2.5 space-y-1.5">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                          <Trophy className="w-3 h-3" /> Select Tournament Material
                        </span>
                        {matchingTournaments.length === 0 ? (
                          <div className="text-xs text-slate-400 py-1">
                            No scheduled tournaments match {plan?.quizzer?.division || 'this'} division yet — using full division pool.
                          </div>
                        ) : (
                          <select
                            value={selectedTaskTournament ? String(selectedTaskTournament.id) : ''}
                            onChange={(e) => setTaskTournamentId(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold text-white"
                          >
                            {matchingTournaments.map((t) => {
                              const res = filterVersesForTournament(
                                plan?.divisionVerses || [],
                                t,
                                plan?.quizzer?.division
                              );
                              return (
                                <option key={t.id} value={String(t.id)}>
                                  {t.name} ({res.label} • {res.verses.length}v)
                                </option>
                              );
                            })}
                          </select>
                        )}
                      </label>
                      {selectedTaskTournament && (
                        <div className="text-[11px] text-slate-400">
                          Coverage: <strong className="text-amber-200">{taskTournamentResult.label}</strong> •{' '}
                          <strong className="text-emerald-300">{taskTournamentResult.verses.length}</strong> verses
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-[#0b0f19] border border-slate-800">
                    <span className="text-slate-400 truncate pr-2">
                      Matching pool (
                      {taskGameScope === 'review'
                        ? 'Need to Review'
                        : taskGameScope === 'tournament'
                          ? selectedTaskTournament?.name || 'Tournament Material'
                          : 'Full Division'}
                      ):
                    </span>
                    <span className={`font-extrabold shrink-0 ${taskGameMatchCount > 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {taskGameMatchCount} verse{taskGameMatchCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Levels (optional — pick 1 or more)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4].map((lvl) => {
                        const meta = MASTERY_META[lvl];
                        const active = taskGameLevels.includes(lvl);
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => {
                              setTaskGameLevels((prev) =>
                                prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort((a, b) => a - b)
                              );
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                              active
                                ? `${meta.bg} ${meta.border} ${meta.color} ring-1 ring-current`
                                : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            L{lvl} ({taskGameLevelCounts[lvl] || 0})
                          </button>
                        );
                      })}
                      {taskGameLevels.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTaskGameLevels([])}
                          className="text-[11px] font-bold text-slate-400 hover:text-white px-2"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Chapters (optional — pick 1 or more)
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                      {chapters.map((c) => {
                        const active = taskGameChapters.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setTaskGameChapters((prev) =>
                                prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c].sort((a, b) => a - b)
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                              active
                                ? 'bg-emerald-600/30 border-emerald-400 text-white'
                                : 'bg-[#0b0f19] border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            Ch. {c}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-300">Optional Note</span>
                <input
                  type="text"
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder={taskTab === 'chapter' ? 'e.g., Focus on L1–L2 verses in Ch. 24!' : 'e.g., Get 80% accuracy before dinner!'}
                  className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0f172a] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTask}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white ${
                  taskTab === 'chapter'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-indigo-600 hover:bg-indigo-500'
                }`}
              >
                {savingTask ? 'Assigning...' : taskTab === 'chapter' ? `Assign Chapter ${taskChapter}` : 'Assign Game'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
