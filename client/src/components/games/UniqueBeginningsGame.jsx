import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RotateCcw,
  Timer,
  Flame,
  ArrowRight,
  CheckCircle2,
  XCircle,
  BookOpen,
  Layers,
  Filter,
  Sparkles,
  Trophy
} from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { MASTERY_META, formatVerseRef } from '../../utils/api';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuestion(targetItem, activePoolItems, allItems) {
  const targetBeg = String(targetItem.uniqueBeginning || '').trim();
  const targetBegNorm = targetBeg.toLowerCase();

  // Prefer distinct distractors from the active filtered pool (same chapter first feels quiz-authentic!)
  const sameCh = activePoolItems.filter(
    (it) =>
      it.verse_id !== targetItem.verse_id &&
      it.chapter === targetItem.chapter &&
      String(it.uniqueBeginning || '').trim().toLowerCase() !== targetBegNorm
  );
  const otherPool = activePoolItems.filter(
    (it) =>
      it.verse_id !== targetItem.verse_id &&
      it.chapter !== targetItem.chapter &&
      String(it.uniqueBeginning || '').trim().toLowerCase() !== targetBegNorm
  );
  const fallbackAll = allItems.filter(
    (it) =>
      it.verse_id !== targetItem.verse_id &&
      String(it.uniqueBeginning || '').trim().toLowerCase() !== targetBegNorm
  );

  const usedNorms = new Set([targetBegNorm]);
  const distractors = [];
  const tryAddFrom = (list) => {
    for (const candidate of shuffle(list)) {
      if (distractors.length >= 3) break;
      const text = String(candidate.uniqueBeginning || '').trim();
      const norm = text.toLowerCase();
      if (!text || usedNorms.has(norm)) continue;
      usedNorms.add(norm);
      distractors.push({
        label: text,
        ref: candidate.reference,
        verseNumber: candidate.verse_number || null,
        isCorrect: false
      });
    }
  };

  tryAddFrom(sameCh);
  if (distractors.length < 3) tryAddFrom(otherPool);
  if (distractors.length < 3) tryAddFrom(fallbackAll);

  const options = shuffle([
    { label: targetBeg, ref: targetItem.reference, verseNumber: targetItem.verse_number || null, isCorrect: true },
    ...distractors
  ]);

  return {
    verseId: targetItem.verse_id,
    verseNumber: targetItem.verse_number || null,
    reference: targetItem.reference,
    chapter: targetItem.chapter,
    masteryLevel: targetItem.masteryLevel || 1,
    uniqueBeginning: targetBeg,
    wordCount: targetItem.wordCount || 1,
    remainderText: targetItem.remainderText || '',
    fullText: targetItem.fullText || '',
    options
  };
}

