import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Star, Flag, Tent, ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';

export default function VerseClimbGame({ verses, climbStops = [], soundEnabled, onSaveStop }) {
  const [activeStop, setActiveStop] = useState(null);
  const [localStopsMap, setLocalStopsMap] = useState({});
  const currentStopRef = useRef(null);
  const hasInteractedRef = useRef(false);

  // Regular stop state (scrambled word builder)
  const [placedIdx, setPlacedIdx] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [tileChoices, setTileChoices] = useState([]);

  // Boss stop state (5-question gauntlet across the block)
  const [bossQuestions, setBossQuestions] = useState([]);
  const [bossQIdx, setBossQIdx] = useState(0);
  const [bossCorrect, setBossCorrect] = useState(0);
  const [stopResult, setStopResult] = useState(null);

  // Build mountain trail: regular stops + Boss stop every 5 (or 10 if 20+) verses
  const stops = useMemo(() => {
    const bossInterval = verses.length >= 20 ? 10 : 5;
    const list = [];
    for (let i = 0; i < verses.length; i++) {
      const v = verses[i];
      list.push({
        key: `v-${v.id}`,
        type: 'verse',
        label: formatVerseRef(v),
        verse: v
      });
      if ((i + 1) % bossInterval === 0 || i === verses.length - 1) {
        const startIdx = Math.max(0, i - ((i % bossInterval)));
        const block = verses.slice(startIdx, i + 1);
        if (block.length >= 2) {
          list.push({
            key: `boss-${block[0].id}-${block[block.length - 1].id}`,
            type: 'boss',
            label: `Boss: ${formatVerseRef(block[0])} to ${formatVerseRef(block[block.length - 1])}`,
            block
          });
        }
      }
    }
    return list;
  }, [verses]);

  const progressMap = useMemo(() => {
    const m = {};
    climbStops.forEach((s) => {
      m[s.stop_key] = s;
    });
    Object.values(localStopsMap).forEach((s) => {
      const prev = m[s.stop_key];
      if (!prev) {
        m[s.stop_key] = s;
      } else {
        m[s.stop_key] = {
          ...prev,
          stars: Math.max(prev.stars || 0, s.stars || 0),
          best_score: Math.max(prev.best_score || 0, s.best_score || 0)
        };
      }
    });
    return m;
  }, [climbStops, localStopsMap]);

  const totalStarsEarned = stops.reduce((acc, s) => acc + (progressMap[s.key]?.stars || 0), 0);
  const maxStars = stops.length * 3;

  // Determine highest unlocked index
  let unlockedUntil = 0;
  for (let i = 0; i < stops.length; i++) {
    if ((progressMap[stops[i].key]?.stars || 0) > 0) {
      unlockedUntil = Math.min(stops.length - 1, i + 1);
    } else {
      break;
    }
  }

  useEffect(() => {
    if (!activeStop && (hasInteractedRef.current || unlockedUntil > 0)) {
      const raf = requestAnimationFrame(() => {
        currentStopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [activeStop, unlockedUntil]);

  const buildChoicesForWord = (v, wordIndex) => {
    const words = v.text.split(/\s+/).filter(Boolean);
    const target = words[wordIndex];
    const pool = words.filter((w) => w.toLowerCase() !== target.toLowerCase());
    const extraPool = verses.flatMap((x) => x.text.split(/\s+/)).filter((w) => w && w.toLowerCase() !== target.toLowerCase());
    const source = pool.length >= 3 ? pool : extraPool;
    const decoys = [];
    for (let i = 0; i < 3 && source.length > 0; i++) {
      decoys.push(source[Math.floor(Math.random() * source.length)]);
    }
    return [
      { word: target, isTarget: true },
      ...decoys.map((d) => ({ word: d, isTarget: false }))
    ].sort(() => Math.random() - 0.5);
  };

  const launchStop = (stop) => {
    hasInteractedRef.current = true;
    setStopResult(null);
    setActiveStop(stop);
    if (stop.type === 'verse') {
      setPlacedIdx(0);
      setMistakes(0);
      setTileChoices(buildChoicesForWord(stop.verse, 0));
    } else {
      // Build 5 Boss questions across the block
      const qs = [];
      for (let i = 0; i < 5; i++) {
        const v = stop.block[i % stop.block.length];
        const others = verses.filter((x) => x.id !== v.id).sort(() => Math.random() - 0.5).slice(0, 3);
        const ansRef = formatVerseRef(v);
        const options = [ansRef, ...others.map((o) => formatVerseRef(o))].sort(() => Math.random() - 0.5);
        qs.push({
          prompt: `Which verse says: "${v.text.slice(0, 95)}${v.text.length > 95 ? '...' : ''}"`,
          answer: ansRef,
          options
        });
      }
      setBossQuestions(qs);
      setBossQIdx(0);
      setBossCorrect(0);
    }
  };

  const handleTapTile = async (tile) => {
    if (!activeStop || stopResult) return;
    const words = activeStop.verse.text.split(/\s+/).filter(Boolean);
    if (tile.isTarget) {
      gameSound.correct(soundEnabled);
      const next = placedIdx + 1;
      if (next >= words.length) {
        gameSound.victory(soundEnabled);
        const stars = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
        const pts = stars * 100 - mistakes * 10;
        setStopResult({ stars, score: pts, passed: true });
        setLocalStopsMap((prev) => {
          const existing = prev[activeStop.key];
          return {
            ...prev,
            [activeStop.key]: {
              stop_key: activeStop.key,
              stars: Math.max(existing?.stars || 0, stars),
              best_score: Math.max(existing?.best_score || 0, pts)
            }
          };
        });
        await onSaveStop?.({
          stop_key: activeStop.key,
          stars,
          score: pts,
          reviewed_verse_ids: [activeStop.verse.id]
        });
      } else {
        setPlacedIdx(next);
        setTileChoices(buildChoicesForWord(activeStop.verse, next));
      }
    } else {
      gameSound.wrong(soundEnabled);
      setMistakes((m) => m + 1);
    }
  };

  const handleBossOption = async (opt) => {
    const q = bossQuestions[bossQIdx];
    const isRight = opt === q.answer;
    if (isRight) gameSound.correct(soundEnabled);
    else gameSound.wrong(soundEnabled);

    const nextCorrect = bossCorrect + (isRight ? 1 : 0);
    setBossCorrect(nextCorrect);

    if (bossQIdx + 1 >= bossQuestions.length) {
      const pct = nextCorrect / bossQuestions.length;
      const passed = pct >= 0.6;
      const stars = nextCorrect === 5 ? 3 : nextCorrect === 4 ? 2 : passed ? 1 : 0;
      const pts = nextCorrect * 60;
      if (passed) gameSound.victory(soundEnabled);
      setStopResult({ stars, score: pts, passed, correctCount: nextCorrect, total: bossQuestions.length });
      if (passed) {
        setLocalStopsMap((prev) => {
          const existing = prev[activeStop.key];
          return {
            ...prev,
            [activeStop.key]: {
              stop_key: activeStop.key,
              stars: Math.max(existing?.stars || 0, stars),
              best_score: Math.max(existing?.best_score || 0, pts)
            }
          };
        });
        await onSaveStop?.({
          stop_key: activeStop.key,
          stars,
          score: pts,
          reviewed_verse_ids: activeStop.block.map((b) => b.id)
        });
      }
    } else {
      setBossQIdx((idx) => idx + 1);
    }
  };

  // Active Stop Gameplay Screen
  if (activeStop) {
    const words = activeStop.type === 'verse' ? activeStop.verse.text.split(/\s+/).filter(Boolean) : [];
    const activeStopIdx = stops.findIndex((s) => s.key === activeStop.key);
    const nextStop = activeStopIdx >= 0 ? stops[activeStopIdx + 1] : null;
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveStop(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Trail
          </button>
          <span className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
            {activeStop.label}
          </span>
        </div>

        {stopResult ? (
          <div className="py-6 text-center space-y-4">
            <div className="flex items-center justify-center gap-2">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-10 h-10 ${s <= stopResult.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'}`}
                />
              ))}
            </div>
            <h4 className="text-2xl font-black text-white">
              {stopResult.passed ? 'Stop Conquered!' : 'Keep Climbing — Try Again!'}
            </h4>
            <p className="text-xs text-slate-400">
              {activeStop.type === 'boss'
                ? `Answered ${stopResult.correctCount}/${stopResult.total} Boss questions.`
                : `Completed with ${mistakes} mistake(s).`}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                onClick={() => launchStop(activeStop)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
              >
                Replay Stop
              </button>
              <button
                onClick={() => setActiveStop(null)}
                className={`px-5 py-2.5 rounded-xl text-xs font-extrabold text-white ${
                  stopResult.passed && nextStop
                    ? 'bg-slate-700 hover:bg-slate-600'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {stopResult.passed && nextStop ? 'Back to Trail' : 'Continue Trail'}
              </button>
              {stopResult.passed && nextStop && (
                <button
                  onClick={() => launchStop(nextStop)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
                >
                  Next: {nextStop.label} <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ) : activeStop.type === 'verse' ? (
          <div className="space-y-4">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Tap the next word in order</span>
              <span>Mistakes: <strong className="text-rose-400">{mistakes}</strong></span>
            </div>
            <div className="p-4 rounded-xl bg-[#0b0f19] border border-slate-800 min-h-[90px] text-base leading-relaxed">
              <span className="text-slate-100 font-semibold">{words.slice(0, placedIdx).join(' ')}</span>{' '}
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-dashed border-emerald-400 text-emerald-300 text-xs font-bold">
                next
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {tileChoices.map((t, i) => (
                <button
                  key={i}
                  onClick={() => handleTapTile(t)}
                  className="py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-400 text-white font-bold text-sm transition"
                >
                  {t.word}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* BOSS ENCOUNTER */
          <div className="space-y-4">
            <div className="flex justify-between text-xs text-amber-300 font-bold">
              <span>⚔️ Boss Question {bossQIdx + 1} / {bossQuestions.length}</span>
              <span>Score: {bossCorrect}</span>
            </div>
            <div className="p-4 rounded-xl bg-[#0b0f19] border border-amber-500/30 text-sm text-slate-100 leading-relaxed">
              {bossQuestions[bossQIdx]?.prompt}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {bossQuestions[bossQIdx]?.options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => handleBossOption(opt)}
                  className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-400 text-white font-bold text-sm text-left"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Mountain Trail Map View
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-white flex items-center gap-2">⛰️ Verse Climb</h3>
          <p className="text-xs text-slate-400">
            Stop {Math.min(unlockedUntil + 1, stops.length)} of {stops.length} • Beat Boss stops to unlock the summit!
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {stops[unlockedUntil] && (
            <button
              onClick={() => launchStop(stops[unlockedUntil])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition"
            >
              Climb Stop #{unlockedUntil + 1} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 font-black text-sm flex items-center gap-1.5">
            <Star className="w-4 h-4 fill-amber-400" /> {totalStarsEarned} / {maxStars}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-400 pb-2 border-b border-slate-800">
          <Tent className="w-4 h-4" /> Base Camp
        </div>

        {/* Top-to-bottom progression so Base Camp & Stop #1 start at the top and auto-scroll tracks progress */}
        <div className="space-y-2.5">
          {stops.map((stop, idx) => {
            const stars = progressMap[stop.key]?.stars || 0;
            const isUnlocked = idx <= unlockedUntil;
            const isCurrent = idx === unlockedUntil;

            return (
              <button
                key={stop.key}
                ref={isCurrent ? currentStopRef : null}
                disabled={!isUnlocked}
                onClick={() => launchStop(stop)}
                className={`w-full rounded-xl p-3.5 border flex items-center justify-between gap-3 text-left transition ${
                  !isUnlocked
                    ? 'bg-slate-900/40 border-slate-800/70 opacity-55 cursor-not-allowed'
                    : stop.type === 'boss'
                    ? 'bg-gradient-to-r from-amber-500/15 to-slate-900 border-amber-500/40 hover:border-amber-400'
                    : isCurrent
                    ? 'bg-indigo-600/20 border-indigo-400 shadow-lg'
                    : 'bg-slate-900/90 border-slate-700 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-lg shrink-0">
                    {!isUnlocked ? '🔒' : isCurrent ? '🧗' : stop.type === 'boss' ? '⚔️' : '✅'}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">{stop.label}</div>
                    <div className="text-[11px] text-slate-400">
                      {stop.type === 'boss' ? 'Boss Gauntlet (5 rapid questions)' : `Stop #${idx + 1}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {!isUnlocked ? (
                    <Lock className="w-4 h-4 text-slate-600" />
                  ) : (
                    [1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`w-4 h-4 ${s <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'}`}
                      />
                    ))
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 pt-2 border-t border-slate-800">
          <Flag className="w-4 h-4" /> Summit Goal
        </div>
      </div>
    </div>
  );
}
