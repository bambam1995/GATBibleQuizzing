import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  CheckCircle2,
  Mic,
  RefreshCw,
  Clock,
  Shuffle,
  ListOrdered,
  Undo2,
  Eye,
  EyeOff,
  HelpCircle,
  Copy,
  Users,
  Smartphone,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Gamepad2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime } from '../utils/api';
import { getReviewStatus, isVerseStudied } from '../utils/review';

const LEVEL_CARDS = [
  {
    level: 1,
    short: 'L1',
    title: 'Rough memorization',
    subtitle: 'A few words',
    badgeClass: 'text-slate-300',
    borderClass: 'border-slate-600/80 hover:border-slate-400 bg-slate-900/60 hover:bg-slate-800/80',
    pillClass: 'bg-slate-500/20 text-slate-200 border-slate-500/40'
  },
  {
    level: 2,
    short: 'L2',
    title: 'Partial verse memorization',
    subtitle: 'About 90%, needs phrase starts',
    badgeClass: 'text-sky-400',
    borderClass: 'border-sky-500/60 hover:border-sky-400 bg-sky-950/20 hover:bg-sky-950/40',
    pillClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40'
  },
  {
    level: 3,
    short: 'L3',
    title: 'Full verse memorization',
    subtitle: 'Perfect, with pauses',
    badgeClass: 'text-violet-400',
    borderClass: 'border-violet-500/60 hover:border-violet-400 bg-violet-950/20 hover:bg-violet-950/40',
    pillClass: 'bg-violet-500/20 text-violet-300 border-violet-500/40'
  },
  {
    level: 4,
    short: 'L4',
    title: 'Automatic',
    subtitle: 'Perfect, no pauses',
    badgeClass: 'text-amber-400',
    borderClass: 'border-amber-500/70 hover:border-amber-400 bg-amber-950/20 hover:bg-amber-950/40',
    pillClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
  }
];

function isVerseUnrated(v) {
  return (
    !v?.last_quizzed_at &&
    Number(v?.mastery_level || 1) === 1 &&
    (Number(v?.total_correct) || 0) === 0 &&
    (Number(v?.total_errors) || 0) === 0
  );
}

