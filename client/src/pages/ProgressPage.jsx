import React, { useEffect, useState, useCallback } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, ChevronDown, Flame, Gamepad2, Mic, RotateCcw, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, MASTERY_META, formatVerseRef } from '../utils/api';
import { getNeedToReviewVerses, getStudiedVerses, REVIEW_BADGE_CLASSES } from '../utils/review';

export default function ProgressPage() {
  const {
    users,
    currentUser,
    linkedQuizzers,
    selectedQuizzerId,
    setSelectedQuizzerId,
    defaultQuizzerId,
    progressVersion,
    versesVersion,
    openStudyForVerse,
    openStudyForLevel,
    launchReviewWithQuoting,
    launchReviewWithGames,
    addToast
  } = useApp();
  const isBeginnerQuizzer =
    currentUser?.role === 'quizzer' &&
    String(currentUser?.division || '').trim().toLowerCase() === 'beginner';

  const quizzers = users.filter((u) => u.role === 'quizzer');
  const [rows, setRows] = useState([]);
  const [activeVerse, setActiveVerse] = useState(null);
  const [expandedChapters, setExpandedChapters] = useState({});
  const [showReviewList, setShowReviewList] = useState(false);
  const [showNeedsAttention, setShowNeedsAttention] = useState(false);
  const [attentionFilter, setAttentionFilter] = useState('all'); // 'all' | '1' | '2'

  const loadProgress = useCallback(async () => {
    if (!selectedQuizzerId) {
      setRows([]);
      return;
    }
    try {
      const data = await apiFetch(`/api/progress/${selectedQuizzerId}`);
      setRows(data);
    } catch {}
  }, [selectedQuizzerId]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress, progressVersion, versesVersion]);

  const handleSetLevel = async (verseId, level) => {
    try {
      const res = await apiFetch('/api/progress/update', {
        method: 'POST',
        body: JSON.stringify({ quizzer_id: selectedQuizzerId, verse_id: verseId, mastery_level: level })
      });
      await loadProgress();
      setActiveVerse((prev) => (prev ? { ...prev, mastery_level: level } : null));
      addToast({
        type: 'success',
        title: `Updated ${res.verseRef}`,
        body: `Set to ${MASTERY_META[level].label}`,
        duration: 2500
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    }
  };

  // Group by book + chapter
  const chapters = {};
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  rows.forEach((r) => {
    counts[r.mastery_level] = (counts[r.mastery_level] || 0) + 1;
    const key = `${r.book} Chapter ${r.chapter}`;
    if (!chapters[key]) chapters[key] = [];
    chapters[key].push(r);
  });

  const total = rows.length || 1;
  const needsAttention = rows.filter((r) => r.mastery_level <= 2);
  const studiedVerses = getStudiedVerses(rows);
  const needToReview = getNeedToReviewVerses(rows);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white">Mastery Progress (Levels 1–4)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track every verse from Level 1 (Exposed) to Level 4 (Quiz-Ready / Mastered).
          </p>
        </div>

        {currentUser.role === 'coach' && quizzers.length > 0 && (
          <select
            value={selectedQuizzerId || ''}
            onChange={(e) => setSelectedQuizzerId(Number(e.target.value))}
            className="bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
          >
            {quizzers.map((q) => (
              <option key={q.id} value={q.id}>
                Quizzer: {q.name} ({q.division})
              </option>
            ))}
          </select>
        )}

        {currentUser.role === 'parent' && linkedQuizzers.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {linkedQuizzers.map((q) => (
              <button
                key={q.id}
                onClick={() => setSelectedQuizzerId(q.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  selectedQuizzerId === q.id
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {q.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Overall Segmented Progress Bar */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-white">Season Mastery Distribution</div>
          <div className="text-xs text-slate-400">
            {counts[4]} of {rows.length} verses Quiz-Ready ({Math.round((counts[4] / total) * 100)}%)
          </div>
        </div>

        <div className="w-full h-4 rounded-full bg-slate-800 overflow-hidden flex">
          {[4, 3, 2, 1].map((lvl) => {
            const pct = ((counts[lvl] || 0) / total) * 100;
            if (!pct) return null;
            return (
              <div
                key={lvl}
                className={`${MASTERY_META[lvl].bar} h-full transition-all duration-500`}
                style={{ width: `${pct}%` }}
                title={`${MASTERY_META[lvl].label}: ${counts[lvl]}`}
              />
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[1, 2, 3, 4].map((lvl) => {
            const count = counts[lvl] || 0;
            const isCoach = currentUser.role === 'coach';
            return (
              <button
                key={lvl}
                type="button"
                disabled={count === 0}
                onClick={() =>
                  isCoach
                    ? launchReviewWithQuoting('all', selectedQuizzerId, lvl)
                    : openStudyForLevel(lvl, selectedQuizzerId)
                }
                className="group rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-600 hover:bg-slate-800/80 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-slate-800 p-3 text-left transition"
              >
                <div className={`text-xs font-bold ${MASTERY_META[lvl].color}`}>
                  {MASTERY_META[lvl].label}
                </div>
                <div className="text-xl font-extrabold text-white mt-1">
                  {count}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({Math.round((count / total) * 100)}%)
                  </span>
                </div>
                <div className={`text-[10px] font-semibold mt-1.5 transition ${count > 0 ? 'text-slate-500 group-hover:text-indigo-300' : 'text-slate-600'}`}>
                  {count > 0 ? (isCoach ? 'Quote this level →' : 'Tap to study →') : '0 verses'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chapter-by-Chapter Mastery Heatmap (Collapsible Chapter Dropdowns) */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">Chapter-by-Chapter Mastery Heatmap</h3>
            <p className="text-xs text-slate-400">Tap any chapter to expand its verses, then tap a verse tile to adjust its level.</p>
          </div>
          {Object.keys(chapters).length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allOpen = {};
                  Object.keys(chapters).forEach((k) => {
                    allOpen[k] = true;
                  });
                  setExpandedChapters(allOpen);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setExpandedChapters({})}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {Object.entries(chapters).map(([chapterTitle, verseList]) => {
            const isOpen = Boolean(expandedChapters[chapterTitle]);
            const chCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
            verseList.forEach((v) => {
              chCounts[v.mastery_level] = (chCounts[v.mastery_level] || 0) + 1;
            });
            const chMastered = chCounts[4];
            const chTotal = verseList.length || 1;
            const allMastered = chMastered === verseList.length && verseList.length > 0;
            return (
              <div key={chapterTitle} className="rounded-xl bg-[#0b0f19] border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedChapters((prev) => ({
                      ...prev,
                      [chapterTitle]: !prev[chapterTitle]
                    }))
                  }
                  className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                    <h4 className="text-sm font-bold text-white">{chapterTitle}</h4>
                    <span className="text-[11px] text-slate-500">({verseList.length} verses)</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex w-28 h-2 rounded-full bg-slate-800 overflow-hidden">
                      {[4, 3, 2, 1].map((lvl) => {
                        const pct = ((chCounts[lvl] || 0) / chTotal) * 100;
                        if (!pct) return null;
                        return (
                          <div
                            key={lvl}
                            className={`${MASTERY_META[lvl].bar} h-full`}
                            style={{ width: `${pct}%` }}
                          />
                        );
                      })}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        allMastered
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {chMastered}/{verseList.length} Mastered
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="p-3.5 pt-1 border-t border-slate-800/80 grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 gap-2">
                    {verseList.map((v) => {
                      const meta = MASTERY_META[v.mastery_level];
                      return (
                        <button
                          key={v.verse_id}
                          onClick={() => setActiveVerse(v)}
                          className={`rounded-xl border p-2.5 text-left transition flex flex-col justify-between ${meta.heat}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold">
                              {v.chapter}:{v.verse}
                              {v.verse_number ? (
                                <span className="text-[10px] font-bold opacity-80 ml-1">#{v.verse_number}</span>
                              ) : null}
                            </span>
                            <span className="text-[10px] font-bold opacity-85">L{v.mastery_level}</span>
                          </div>
                          <div className="text-[10px] opacity-80 mt-1 flex items-center gap-1">
                            {v.correct_streak > 0 && <Flame className="w-3 h-3 text-amber-300" />}
                            {v.total_correct}✓ / {v.total_errors}✗
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Need to Review Section (Studied Verses Due for Quoting or Games) */}
      <div className="rounded-2xl bg-[#111827] border border-sky-500/35 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <RotateCcw className="w-4 h-4 text-sky-400" />
              <h3 className="text-base font-bold text-white">
                Need to Review ({needToReview.length} due • {studiedVerses.length} studied)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Previously studied or missed verses ready for a quick refresh by quoting or playing review games.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={studiedVerses.length === 0}
              onClick={() => launchReviewWithQuoting(needToReview.length > 0 ? 'review' : 'studied', selectedQuizzerId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-xs"
            >
              <Mic className="w-3.5 h-3.5" />
              {needToReview.length > 0 ? `Quote to Review (${needToReview.length})` : `Quote All Studied (${studiedVerses.length})`}
            </button>
            {currentUser.role !== 'coach' && (
              <button
                type="button"
                disabled={studiedVerses.length === 0}
                onClick={() => launchReviewWithGames(needToReview.length > 0 ? 'review' : 'studied', selectedQuizzerId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-extrabold text-xs"
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                {needToReview.length > 0 ? 'Play Review Games' : 'Play Games on Studied'}
              </button>
            )}
          </div>
        </div>

        {studiedVerses.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-xs">
            No verses studied yet — start studying in Study Hub or Quote &amp; Level and reviewed verses will appear here automatically.
          </div>
        ) : needToReview.length === 0 ? (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            All {studiedVerses.length} studied verses are fresh right now! You can still quote or play games on all studied verses anytime.
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowReviewList((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showReviewList ? 'rotate-180' : ''}`} />
              {showReviewList ? 'Hide verses' : `Show ${needToReview.length} verses`}
            </button>

            {showReviewList && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {needToReview.map((v) => {
                  const meta = MASTERY_META[v.mastery_level];
                  const badgeCls = REVIEW_BADGE_CLASSES[v.reviewStatus.badge] || REVIEW_BADGE_CLASSES.slate;
                  return (
                    <div
                      key={v.verse_id}
                      className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-sm text-white">{formatVerseRef(v)}</span>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}>
                              {v.reviewStatus.reason}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.bg} ${meta.border} ${meta.color}`}>
                              L{v.mastery_level}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{v.text}</p>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-500">
                          Streak: {v.correct_streak} • {v.total_correct}✓ / {v.total_errors}✗
                        </span>
                        {currentUser.role === 'coach' ? (
                          <button
                            onClick={() => setActiveVerse(v)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                          >
                            Adjust Level
                          </button>
                        ) : (
                          <button
                            onClick={() => openStudyForVerse(v.verse_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                          >
                            <BookOpen className="w-3.5 h-3.5" /> Study
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Needs Attention List (Level 1 or 2 — Collapsible Dropdown) */}
      {(() => {
        const l1Count = needsAttention.filter((v) => v.mastery_level === 1).length;
        const l2Count = needsAttention.filter((v) => v.mastery_level === 2).length;
        const visibleAttention =
          attentionFilter === 'all'
            ? needsAttention
            : needsAttention.filter((v) => v.mastery_level === Number(attentionFilter));

        return (
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3">
            <button
              type="button"
              onClick={() => setShowNeedsAttention((o) => !o)}
              className="w-full flex flex-wrap items-center justify-between gap-2 text-left"
            >
              <div className="flex flex-wrap items-center gap-2">
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    showNeedsAttention ? 'rotate-180' : ''
                  }`}
                />
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 className="text-base font-bold text-white">Needs Attention</h3>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-bold">
                  L1: {l1Count}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
                  L2: {l2Count}
                </span>
                <span className="text-xs text-slate-400">({needsAttention.length} total)</span>
              </div>
              <span className="text-[11px] font-semibold text-slate-400">
                {showNeedsAttention ? 'Hide' : 'Expand'}
              </span>
            </button>

            {showNeedsAttention && (
              <div className="space-y-3 pt-1">
                {needsAttention.length === 0 ? (
                  <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Every verse is Recitable (L3) or Quiz-Ready (L4)!
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: `All (${needsAttention.length})` },
                        { id: '1', label: `L1 Only (${l1Count})` },
                        { id: '2', label: `L2 Only (${l2Count})` }
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setAttentionFilter(f.id)}
                          className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                            attentionFilter === f.id
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {visibleAttention.map((v) => {
                        const meta = MASTERY_META[v.mastery_level];
                        return (
                          <div
                            key={v.verse_id}
                            className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-2.5"
                          >
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-sm text-white">{formatVerseRef(v)}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.bg} ${meta.border} ${meta.color}`}>
                                  {meta.short}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-2">{v.text}</p>
                            </div>
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[11px] text-slate-500">
                                Correct: {v.total_correct} • Errors: {v.total_errors}
                              </span>
                              {currentUser.role === 'coach' ? (
                                <button
                                  onClick={() => setActiveVerse(v)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                                >
                                  Adjust Level
                                </button>
                              ) : (
                                <button
                                  onClick={() => openStudyForVerse(v.verse_id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                                >
                                  <BookOpen className="w-3.5 h-3.5" /> Study Verse
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Verse Detail & Quick Level Adjust Modal */}
      {activeVerse && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">{formatVerseRef(activeVerse)}</h3>
              <button onClick={() => setActiveVerse(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed bg-slate-900/90 border border-slate-800 rounded-xl p-4">
              {activeVerse.text}
            </p>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-900 p-2.5 border border-slate-800">
                <div className="text-slate-400">Streak</div>
                <div className="font-extrabold text-amber-300 text-base">{activeVerse.correct_streak}</div>
              </div>
              <div className="rounded-lg bg-slate-900 p-2.5 border border-slate-800">
                <div className="text-slate-400">Correct</div>
                <div className="font-extrabold text-emerald-300 text-base">{activeVerse.total_correct}</div>
              </div>
              <div className="rounded-lg bg-slate-900 p-2.5 border border-slate-800">
                <div className="text-slate-400">Errors</div>
                <div className="font-extrabold text-rose-300 text-base">{activeVerse.total_errors}</div>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-400 mb-2">
                {isBeginnerQuizzer ? 'Mastery Level' : 'Set Mastery Level'}
              </div>
              {isBeginnerQuizzer ? (
                <div className="rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className={`px-2.5 py-0.5 rounded-full border font-bold ${MASTERY_META[activeVerse.mastery_level]?.bg} ${MASTERY_META[activeVerse.mastery_level]?.border} ${MASTERY_META[activeVerse.mastery_level]?.color}`}>
                    Current Level: L{activeVerse.mastery_level}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Parents and coaches set mastery levels for Beginner quizzers.
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => handleSetLevel(activeVerse.verse_id, lvl)}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        activeVerse.mastery_level === lvl
                          ? `${MASTERY_META[lvl].bg} ${MASTERY_META[lvl].border} ${MASTERY_META[lvl].color} ring-2 ring-white/20`
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      Level {lvl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {currentUser.role === 'coach' ? (
                <button
                  onClick={() => setActiveVerse(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                >
                  Close
                </button>
              ) : (
                <button
                  onClick={() => {
                    const id = activeVerse.verse_id;
                    setActiveVerse(null);
                    openStudyForVerse(id);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                >
                  Open in Study Hub
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