export default function UniqueBeginningsGame({
  allVerses = [],
  uniqueBeginnings = { items: [] },
  progressRows = [],
  needToReviewVerseIds = [],
  initialReviewOnly = false,
  initialTournamentOnly = false,
  tournamentVerseIds = [],
  tournamentName = '',
  tournamentLabel = '',
  divisionScope = 'All',
  initialChapters = [],
  initialLevels = [],
  soundEnabled = true,
  onFinishGame
}) {
  const [poolMode, setPoolMode] = useState(() =>
    initialTournamentOnly ? 'tournament' : initialReviewOnly ? 'review' : 'all'
  );
  const [selectedLevels, setSelectedLevels] = useState(() =>
    Array.isArray(initialLevels) ? initialLevels.map(Number).filter((n) => n >= 1 && n <= 4) : []
  );
  const [selectedChapters, setSelectedChapters] = useState(() =>
    Array.isArray(initialChapters) ? initialChapters.map(Number).filter((n) => n > 0) : []
  );
  const [mode, setMode] = useState('ten'); // 'ten' | 'all' | 'blitz'
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'

  const [queue, setQueue] = useState([]);
  const [qIdx, setQIdx] = useState(0);
  const [currentQ, setCurrentQ] = useState(null);
  const [feedback, setFeedback] = useState(null); // { chosenLabel, isCorrect }
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [missedItems, setMissedItems] = useState([]);
  const [lastPoolItems, setLastPoolItems] = useState([]);

  const reviewedRef = useRef(new Set());
  const finishedRef = useRef(false);
  const statsRef = useRef({});
  statsRef.current = { score, maxStreak, correctCount, answeredCount };

  useEffect(() => {
    if (initialTournamentOnly) setPoolMode('tournament');
    else if (initialReviewOnly) setPoolMode('review');
    else setPoolMode('all');
  }, [initialReviewOnly, initialTournamentOnly]);

  useEffect(() => {
    if (Array.isArray(initialChapters) && initialChapters.length > 0) {
      setSelectedChapters(initialChapters.map(Number).filter((n) => n > 0));
    }
  }, [JSON.stringify(initialChapters)]);

  useEffect(() => {
    if (Array.isArray(initialLevels) && initialLevels.length > 0) {
      setSelectedLevels(initialLevels.map(Number).filter((n) => n >= 1 && n <= 4));
    }
  }, [JSON.stringify(initialLevels)]);

  const progressMap = useMemo(() => {
    const m = new Map();
    for (const r of Array.isArray(progressRows) ? progressRows : []) {
      m.set(Number(r.verse_id), Number(r.mastery_level || 1));
    }
    return m;
  }, [progressRows]);

  const enrichedItems = useMemo(() => {
    const items = Array.isArray(uniqueBeginnings?.items) ? uniqueBeginnings.items : [];
    return items.map((it) => ({
      ...it,
      masteryLevel: progressMap.get(Number(it.verse_id)) ?? 1
    }));
  }, [uniqueBeginnings?.items, progressMap]);

  const needToReviewSet = useMemo(
    () => new Set((Array.isArray(needToReviewVerseIds) ? needToReviewVerseIds : []).map(Number)),
    [needToReviewVerseIds]
  );

  const reviewCountInDivision = useMemo(
    () => enrichedItems.filter((it) => needToReviewSet.has(Number(it.verse_id))).length,
    [enrichedItems, needToReviewSet]
  );

  const tournamentSet = useMemo(
    () => new Set((Array.isArray(tournamentVerseIds) ? tournamentVerseIds : []).map(Number)),
    [tournamentVerseIds]
  );

  const tournamentCountInDivision = useMemo(
    () => enrichedItems.filter((it) => tournamentSet.has(Number(it.verse_id))).length,
    [enrichedItems, tournamentSet]
  );

  const baseItems = useMemo(() => {
    if (poolMode === 'review') {
      return enrichedItems.filter((it) => needToReviewSet.has(Number(it.verse_id)));
    }
    if (poolMode === 'tournament' && tournamentSet.size > 0) {
      return enrichedItems.filter((it) => tournamentSet.has(Number(it.verse_id)));
    }
    return enrichedItems;
  }, [enrichedItems, poolMode, needToReviewSet, tournamentSet]);

  const chaptersMeta = useMemo(() => {
    const counts = new Map();
    let book = '';
    for (const it of baseItems) {
      if (!book && it.book) book = it.book;
      counts.set(it.chapter, (counts.get(it.chapter) || 0) + 1);
    }
    const list = [...counts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([chapter, count]) => ({ chapter, count }));
    return { book, list };
  }, [baseItems]);

  const levelCounts = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const it of baseItems) {
      if (selectedChapters.length > 0 && !selectedChapters.includes(it.chapter)) continue;
      c[it.masteryLevel] = (c[it.masteryLevel] || 0) + 1;
    }
    return c;
  }, [baseItems, selectedChapters]);

  const filteredPool = useMemo(() => {
    return baseItems.filter((it) => {
      if (selectedChapters.length > 0 && !selectedChapters.includes(it.chapter)) return false;
      if (selectedLevels.length > 0 && !selectedLevels.includes(it.masteryLevel)) return false;
      return true;
    });
  }, [baseItems, selectedChapters, selectedLevels]);

  const finishGame = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase('gameover');
    const s = statsRef.current;
    const accuracy = s.answeredCount > 0 ? Math.round((s.correctCount / s.answeredCount) * 100) : 0;
    onFinishGame?.({
      game_type: 'uniquebeg',
      score: s.score,
      verses_completed: s.correctCount,
      max_streak: s.maxStreak,
      accuracy_pct: accuracy,
      reviewed_verse_ids: [...reviewedRef.current]
    });
  };

  useEffect(() => {
    if (phase !== 'playing' || mode !== 'blitz') return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          finishGame();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, mode]);

  const toggleLevel = (lvl) => {
    setSelectedLevels((prev) =>
      prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort((a, b) => a - b)
    );
  };

  const toggleChapter = (ch) => {
    setSelectedChapters((prev) =>
      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch].sort((a, b) => a - b)
    );
  };

  const startWithPool = (poolItems, runMode = mode) => {
    if (!poolItems.length) return;
    const shuffled = shuffle(poolItems);
    const chosenQueue =
      runMode === 'ten' ? shuffled.slice(0, Math.min(10, shuffled.length)) : shuffled;

    finishedRef.current = false;
    reviewedRef.current = new Set();
    setLastPoolItems(poolItems);
    setQueue(chosenQueue);
    setQIdx(0);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setMissedItems([]);
    setTimeLeft(60);
    setFeedback(null);
    setCurrentQ(buildQuestion(chosenQueue[0], poolItems, enrichedItems));
    setPhase('playing');
  };

  const handleSelectOption = (opt) => {
    if (!currentQ || feedback) return;
    reviewedRef.current.add(currentQ.verseId);
    const isCorrect = Boolean(opt.isCorrect);
    setAnsweredCount((c) => c + 1);
    setFeedback({ chosenLabel: opt.label, isCorrect });

    if (isCorrect) {
      gameSound.correct(soundEnabled);
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 100 + nextStreak * 15);
    } else {
      gameSound.wrong(soundEnabled);
      setStreak(0);
      setMissedItems((prev) =>
        prev.some((m) => m.verse_id === currentQ.verseId)
          ? prev
          : [
              ...prev,
              {
                verse_id: currentQ.verseId,
                verseNumber: currentQ.verseNumber || null,
                reference: currentQ.reference,
                uniqueBeginning: currentQ.uniqueBeginning,
                chapter: currentQ.chapter,
                wordCount: currentQ.wordCount,
                remainderText: currentQ.remainderText,
                fullText: currentQ.fullText,
                masteryLevel: currentQ.masteryLevel
              }
            ]
      );
    }
  };

  const handleNextQuestion = () => {
    if (!feedback) return;
    if (mode === 'blitz') {
      const nextIdx = (qIdx + 1) % queue.length;
      const poolSource = lastPoolItems.length > 0 ? lastPoolItems : filteredPool;
      const nextQueue = nextIdx === 0 ? shuffle(poolSource) : queue;
      if (nextIdx === 0) setQueue(nextQueue);
      setQIdx(nextIdx);
      setFeedback(null);
      setCurrentQ(buildQuestion(nextQueue[nextIdx], poolSource, enrichedItems));
      return;
    }

    if (qIdx + 1 >= queue.length) {
      finishGame();
      return;
    }
    const nextIdx = qIdx + 1;
    setQIdx(nextIdx);
    setFeedback(null);
    setCurrentQ(
      buildQuestion(queue[nextIdx], lastPoolItems.length > 0 ? lastPoolItems : filteredPool, enrichedItems)
    );
  };

  const activeFilterSummary = useMemo(() => {
    const parts = [];
    if (poolMode === 'review') parts.push('Need to Review');
    else if (poolMode === 'tournament') parts.push(tournamentName || 'Tournament Material');
    if (selectedChapters.length === 0) parts.push('All Chapters');
    else if (selectedChapters.length === 1) parts.push(`Ch. ${selectedChapters[0]}`);
    else parts.push(`Ch. ${selectedChapters.join(', ')}`);

    if (selectedLevels.length === 0) parts.push('All Levels');
    else parts.push(selectedLevels.map((l) => `L${l}`).join(' + '));
    return parts.join(' • ');
  }, [poolMode, tournamentName, selectedChapters, selectedLevels]);

  // Empty data fallback
  if (enrichedItems.length === 0) {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-3">
        <div className="text-3xl">🔤</div>
        <h3 className="text-lg font-black text-white">Unique Beginnings Match</h3>
        <p className="text-xs text-slate-400">
          Loading unique beginnings for {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`}...
        </p>
      </div>
    );
  }

  // LOBBY / INTRO SCREEN
  if (phase === 'intro') {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="rounded-2xl bg-[#111827] border border-amber-500/35 p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl">🔤</span>
                <h3 className="text-xl font-black text-white">Unique Beginnings Match</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                See the scripture location and pick the <strong className="text-amber-300">1 correct unique beginning</strong> out of 4. Filter by any combination of levels and whole chapters!
              </p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-extrabold shrink-0 self-start sm:self-center">
              Pool: {filteredPool.length} verse{filteredPool.length === 1 ? '' : 's'}
            </div>
          </div>

          {/* Pool Source Toggle: Full Division / Tournament / Need to Review */}
          <div className="space-y-2">
            <div className={`grid gap-2 ${tournamentSet.size > 0 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                onClick={() => setPoolMode('all')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                  poolMode === 'all'
                    ? 'bg-indigo-600/25 border-indigo-400 text-white'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Full Division ({enrichedItems.length})
              </button>
              {tournamentSet.size > 0 && (
                <button
                  type="button"
                  onClick={() => setPoolMode('tournament')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    poolMode === 'tournament'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Tournament ({tournamentCountInDivision})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPoolMode('review')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                  poolMode === 'review'
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Need to Review ({reviewCountInDivision})
              </button>
            </div>
            {poolMode === 'tournament' && tournamentName && (
              <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  <strong>{tournamentName}</strong>
                  {tournamentLabel ? ` • ${tournamentLabel}` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Multi-Level Selector */}
          <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                Mastery Levels <span className="text-slate-500 normal-case font-normal">(pick one or multiple)</span>
              </span>
              {selectedLevels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedLevels([])}
                  className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300"
                >
                  All Levels
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setSelectedLevels([])}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                  selectedLevels.length === 0
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                All Levels
              </button>
              {[1, 2, 3, 4].map((lvl) => {
                const meta = MASTERY_META[lvl];
                const active = selectedLevels.includes(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => toggleLevel(lvl)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      active
                        ? `${meta.bg} ${meta.border} ${meta.color} ring-1 ring-current`
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    L{lvl} ({levelCounts[lvl] || 0})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Whole-Chapter Selector */}
          <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                Whole Chapters <span className="text-slate-500 normal-case font-normal">(pick one or multiple)</span>
              </span>
              {selectedChapters.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedChapters([])}
                  className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300"
                >
                  All Chapters
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setSelectedChapters([])}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                  selectedChapters.length === 0
                    ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                All ({baseItems.length}v)
              </button>
              {chaptersMeta.list.map(({ chapter, count }) => {
                const active = selectedChapters.includes(chapter);
                return (
                  <button
                    key={chapter}
                    type="button"
                    onClick={() => toggleChapter(chapter)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                      active
                        ? 'bg-emerald-600/30 border-emerald-400 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    Ch. {chapter} <span className="opacity-70">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { id: 'ten', label: '10 Questions', sub: 'Quick focused round' },
              { id: 'all', label: `Full Pool (${filteredPool.length})`, sub: 'Every verse selected' },
              { id: 'blitz', label: '60s Speed Blitz', sub: 'As many as you can' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`p-3 rounded-xl border text-left transition ${
                  mode === m.id
                    ? 'bg-amber-500/20 border-amber-400 text-white'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-extrabold">{m.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{m.sub}</div>
              </button>
            ))}
          </div>

          {filteredPool.length === 0 ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
              <span>No verses match those chapter &amp; level filters together.</span>
              <button
                type="button"
                onClick={() => {
                  setPoolMode('all');
                  setSelectedChapters([]);
                  setSelectedLevels([]);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => startWithPool(filteredPool, mode)}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm shadow-lg transition flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              Start Unique Beginnings ({filteredPool.length} verse{filteredPool.length === 1 ? '' : 's'})
            </button>
          )}
        </div>
      </div>
    );
  }

  // GAMEOVER / RESULTS SCREEN
  if (phase === 'gameover') {
    const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5 shadow-xl">
        <div className="text-center space-y-2">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h3 className="text-2xl font-black text-white">Round Complete!</h3>
          <p className="text-xs text-slate-400">{activeFilterSummary}</p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3">
            <div className="text-[11px] font-bold text-amber-400">Score</div>
            <div className="text-xl font-black text-white">{score}</div>
          </div>
          <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3">
            <div className="text-[11px] font-bold text-emerald-400">Accuracy</div>
            <div className="text-xl font-black text-white">{accuracy}%</div>
            <div className="text-[10px] text-slate-500">{correctCount}/{answeredCount}</div>
          </div>
          <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3">
            <div className="text-[11px] font-bold text-sky-400">Best Streak</div>
            <div className="text-xl font-black text-white">{maxStreak}</div>
          </div>
        </div>

        {missedItems.length > 0 && (
          <div className="rounded-xl bg-[#0b0f19] border border-rose-500/30 p-4 space-y-2.5 max-h-60 overflow-y-auto">
            <div className="text-xs font-extrabold text-rose-300">
              Review Missed Unique Beginnings ({missedItems.length})
            </div>
            {missedItems.map((m) => (
              <div key={m.verse_id} className="text-xs border-t border-slate-800/80 pt-2 first:border-t-0 first:pt-0">
                <span className="font-extrabold text-indigo-300">{formatVerseRef(m.reference, m.verseNumber)}</span>
                <span className="text-slate-500 mx-1.5">→</span>
                <u className="decoration-amber-400 underline-offset-4 text-amber-200 font-bold">
                  {m.uniqueBeginning}
                </u>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2.5">
          {missedItems.length > 0 && (
            <button
              type="button"
              onClick={() => startWithPool(missedItems, 'all')}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white"
            >
              Drill Missed Only ({missedItems.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => startWithPool(lastPoolItems.length > 0 ? lastPoolItems : filteredPool, mode)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-extrabold text-slate-950"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Play Again
          </button>
          <button
            type="button"
            onClick={() => setPhase('intro')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
          >
            <Filter className="w-3.5 h-3.5" /> Change Chapters / Levels
          </button>
        </div>
      </div>
    );
  }

  // PLAYING SCREEN
  const progressPct = mode === 'blitz'
    ? Math.round((timeLeft / 60) * 100)
    : Math.round(((qIdx + (feedback ? 1 : 0)) / Math.max(1, queue.length)) * 100);

  return (
    <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-4 sm:p-6 space-y-5 shadow-xl">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          {mode === 'blitz' ? (
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-extrabold ${
              timeLeft <= 10
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 animate-pulse'
                : 'bg-sky-500/20 border-sky-500/40 text-sky-300'
            }`}>
              <Timer className="w-3.5 h-3.5" /> {timeLeft}s
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-extrabold">
              {qIdx + 1} / {queue.length}
            </span>
          )}
          <span className="text-slate-400 font-semibold hidden sm:inline">{activeFilterSummary}</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
            <Flame className="w-3.5 h-3.5" /> {streak}
          </span>
          <span className="text-white font-black">{score} pts</span>
          <button
            type="button"
            onClick={() => setPhase('intro')}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300"
          >
            Filters
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${mode === 'blitz' && timeLeft <= 10 ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-400 to-emerald-400'}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Scripture Reference Prompt */}
      <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 sm:p-6 text-center space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
          Which unique beginning starts
        </div>
        <div className="text-3xl sm:text-4xl font-black text-white tracking-tight">
          {formatVerseRef(currentQ?.reference, currentQ?.verseNumber)}
        </div>
      </div>

      {/* 4 Multiple-Choice Unique Beginnings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {currentQ?.options.map((opt, idx) => {
          const letter = ['A', 'B', 'C', 'D'][idx] || String(idx + 1);
          const isChosen = feedback?.chosenLabel === opt.label;
          let btnCls =
            'bg-slate-900/90 hover:bg-indigo-600/20 border-slate-700 hover:border-indigo-400 text-white';
          if (feedback) {
            if (opt.isCorrect) {
              btnCls = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
            } else if (isChosen) {
              btnCls = 'bg-rose-500/20 border-rose-400 text-rose-100';
            } else {
              btnCls = 'bg-slate-900/40 border-slate-800 text-slate-500 opacity-70';
            }
          }

          return (
            <button
              key={`${opt.label}-${idx}`}
              type="button"
              disabled={Boolean(feedback)}
              onClick={() => handleSelectOption(opt)}
              className={`rounded-xl border p-4 text-left transition flex items-start gap-3 min-h-[68px] ${btnCls}`}
            >
              <span className="w-6 h-6 rounded-lg bg-black/30 border border-white/10 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                {letter}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-base font-bold leading-snug">&ldquo;{opt.label}&rdquo;</div>
                {feedback && !opt.isCorrect && (
                  <div className="text-[11px] opacity-75 mt-1">Actually {formatVerseRef(opt.ref, opt.verseNumber)}</div>
                )}
              </div>
              {feedback && opt.isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />}
              {feedback && isChosen && !opt.isCorrect && <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />}
            </button>
          );
        })}
      </div>

      {/* Feedback & Full Verse Reveal */}
      {feedback && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            feedback.isCorrect
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : 'bg-rose-500/10 border-rose-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-extrabold ${feedback.isCorrect ? 'text-emerald-300' : 'text-rose-300'}`}>
              {feedback.isCorrect ? `Correct! +${100 + streak * 15} pts` : `Not quite — that belongs to another verse`}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            <span className="font-extrabold text-indigo-300 mr-1.5">{formatVerseRef(currentQ.reference, currentQ.verseNumber)}:</span>
            <u className="decoration-amber-400 decoration-2 underline-offset-4 text-amber-200 font-bold">
              {currentQ.uniqueBeginning}
            </u>
            {currentQ.remainderText ? ` ${currentQ.remainderText}` : ''}
          </p>
          <button
            type="button"
            onClick={handleNextQuestion}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
          >
            {mode !== 'blitz' && qIdx + 1 >= queue.length ? 'See Results' : 'Next Verse'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