function shuffleIds(ids) {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function parseTournamentChapters(coverageText) {
  const text = String(coverageText || '').trim();
  if (!text || /\b(all|full|tbd|early-season|mid-season)\b/i.test(text)) return null;

  // Prefer explicit chapter / Psalm ranges (e.g., "Psalms 3–34", "Acts Chapters 1–4")
  const explicitRange = text.match(/(?:psalms?|chapters?|ch\.?)\s*(\d{1,3})\s*[–\-to]+\s*(\d{1,3})/i);
  if (explicitRange) {
    return { minCh: Number(explicitRange[1]), maxCh: Number(explicitRange[2]) };
  }

  // Strip 4-digit years and verse counts (e.g., "2027", "224 vv.") before fallback matching
  const cleaned = text
    .replace(/\b\d{4}\b/g, ' ')
    .replace(/\b\d+\s*vv\.?\b/gi, ' ');

  const rangeMatch = cleaned.match(/(\d{1,3})\s*[–\-]\s*(\d{1,3})/);
  if (rangeMatch) {
    return { minCh: Number(rangeMatch[1]), maxCh: Number(rangeMatch[2]) };
  }
  const singleMatch = cleaned.match(/(?:psalms?|chapters?|ch\.?)\s*(\d{1,3})/i);
  if (singleMatch) {
    const ch = Number(singleMatch[1]);
    return { minCh: ch, maxCh: ch };
  }
  return null;
}

function formatGradeBadge(val) {
  if (!val) return null;
  if (val === 'got_it') return { label: 'Got It ✓', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
  if (val === 'missed') return { label: 'Missed ✗', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
  if (val === 'skipped') return { label: 'Skipped', cls: 'bg-slate-700/40 text-slate-300 border-slate-600' };
  const lvlMatch = String(val).match(/^level_([1-4])$/);
  if (lvlMatch) {
    const card = LEVEL_CARDS.find((c) => c.level === Number(lvlMatch[1]));
    return { label: `${card?.short || val} • ${card?.title || ''}`, cls: card?.pillClass || 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' };
  }
  return null;
}

export default function QuotingSessionPage() {
  const {
    users,
    currentUser,
    socket,
    activeSessions,
    refreshSessions,
    resumeSessionId,
    setResumeSessionId,
    linkedQuizzers,
    defaultQuizzerId,
    reviewLaunchPreset,
    clearReviewLaunchPreset,
    launchReviewWithGames,
    setActiveTab,
    setSelectedQuizzerId: setAppSelectedQuizzerId,
    progressVersion,
    versesVersion,
    activeDivisions,
    addToast
  } = useApp();

  const quizzers = useMemo(() => {
    if (currentUser.role === 'quizzer') return [currentUser];
    if (currentUser.role === 'parent') return linkedQuizzers;
    return users.filter((u) => u.role === 'quizzer');
  }, [currentUser, linkedQuizzers, users]);

  const [session, setSession] = useState(null);
  const [syncing, setSyncing] = useState(false);

  // Setup state
  const [selectedQuizzerId, setSelectedQuizzerId] = useState(() => {
    if (currentUser.role === 'quizzer') return currentUser.id;
    return defaultQuizzerId || '';
  });
  const [progressVerses, setProgressVerses] = useState([]);
  const [loadingVerses, setLoadingVerses] = useState(false);
  const [tournaments, setTournaments] = useState([]);

  const [setLevelsOn, setSetLevelsOn] = useState(true);
  const [showHowLevels, setShowHowLevels] = useState(false);
  const [listenerMode, setListenerMode] = useState('here'); // 'here' | 'remote'
  const [verseFilter, setVerseFilter] = useState('all'); // 'all' | 'review' | 'missed' | 'studied'
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [fromVerseId, setFromVerseId] = useState('');
  const [toVerseId, setToVerseId] = useState('');
  const [orderMode, setOrderMode] = useState('in_order'); // 'in_order' | 'shuffled'
  const [levelFilter, setLevelFilter] = useState('all'); // 'all' | '1' | '2' | '3' | '4' | 'unrated'
  const [starting, setStarting] = useState(false);

  // Join-by-code state
  const [showJoinByCode, setShowJoinByCode] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);

  // Active view UI state
  const [showVerseText, setShowVerseText] = useState(false);

  useEffect(() => {
    if (currentUser.role === 'quizzer') {
      setSelectedQuizzerId(currentUser.id);
    } else if (defaultQuizzerId && !quizzers.some((q) => q.id === Number(selectedQuizzerId))) {
      setSelectedQuizzerId(defaultQuizzerId);
    } else if (!selectedQuizzerId && quizzers[0]?.id) {
      setSelectedQuizzerId(quizzers[0].id);
    }
  }, [currentUser, defaultQuizzerId, quizzers, selectedQuizzerId]);

  useEffect(() => {
    apiFetch('/api/tournaments')
      .then((list) => setTournaments(Array.isArray(list) ? list : []))
      .catch(() => setTournaments([]));
  }, []);

  // Load quizzer progress & verses strictly scoped to the selected quizzer's division
  useEffect(() => {
    const qid = Number(selectedQuizzerId);
    if (!qid) {
      setProgressVerses([]);
      return;
    }
    setLoadingVerses(true);
    apiFetch(`/api/progress/${qid}`)
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : [];
        setProgressVerses(list);
        if (list.length > 0) {
          setFromVerseId(String(list[0].verse_id));
          setToVerseId(String(list[list.length - 1].verse_id));
        } else {
          setFromVerseId('');
          setToVerseId('');
        }
        setSelectedTournamentId('');
      })
      .catch(() => setProgressVerses([]))
      .finally(() => setLoadingVerses(false));
  }, [selectedQuizzerId, progressVersion, versesVersion]);

  const selectedQuizzerObj = quizzers.find((q) => q.id === Number(selectedQuizzerId)) || currentUser;

  // Open deep-linked or requested session automatically
  const openSession = useCallback(async (id, autoResume = true) => {
    try {
      let loaded;
      if (autoResume) {
        loaded = await apiFetch(`/api/quoting-sessions/${id}/resume`, {
          method: 'POST',
          body: JSON.stringify({ userId: currentUser.id, userName: currentUser.name })
        });
      } else {
        loaded = await apiFetch(`/api/quoting-sessions/${id}`);
      }
      setSession(loaded);
      setShowVerseText(!loaded.set_levels);
      window.history.replaceState({}, '', `/parent/quote?resume=${loaded.id}`);
    } catch (err) {
      addToast({ type: 'error', title: 'Could not open session', body: err.message });
    }
  }, [currentUser.id, currentUser.name, addToast]);

  useEffect(() => {
    if (resumeSessionId) {
      openSession(resumeSessionId, true);
      setResumeSessionId(null);
    }
  }, [resumeSessionId, openSession, setResumeSessionId]);

  useEffect(() => {
    if (reviewLaunchPreset?.target === 'quoting') {
      if (reviewLaunchPreset.quizzerId && currentUser.role !== 'quizzer') {
        setSelectedQuizzerId(reviewLaunchPreset.quizzerId);
      }
      setVerseFilter(reviewLaunchPreset.filter === 'studied' ? 'studied' : 'review');
      setLevelFilter('all');
      clearReviewLaunchPreset();
    }
  }, [reviewLaunchPreset, clearReviewLaunchPreset, currentUser.role]);

  // Real-Time Socket.io Sync when the other device taps
  useEffect(() => {
    if (!socket || !session) return;
    socket.emit('join:quizzer', session.quizzer_id);

    const onSessionUpdated = ({ session: incoming, by, byUserId }) => {
      if (!incoming || incoming.id !== session.id) return;
      setSession(incoming);
      if (byUserId && byUserId !== currentUser.id) {
        addToast({
          type: 'info',
          title: `Live Sync from ${by}`,
          body: `Now on ${incoming.current_reference} (${incoming.status})`,
          duration: 3000
        });
      }
    };

    socket.on('session:updated', onSessionUpdated);
    return () => {
      socket.off('session:updated', onSessionUpdated);
    };
  }, [socket, session, currentUser.id, addToast]);

  // Setup Range & Counts Calculations
  const missedTotalCount = useMemo(
    () => progressVerses.filter((v) => (Number(v.total_errors) || 0) > 0 && Number(v.mastery_level) < 3).length,
    [progressVerses]
  );
  const reviewTotalCount = useMemo(
    () => progressVerses.filter((v) => getReviewStatus(v).needsReview).length,
    [progressVerses]
  );
  const studiedTotalCount = useMemo(
    () => progressVerses.filter(isVerseStudied).length,
    [progressVerses]
  );

  const rangeVerses = useMemo(() => {
    if (progressVerses.length === 0) return [];
    let startIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(fromVerseId));
    let endIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(toVerseId));
    if (startIdx < 0) startIdx = 0;
    if (endIdx < 0) endIdx = progressVerses.length - 1;
    if (startIdx > endIdx) [startIdx, endIdx] = [endIdx, startIdx];

    const slice = progressVerses.slice(startIdx, endIdx + 1);
    if (verseFilter === 'missed') {
      return slice.filter((v) => (Number(v.total_errors) || 0) > 0 && Number(v.mastery_level) < 3);
    }
    if (verseFilter === 'review') {
      return slice.filter((v) => getReviewStatus(v).needsReview);
    }
    if (verseFilter === 'studied') {
      return slice.filter(isVerseStudied);
    }
    return slice;
  }, [progressVerses, fromVerseId, toVerseId, verseFilter]);

  const levelCounts = useMemo(() => {
    const c = { all: rangeVerses.length, 1: 0, 2: 0, 3: 0, 4: 0, unrated: 0 };
    for (const v of rangeVerses) {
      if (isVerseUnrated(v)) c.unrated += 1;
      else if (v.mastery_level === 1) c[1] += 1;
      else if (v.mastery_level === 2) c[2] += 1;
      else if (v.mastery_level === 3) c[3] += 1;
      else if (v.mastery_level === 4) c[4] += 1;
    }
    return c;
  }, [rangeVerses]);

  const filteredQueueVerses = useMemo(() => {
    if (levelFilter === 'all') return rangeVerses;
    if (levelFilter === 'unrated') return rangeVerses.filter(isVerseUnrated);
    const target = Number(levelFilter);
    return rangeVerses.filter((v) => !isVerseUnrated(v) && Number(v.mastery_level) === target);
  }, [rangeVerses, levelFilter]);

  const handleSelectTournament = (tid) => {
    setSelectedTournamentId(tid);
    if (!tid || progressVerses.length === 0) return;
    const t = tournaments.find((x) => String(x.id) === String(tid));
    if (!t) return;
    const parsed = parseTournamentChapters(t.material_coverage);
    if (!parsed) {
      setFromVerseId(String(progressVerses[0].verse_id));
      setToVerseId(String(progressVerses[progressVerses.length - 1].verse_id));
      return;
    }
    const matching = progressVerses.filter((v) => v.chapter >= parsed.minCh && v.chapter <= parsed.maxCh);
    if (matching.length > 0) {
      setFromVerseId(String(matching[0].verse_id));
      setToVerseId(String(matching[matching.length - 1].verse_id));
    } else {
      addToast({
        type: 'info',
        title: 'Range Note',
        body: `No verses found for "${t.material_coverage}" in current material — showing all verses.`
      });
    }
  };

  const handleFromChange = (newId) => {
    setSelectedTournamentId('');
    setFromVerseId(newId);
    const fIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(newId));
    const tIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(toVerseId));
    if (fIdx >= 0 && tIdx >= 0 && fIdx > tIdx) {
      setToVerseId(newId);
    }
  };

  const handleToChange = (newId) => {
    setSelectedTournamentId('');
    setToVerseId(newId);
    const fIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(fromVerseId));
    const tIdx = progressVerses.findIndex((v) => String(v.verse_id) === String(newId));
    if (fIdx >= 0 && tIdx >= 0 && tIdx < fIdx) {
      setFromVerseId(newId);
    }
  };

  const handleStartNew = async () => {
    const targetId = Number(selectedQuizzerId);
    if (!targetId || filteredQueueVerses.length === 0) return;

    setStarting(true);
    try {
      const baseIds = filteredQueueVerses.map((v) => v.verse_id);
      const finalIds = orderMode === 'shuffled' ? shuffleIds(baseIds) : baseIds;
      const firstRef = filteredQueueVerses[0].reference;
      const lastRef = filteredQueueVerses[filteredQueueVerses.length - 1].reference;
      const rangeText = firstRef === lastRef ? firstRef : `${firstRef} to ${lastRef}`;
      const tourneyObj = tournaments.find((t) => String(t.id) === String(selectedTournamentId));
      const scopeLabel = tourneyObj
        ? `${tourneyObj.name} (${rangeText})`
        : rangeText;

      const created = await apiFetch('/api/quoting-sessions', {
        method: 'POST',
        body: JSON.stringify({
          quizzer_id: targetId,
          material_scope: scopeLabel,
          verse_ids: finalIds,
          set_levels: setLevelsOn,
          listener_mode: listenerMode
        })
      });
      setSession(created);
      setShowVerseText(!created.set_levels);
      refreshSessions();
      window.history.replaceState({}, '', `/parent/quote?resume=${created.id}`);
    } catch (err) {
      addToast({ type: 'error', title: 'Start Failed', body: err.message });
    } finally {
      setStarting(false);
    }
  };

  const handleJoinWithCode = async (e) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setJoiningByCode(true);
    try {
      const joined = await apiFetch('/api/quoting-sessions/join-code', {
        method: 'POST',
        body: JSON.stringify({ code: joinCodeInput.trim() })
      });
      setSession(joined);
      setShowVerseText(!joined.set_levels);
      setJoinCodeInput('');
      setShowJoinByCode(false);
      refreshSessions();
      window.history.replaceState({}, '', `/parent/quote?resume=${joined.id}`);
      addToast({
        type: 'success',
        title: 'Joined Live Session!',
        body: `Listening to ${joined.quizzer_name} on ${joined.current_reference}`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Could Not Join', body: err.message });
    } finally {
      setJoiningByCode(false);
    }
  };

  // Auto-save on EVERY tap via PATCH /api/quoting-sessions/:id/sync
  const syncPatch = async (patch, toastOnSuccess = null) => {
    if (!session) return;
    setSyncing(true);
    try {
      const updated = await apiFetch(`/api/quoting-sessions/${session.id}/sync`, {
        method: 'PATCH',
        body: JSON.stringify({
          active_parent_id: currentUser.id,
          updated_by_name: currentUser.name,
          ...patch
        })
      });
      setSession(updated);
      if (toastOnSuccess) addToast(toastOnSuccess);
    } catch (err) {
      addToast({ type: 'error', title: 'Sync Failed', body: err.message });
    } finally {
      setSyncing(false);
    }
  };

  const currentVerse = session?.verses?.[session.current_index] || null;
  const words = currentVerse ? currentVerse.text.split(/\s+/) : [];
  const nextRef = session?.verses?.[session.current_index + 1]?.reference || null;
  const isLastVerse = session ? session.current_index >= session.total_verses - 1 : false;

  const handleTapWord = (idx) => {
    const nextCursor = session.word_cursor === idx ? -1 : idx;
    syncPatch({ word_cursor: nextCursor });
  };

  const handlePrev = () => {
    if (!session || session.current_index <= 0) return;
    syncPatch({ current_index: session.current_index - 1, word_cursor: -1 });
  };

  const handleNext = () => {
    if (!session || session.current_index >= session.total_verses - 1) return;
    syncPatch({ current_index: session.current_index + 1, word_cursor: -1 });
  };

  const handleGrade = (val) => {
    if (!session || !currentVerse || syncing) return;
    syncPatch({
      grade_verse_id: currentVerse.id,
      grade_value: val,
      current_index: isLastVerse ? session.current_index : session.current_index + 1,
      status: isLastVerse ? 'completed' : session.status,
      word_cursor: -1
    });
  };

  const handleSetLevel = (lvl) => {
    if (!session || !currentVerse || syncing) return;
    syncPatch({
      grade_verse_id: currentVerse.id,
      set_level: lvl,
      current_index: isLastVerse ? session.current_index : session.current_index + 1,
      status: isLastVerse ? 'completed' : session.status,
      word_cursor: -1
    });
  };

  const handleSkipVerse = () => {
    if (!session || !currentVerse || syncing) return;
    syncPatch({
      skip_verse_id: currentVerse.id,
      current_index: isLastVerse ? session.current_index : session.current_index + 1,
      status: isLastVerse ? 'completed' : session.status,
      word_cursor: -1
    });
  };

  const handlePutItBack = () => {
    if (!session || !session.can_undo || syncing) return;
    syncPatch({ undo_last: true });
  };

  const handlePause = () => {
    syncPatch(
      { status: 'paused' },
      {
        type: 'warning',
        title: 'Session Paused & Handoff Sent',
        body: 'Linked parents have been notified to resume right where you left off.'
      }
    );
  };

  const handleResume = () => {
    openSession(session.id, true);
  };

  const handleExitToSetup = () => {
    setSession(null);
    window.history.replaceState({}, '', '/');
    refreshSessions();
  };

  const handleFinishSession = async () => {
    if (!session || syncing) return;
    const gradedCount = Object.keys(session.results || {}).length;
    if (
      gradedCount < session.total_verses &&
      !window.confirm(
        `Finish this session now? ${gradedCount} of ${session.total_verses} verses have been graded and saved to ${session.quizzer_name}'s mastery progress.`
      )
    ) {
      return;
    }
    await syncPatch(
      { status: 'completed' },
      {
        type: 'success',
        title: session.set_levels ? 'Leveling Saved & Finished!' : 'Quoting Session Finished!',
        body: `${gradedCount} of ${session.total_verses} verses recorded for ${session.quizzer_name}.`
      }
    );
    refreshSessions();
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      await apiFetch(`/api/quoting-sessions/${sessionId}`, { method: 'DELETE' });
      refreshSessions();
      addToast({ type: 'info', title: 'Session Removed', body: 'Cleared from active quoting sessions.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleCopyJoinCode = async () => {
    if (!session?.join_code) return;
    try {
      await navigator.clipboard.writeText(session.join_code);
      addToast({ type: 'success', title: `Code Copied: ${session.join_code}`, body: 'Have your partner enter this code under Quote & Level.' });
    } catch {
      addToast({ type: 'info', title: `Session Code: ${session.join_code}`, body: 'Share this code with your parent or teammate.' });
    }
  };

  const sessionTally = useMemo(() => {
    const res = session?.results || {};
    const t = { l1: 0, l2: 0, l3: 0, l4: 0, got_it: 0, missed: 0, skipped: 0 };
    for (const v of Object.values(res)) {
      if (v === 'level_1') t.l1 += 1;
      else if (v === 'level_2') t.l2 += 1;
      else if (v === 'level_3') t.l3 += 1;
      else if (v === 'level_4') t.l4 += 1;
      else if (v === 'got_it') t.got_it += 1;
      else if (v === 'missed') t.missed += 1;
      else if (v === 'skipped') t.skipped += 1;
    }
    return t;
  }, [session?.results]);

  const fromRefObj = progressVerses.find((v) => String(v.verse_id) === String(fromVerseId)) || progressVerses[0];
  const toRefObj = progressVerses.find((v) => String(v.verse_id) === String(toVerseId)) || progressVerses[progressVerses.length - 1];

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Quote &amp; Level Session</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Quote all material or a custom range and update L1–L4 mastery live across devices.
          </p>
        </div>

        {session && (
          <button
            onClick={() => {
              setSession(null);
              window.history.replaceState({}, '', '/');
              refreshSessions();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 self-start sm:self-auto"
          >
            ← Back to Setup
          </button>
        )}
      </div>

      {/* =================================================================== */}
      {/* SETUP VIEW                                                          */}
      {/* =================================================================== */}
      {!session ? (
        <div className="space-y-4">
          {/* Active / Paused Sessions to Resume */}
          {activeSessions.length > 0 && (
            <div className="rounded-2xl bg-[#111827] border border-amber-500/35 p-4 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Mic className="w-4 h-4" /> Active &amp; Paused Sessions ({activeSessions.length})
              </h3>
              <div className="space-y-2">
                {activeSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            s.status === 'paused'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          {s.status}
                        </span>
                        <span className="text-sm font-extrabold text-white">{s.quizzer_name}</span>
                        {s.set_levels && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/40 text-[10px] font-bold">
                            Leveling Mode
                          </span>
                        )}
                        {s.join_code && (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                            Code: {s.join_code}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-300 mt-1 truncate">
                        {s.material_scope} • <strong className="text-amber-300">{s.current_reference}</strong> (Verse {Math.min(s.current_index + 1, s.total_verses)} of {s.total_verses})
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {s.status === 'paused' ? 'Paused' : 'Updated'} by {s.updated_by_name} {formatRelativeTime(s.updated_at)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => openSession(s.id, true)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" /> Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(s.id)}
                        className="p-2 rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition"
                        title="Delete old session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Setup Main Card (Matches Reference Screen #1) */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-5">
            {/* Leveling Mode Toggle Card */}
            <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Someone holds your flashcards and you quote. After each verse they tap Got it or Missed it, or, when you&apos;re updating levels, the level it&apos;s at. No microphone needed.
              </p>

              <div className="flex items-center justify-between gap-4 pt-1">
                <div>
                  <div className="text-sm font-extrabold text-white">
                    Set {currentUser.role === 'quizzer' ? 'my ' : ''}levels this session
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {setLevelsOn
                      ? 'On: Tap L1–L4 while quoting to update mastery levels directly.'
                      : 'Off: Got it / Missed it only. Turn on when doing a level update.'}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={setLevelsOn}
                  onClick={() => setSetLevelsOn((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    setLevelsOn ? 'bg-amber-400' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      setLevelsOn ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowHowLevels((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
              >
                <HelpCircle className="w-3.5 h-3.5" /> How levels work
              </button>

              {showHowLevels && (
                <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3.5 space-y-2 text-xs">
                  {LEVEL_CARDS.map((c) => (
                    <div key={c.level} className="flex items-start gap-2.5">
                      <span className={`font-black w-7 shrink-0 ${c.badgeClass}`}>{c.short}</span>
                      <div>
                        <span className="font-bold text-white">{c.title}:</span>{' '}
                        <span className="text-slate-400">{c.subtitle}</span>
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                    Tip: Level 2 usually comes after 1–2 solid days/reps, Level 3 after 3–6, and Level 4 (Automatic) after 7 or more.
                  </p>
                </div>
              )}
            </div>

            {/* Quizzer & Division Material Lock Badge */}
            <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
              {currentUser.role !== 'quizzer' && (
                <label className="block flex-1 min-w-[200px]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Quizzer
                  </span>
                  <select
                    value={selectedQuizzerId || ''}
                    onChange={(e) => setSelectedQuizzerId(Number(e.target.value))}
                    className="mt-1.5 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white font-semibold"
                  >
                    {quizzers.length === 0 && <option value="">No linked quizzers yet</option>}
                    {quizzers.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name} ({q.division})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 font-bold">
                <span>{selectedQuizzerObj?.division || 'Division'} Material</span>
                <span className="text-indigo-400">•</span>
                <span>{progressVerses.length} verses</span>
              </div>
            </div>

            {/* WHO'S LISTENING? */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                WHO&apos;S LISTENING?
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setListenerMode('here')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition ${
                    listenerMode === 'here'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> Here with me
                </button>
                <button
                  type="button"
                  onClick={() => setListenerMode('remote')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition ${
                    listenerMode === 'remote'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> On their own phone
                </button>
              </div>
              {listenerMode === 'remote' && (
                <p className="text-[11px] text-sky-300/90">
                  Generates a short join code as soon as you start so your parent, coach, or teammate can follow along &amp; tap levels from their own phone.
                </p>
              )}
            </div>

            {/* VERSES: All vs Missed only */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                VERSES
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setVerseFilter('all')}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                    verseFilter === 'all'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  All unlocked ({progressVerses.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVerseFilter('review')}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                    verseFilter === 'review'
                      ? 'border-sky-400 text-sky-300 bg-sky-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  Need to Review ({reviewTotalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setVerseFilter('missed')}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                    verseFilter === 'missed'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  Missed only {missedTotalCount}
                </button>
                <button
                  type="button"
                  onClick={() => setVerseFilter('studied')}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                    verseFilter === 'studied'
                      ? 'border-emerald-400 text-emerald-300 bg-emerald-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  All studied ({studiedTotalCount})
                </button>
              </div>
            </div>

            {/* TOURNAMENT MATERIAL */}
            <div className="rounded-xl bg-[#0b0f19] border border-slate-800 px-3.5 py-2.5">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-400 block">
                  Tournament material
                </span>
                <select
                  value={selectedTournamentId}
                  onChange={(e) => handleSelectTournament(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-sm font-bold text-white focus:outline-none cursor-pointer"
                >
                  <option value="" className="bg-slate-900">
                    Pick a tournament
                  </option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id} className="bg-slate-900">
                      {t.name} ({t.material_coverage})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* FROM / THROUGH RANGE */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#0b0f19] border border-slate-800 px-3.5 py-2.5">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-400 block">From</span>
                    <select
                      value={fromVerseId}
                      onChange={(e) => handleFromChange(e.target.value)}
                      disabled={loadingVerses || progressVerses.length === 0}
                      className="mt-0.5 w-full bg-transparent text-sm font-bold text-white focus:outline-none cursor-pointer"
                    >
                      {progressVerses.map((v) => (
                        <option key={v.verse_id} value={v.verse_id} className="bg-slate-900">
                          {v.reference}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="rounded-xl bg-[#0b0f19] border border-slate-800 px-3.5 py-2.5">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-400 block">Through</span>
                    <select
                      value={toVerseId}
                      onChange={(e) => handleToChange(e.target.value)}
                      disabled={loadingVerses || progressVerses.length === 0}
                      className="mt-0.5 w-full bg-transparent text-sm font-bold text-white focus:outline-none cursor-pointer"
                    >
                      {progressVerses.map((v) => (
                        <option key={v.verse_id} value={v.verse_id} className="bg-slate-900">
                          {v.reference}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {fromRefObj && toRefObj && (
                <div className="text-xs text-slate-400 pt-0.5">
                  {fromRefObj.reference} to {toRefObj.reference} • {rangeVerses.length} verses
                </div>
              )}
            </div>

            {/* ORDER */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                ORDER
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setOrderMode('in_order')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition ${
                    orderMode === 'in_order'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" /> In order
                </button>
                <button
                  type="button"
                  onClick={() => setOrderMode('shuffled')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition ${
                    orderMode === 'shuffled'
                      ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                      : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" /> Shuffled
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                {orderMode === 'in_order'
                  ? 'Match the order of the cards in your stack.'
                  : 'Randomizes the verse order each session for true recall.'}
              </div>
            </div>

            {/* LEVELS FILTER */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                LEVELS
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: `All ${levelCounts.all}` },
                  { id: '1', label: `L1 ${levelCounts[1]}` },
                  { id: '2', label: `L2 ${levelCounts[2]}` },
                  { id: '3', label: `L3 ${levelCounts[3]}` },
                  { id: '4', label: `L4 ${levelCounts[4]}` },
                  { id: 'unrated', label: `Not rated ${levelCounts.unrated}` }
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setLevelFilter(pill.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                      levelFilter === pill.id
                        ? 'border-amber-400 text-amber-300 bg-amber-400/10'
                        : 'border-slate-700 text-slate-300 bg-[#0b0f19] hover:border-slate-500'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* PRIMARY GOLDEN-AMBER START BUTTON */}
            <button
              type="button"
              onClick={handleStartNew}
              disabled={starting || loadingVerses || filteredQueueVerses.length === 0}
              className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/15 transition"
            >
              {starting
                ? 'Starting Session...'
                : `Start • ${filteredQueueVerses.length} verse${filteredQueueVerses.length === 1 ? '' : 's'}`}
            </button>

            {/* JOIN WITH CODE FOOTER */}
            <div className="pt-1 text-center space-y-2.5">
              <button
                type="button"
                onClick={() => setShowJoinByCode((v) => !v)}
                className="text-xs font-semibold text-slate-400 hover:text-amber-300 underline underline-offset-2"
              >
                Listening to someone else? Join with their code
              </button>

              {showJoinByCode && (
                <form
                  onSubmit={handleJoinWithCode}
                  className="max-w-sm mx-auto flex items-center gap-2 bg-[#0b0f19] border border-slate-700 rounded-xl p-2"
                >
                  <input
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. Q7K2M)"
                    className="flex-1 bg-transparent px-2.5 py-1.5 text-xs font-mono font-bold text-white uppercase focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={joiningByCode || !joinCodeInput.trim()}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-bold text-white"
                  >
                    {joiningByCode ? 'Joining...' : 'Join'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* =================================================================== */
        /* ACTIVE QUOTING & LEVELING VIEW (Matches Reference Screen #2)        */
        /* =================================================================== */
        <div className="space-y-4">
          {/* Top Progress & Controls Bar */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-200">
                  Verse {Math.min(session.current_index + 1, session.total_verses)} of {session.total_verses}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    session.status === 'paused'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : session.status === 'completed'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {session.status}
                </span>
                <span className="text-xs font-bold text-white">{session.quizzer_name}</span>
                {session.join_code && (
                  <button
                    type="button"
                    onClick={handleCopyJoinCode}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0b0f19] hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-amber-300"
                    title="Copy join code for second device"
                  >
                    <Copy className="w-3 h-3" /> Code: {session.join_code}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {syncing && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-sky-400">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Syncing
                  </span>
                )}

                {session.status === 'completed' ? (
                  <button
                    type="button"
                    onClick={handleExitToSetup}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px]"
                  >
                    <Check className="w-3.5 h-3.5" /> Done
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => syncPatch({ set_levels: !session.set_levels })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                        session.set_levels
                          ? 'bg-violet-500/20 border-violet-500/50 text-violet-200'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      {session.set_levels ? 'Leveling ON' : 'Got It / Missed'}
                    </button>

                    {session.status === 'active' ? (
                      <button
                        onClick={handlePause}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px]"
                      >
                        <Pause className="w-3 h-3 fill-current" /> Pause
                      </button>
                    ) : (
                      <button
                        onClick={handleResume}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px]"
                      >
                        <Play className="w-3 h-3 fill-current" /> Resume
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleFinishSession}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-extrabold text-[11px]"
                      title="Finish session and view summary"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Finish
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all duration-300"
                style={{
                  width: `${Math.round(((session.current_index + 1) / (session.total_verses || 1)) * 100)}%`
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="truncate">{session.material_scope}</span>
              <span>
                Last tap by <strong className="text-slate-300">{session.updated_by_name}</strong> {formatRelativeTime(session.updated_at)}
              </span>
            </div>
          </div>

          {/* Session Complete Summary View */}
          {session.status === 'completed' && (() => {
            const gradedCount = Object.keys(session.results || {}).length;
            const gradedPct = Math.round((gradedCount / Math.max(1, session.total_verses)) * 100);
            const hasLevelCounts = sessionTally.l1 + sessionTally.l2 + sessionTally.l3 + sessionTally.l4 > 0;
            return (
              <div className="rounded-2xl bg-[#111827] border border-emerald-500/45 p-6 space-y-5 shadow-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-emerald-300 font-extrabold text-xl">
                      <CheckCircle2 className="w-6 h-6 shrink-0" />
                      {session.set_levels ? 'Leveling Complete!' : 'Quoting Session Complete!'}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {gradedCount} of {session.total_verses} verses graded ({gradedPct}%) and saved to <strong className="text-white">{session.quizzer_name}</strong>&apos;s progress.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExitToSetup}
                    className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shrink-0"
                  >
                    Done / New Session
                  </button>
                </div>

                {hasLevelCounts && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {LEVEL_CARDS.map((card) => {
                      const val = sessionTally[`l${card.level}`] || 0;
                      return (
                        <div
                          key={card.level}
                          className={`rounded-xl border p-3.5 ${card.borderClass}`}
                        >
                          <div className={`text-xs font-black ${card.badgeClass}`}>{card.short}</div>
                          <div className="text-2xl font-black text-white mt-1">{val}</div>
                          <div className="text-[11px] text-slate-400 truncate">{card.title}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(sessionTally.got_it > 0 || sessionTally.missed > 0 || sessionTally.skipped > 0) && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {sessionTally.got_it > 0 && (
                      <span className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 font-bold">
                        Got it: {sessionTally.got_it}
                      </span>
                    )}
                    {sessionTally.missed > 0 && (
                      <span className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/40 font-bold">
                        Missed: {sessionTally.missed}
                      </span>
                    )}
                    {sessionTally.skipped > 0 && (
                      <span className="px-3 py-1 rounded-lg bg-slate-800/80 text-slate-300 border border-slate-700 font-bold">
                        Skipped: {sessionTally.skipped}
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (session.quizzer_id) setAppSelectedQuizzerId(session.quizzer_id);
                      setActiveTab('progress');
                    }}
                    className="py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-extrabold text-white flex items-center justify-center gap-2"
                  >
                    <TrendingUp className="w-4 h-4 text-emerald-400" /> View Progress Heatmap
                  </button>
                  <button
                    type="button"
                    onClick={() => launchReviewWithGames('review', session.quizzer_id)}
                    className="py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold text-white flex items-center justify-center gap-2"
                  >
                    <Gamepad2 className="w-4 h-4" /> Play Review Games
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
                  {session.can_undo ? (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handlePutItBack}
                      className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white font-semibold"
                    >
                      <Undo2 className="w-3.5 h-3.5" /> Undo Last Verse
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={handleResume}
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-amber-300 font-semibold"
                  >
                    <Play className="w-3.5 h-3.5" /> Re-open Session
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Hero Reference Card (hidden once session is completed) */}
          {session.status !== 'completed' && currentVerse && (() => {
            const unrated = isVerseUnrated(currentVerse);
            const activeLevelCard = LEVEL_CARDS.find((c) => c.level === Number(currentVerse.mastery_level || 1));
            const existingGradeBadge = formatGradeBadge(session.results?.[currentVerse.id]);

            return (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-3xl sm:text-4xl font-black text-amber-400 tracking-tight">
                        {currentVerse.reference}
                      </h3>
                      {nextRef && (
                        <div className="text-xs font-semibold text-slate-400 mt-1">
                          Next: <span className="text-slate-200">{nextRef}</span>
                        </div>
                      )}
                    </div>

                    {existingGradeBadge && (
                      <span className={`px-3 py-1 rounded-full text-xs font-bold border ${existingGradeBadge.cls}`}>
                        This session: {existingGradeBadge.label}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                        unrated
                          ? 'bg-slate-800/80 text-slate-300 border-slate-700'
                          : activeLevelCard?.pillClass
                      }`}
                    >
                      {unrated
                        ? 'Not rated yet'
                        : `Level ${activeLevelCard.level} • ${activeLevelCard.title}`}
                    </span>
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowVerseText((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
                    >
                      {showVerseText ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Hide verse text
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> Show the verse (if you&apos;re not using cards)
                        </>
                      )}
                    </button>
                  </div>

                  {showVerseText && (
                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <p className="text-[11px] text-slate-400">
                        Tap any word where the quizzer stumbled to bookmark the spot live across devices:
                      </p>
                      <div className="flex flex-wrap gap-1.5 text-base sm:text-lg leading-relaxed bg-[#0b0f19] border border-slate-800 rounded-xl p-4">
                        {words.map((w, idx) => {
                          const isStumble = session.word_cursor === idx;
                          const isBefore = session.word_cursor >= 0 && idx < session.word_cursor;
                          return (
                            <button
                              key={idx}
                              onClick={() => handleTapWord(idx)}
                              className={`px-1.5 py-0.5 rounded-lg transition ${
                                isStumble
                                  ? 'bg-rose-500 text-white font-extrabold ring-2 ring-rose-300 shadow-lg'
                                  : isBefore
                                  ? 'text-emerald-300/90'
                                  : 'text-slate-100 hover:bg-slate-800'
                              }`}
                            >
                              {w}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Grading Area */}
                {session.set_levels ? (
                  <div className="space-y-2.5">
                    <div className="text-center text-xs font-semibold text-slate-300 pb-0.5">
                      Quote it, then tap your level
                    </div>

                    {LEVEL_CARDS.map((card) => {
                      const isCurrent = !unrated && Number(currentVerse.mastery_level) === card.level;
                      return (
                        <button
                          key={card.level}
                          type="button"
                          disabled={syncing}
                          onClick={() => handleSetLevel(card.level)}
                          className={`w-full rounded-xl border p-4 flex items-center gap-4 text-left transition disabled:opacity-50 ${card.borderClass}`}
                        >
                          <span className={`text-xl font-black w-9 shrink-0 ${card.badgeClass}`}>
                            {card.short}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm sm:text-base font-extrabold text-white flex flex-wrap items-center gap-2">
                              <span>{card.title}</span>
                              {isCurrent && (
                                <span className="text-xs font-bold text-indigo-300">
                                  • now
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {card.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => handleGrade('missed')}
                      className="py-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/50 text-rose-200 font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <X className="w-5 h-5" /> Missed It
                    </button>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => handleGrade('got_it')}
                      className="py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                    >
                      <Check className="w-5 h-5" /> Got It!
                    </button>
                  </div>
                )}

                {/* Skip & Put It Back Controls */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={handleSkipVerse}
                    className="w-full py-3 rounded-xl bg-[#111827] hover:bg-slate-800/80 border border-slate-800 text-xs font-bold text-slate-300 flex items-center justify-center gap-2"
                  >
                    <SkipForward className="w-3.5 h-3.5" /> Skip (I haven&apos;t learned this one)
                  </button>

                  <button
                    type="button"
                    disabled={syncing || !session.can_undo}
                    onClick={handlePutItBack}
                    className="w-full py-3 rounded-xl bg-[#111827] hover:bg-slate-800/80 disabled:opacity-40 border border-slate-700 text-xs font-extrabold text-white flex items-center justify-center gap-2"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Read the wrong reference? Put it back
                  </button>
                </div>

                {/* Prev / Next quick navigation */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={syncing || session.current_index <= 0}
                    className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-bold text-slate-300 flex items-center justify-center gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" /> Previous Verse
                  </button>
                  {isLastVerse ? (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() =>
                        syncPatch(
                          { status: 'completed' },
                          { type: 'success', title: 'Quoting Session Completed!', body: 'All progress levels saved.' }
                        )
                      }
                      className="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Finish Session
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNext}
                      disabled={syncing}
                      className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center justify-center gap-1"
                    >
                      Jump to Next <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Streak guidance footer */}
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                  Current streak on this verse: <strong className="text-slate-200">{currentVerse.correct_streak || 0}</strong>. Usually Level 2 comes after 1–2 solid reps/days in a row, Level 3 after 3–6, Level 4 after 7 or more.
                </p>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
