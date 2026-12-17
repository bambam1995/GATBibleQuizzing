import React, { useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Plus,
  CheckCircle2,
  Mic,
  RefreshCw,
  Clock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime } from '../utils/api';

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
    addToast
  } = useApp();

  const quizzers =
    currentUser.role === 'parent'
      ? linkedQuizzers
      : users.filter((u) => u.role === 'quizzer');
  const [session, setSession] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [newQuizzerId, setNewQuizzerId] = useState(defaultQuizzerId || '');

  useEffect(() => {
    if (defaultQuizzerId) setNewQuizzerId(defaultQuizzerId);
  }, [defaultQuizzerId]);
  const [newChapter, setNewChapter] = useState('all');
  const [newMode, setNewMode] = useState('standard');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    apiFetch('/api/verses').then((v) => {
      const chs = [...new Set(v.map((x) => x.chapter))].sort((a, b) => a - b);
      setChapters(chs);
    });
  }, []);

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

  // Real-Time Socket.io Sync when the other parent taps on another device
  useEffect(() => {
    if (!socket || !session) return;
    socket.emit('join:quizzer', session.quizzer_id);

    const onSessionUpdated = ({ session: incoming, by, byUserId }) => {
      if (incoming.id !== session.id) return;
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

  const handleStartNew = async () => {
    try {
      const scope = newChapter === 'all' ? 'All Season Material' : `Acts Chapter ${newChapter}`;
      const created = await apiFetch('/api/quoting-sessions', {
        method: 'POST',
        body: JSON.stringify({
          quizzer_id: Number(newQuizzerId),
          active_parent_id: currentUser.id,
          updated_by_name: currentUser.name,
          material_scope: scope,
          chapter: newChapter,
          mode: newMode
        })
      });
      setSession(created);
      refreshSessions();
      window.history.replaceState({}, '', `/parent/quote?resume=${created.id}`);
    } catch (err) {
      addToast({ type: 'error', title: 'Start Failed', body: err.message });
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
    if (!session || !currentVerse) return;
    const isLast = session.current_index >= session.total_verses - 1;
    syncPatch({
      grade_verse_id: currentVerse.id,
      grade_value: val,
      current_index: isLast ? session.current_index : session.current_index + 1,
      word_cursor: -1
    });
  };

  const handlePause = () => {
    syncPatch(
      { status: 'paused' },
      {
        type: 'warning',
        title: 'Session Paused & Handoff Sent',
        body: 'Other linked parents have been notified to resume right where you left off.'
      }
    );
  };

  const handleResume = () => {
    openSession(session.id, true);
  };

  const handleComplete = () => {
    syncPatch(
      { status: 'completed' },
      { type: 'success', title: 'Quoting Session Completed!', body: 'Great job practicing together!' }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Cross-Device Synced Quoting</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Every tap auto-saves to SQLite and syncs live via Socket.io. Pause to notify the other parent instantly.
          </p>
        </div>

        {session && (
          <button
            onClick={() => {
              setSession(null);
              window.history.replaceState({}, '', '/');
              refreshSessions();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
          >
            ← All Sessions
          </button>
        )}
      </div>

      {/* NO SESSION OPEN: Show Active/Paused Sessions + Start New Card */}
      {!session ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Active / Paused Sessions to Resume */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mic className="w-4 h-4 text-amber-400" /> Active & Paused Sessions
            </h3>
            {activeSessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 rounded-xl bg-slate-900/70 border border-slate-800">
                No active or paused quoting sessions right now. Start a new one →
              </div>
            ) : (
              <div className="space-y-3">
                {activeSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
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
                      </div>
                      <div className="text-xs text-slate-300 mt-1">
                        {s.material_scope} • <strong className="text-indigo-300">{s.current_reference}</strong> (Verse {Math.min(s.current_index + 1, s.total_verses)} of {s.total_verses})
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {s.status === 'paused' ? 'Paused' : 'Updated'} by {s.updated_by_name} {formatRelativeTime(s.updated_at)}
                      </div>
                    </div>

                    <button
                      onClick={() => openSession(s.id, true)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Resume
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Start New Quoting Session */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-400" /> Start New Quoting Session
            </h3>
            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="text-slate-400 font-semibold">Quizzer</span>
                <select
                  value={newQuizzerId || ''}
                  onChange={(e) => setNewQuizzerId(Number(e.target.value))}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white"
                >
                  {quizzers.length === 0 && <option value="">No linked quizzers yet</option>}
                  {quizzers.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.name} ({q.division})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-400 font-semibold">Material Scope</span>
                <select
                  value={newChapter}
                  onChange={(e) => setNewChapter(e.target.value)}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white"
                >
                  <option value="all">All Season Material</option>
                  {chapters.map((c) => (
                    <option key={c} value={c}>Acts Chapter {c}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-400 font-semibold">Quoting Mode</span>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value)}
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white"
                >
                  <option value="standard">Standard Quote Check</option>
                  <option value="first-letter">First-Letter Cue</option>
                  <option value="speed">Speed Drill</option>
                </select>
              </label>

              <button
                onClick={handleStartNew}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-sm mt-2"
              >
                Begin Synced Quoting
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE QUOTING SESSION LIVE VIEW */
        <div className="space-y-4">
          {/* Status Strip */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                  session.status === 'paused'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : session.status === 'completed'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                {session.status}
              </span>
              <span className="text-sm font-extrabold text-white">{session.quizzer_name}</span>
              <span className="text-xs text-slate-400">• {session.material_scope}</span>
              <span className="text-xs text-slate-500">
                (Last tap by <strong className="text-slate-300">{session.updated_by_name}</strong> {formatRelativeTime(session.updated_at)})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {syncing && (
                <span className="inline-flex items-center gap-1 text-xs text-sky-400">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Syncing...
                </span>
              )}
              {session.status === 'active' ? (
                <button
                  onClick={handlePause}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
                >
                  <Pause className="w-3.5 h-3.5 fill-current" /> Pause & Notify Parent
                </button>
              ) : (
                <button
                  onClick={handleResume}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> Resume Session
                </button>
              )}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
              style={{
                width: `${Math.round(((session.current_index + 1) / (session.total_verses || 1)) * 100)}%`
              }}
            />
          </div>

          {/* Verse Display & Tap-to-Mark Stumble Word */}
          {currentVerse && (
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Verse {session.current_index + 1} of {session.total_verses}
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-black text-indigo-300 mt-0.5">
                    {currentVerse.reference}
                  </h3>
                </div>
                {session.results?.[currentVerse.id] && (
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                      session.results[currentVerse.id] === 'got_it'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    Marked: {session.results[currentVerse.id] === 'got_it' ? 'Got It ✓' : 'Missed ✗'}
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Tap any word where the quizzer stumbled to bookmark the exact spot across devices:
                </p>
                <div className="flex flex-wrap gap-1.5 text-lg sm:text-xl leading-relaxed bg-[#0b0f19] border border-slate-800 rounded-2xl p-5">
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

              {/* Action Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <button
                  onClick={handlePrev}
                  disabled={session.current_index <= 0}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>
                <button
                  onClick={() => handleGrade('missed')}
                  className="py-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/50 text-rose-200 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" /> Missed
                </button>
                <button
                  onClick={() => handleGrade('got_it')}
                  className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20"
                >
                  <Check className="w-4 h-4" /> Got It!
                </button>
                {session.current_index < session.total_verses - 1 ? (
                  <button
                    onClick={handleNext}
                    className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={handleComplete}
                    className="py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Finish
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
