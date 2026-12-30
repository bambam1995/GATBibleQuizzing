import React, { useEffect, useRef, useState } from 'react';
import { Play, Heart, RotateCcw, Flame, Droplets } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';

function pickDecoys(allWords, neededWord, count = 2) {
  const pool = allWords.filter((w) => w.toLowerCase() !== neededWord.toLowerCase());
  const decoys = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    decoys.push(pool.splice(idx, 1)[0]);
  }
  return decoys;
}

export default function VerseRushGame({ verses, soundEnabled, onFinishGame }) {
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [verseIdx, setVerseIdx] = useState(0);
  const [wordIdx, setWordIdx] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [versesCompleted, setVersesCompleted] = useState(0);
  const [drops, setDrops] = useState([]);
  const [feedback, setFeedback] = useState('');

  const stateRef = useRef({});
  const allWordsPool = useRef([]);
  const dropsRef = useRef([]);
  const spawnCooldownRef = useRef(0);
  const decoysSinceTargetRef = useRef(0);
  const correctTapsRef = useRef(0);
  const wrongTapsRef = useRef(0);

  useEffect(() => {
    const words = [];
    verses.forEach((v) => {
      v.text.split(/\s+/).forEach((w) => {
        if (w.trim()) words.push(w.trim());
      });
    });
    allWordsPool.current = [...new Set(words)];
  }, [verses]);

  const currentVerse = verses[verseIdx % verses.length] || verses[0];
  const verseWords = currentVerse ? currentVerse.text.split(/\s+/).filter(Boolean) : [];
  const multiplier = Math.min(4, 1 + Math.floor(streak / 5));

  const makeDrop = (word, isTarget, existingDrops, speedMult, startY = -8) => {
    const baseLanes = [20, 50, 80];
    const openLanes = baseLanes.filter(
      (lane) => !existingDrops.some((d) => Math.abs(d.x - lane) < 16 && d.y < 24)
    );
    const lanePool = openLanes.length > 0 ? openLanes : baseLanes;
    const lane = lanePool[Math.floor(Math.random() * lanePool.length)];
    const jitter = Math.random() * 8 - 4;
    const x = Math.max(14, Math.min(86, lane + jitter));
    return {
      id: `${Date.now()}-${Math.random()}`,
      word,
      isTarget,
      x,
      y: startY,
      speed: (14 + Math.random() * 4) * speedMult
    };
  };

  const spawnWave = (vIdx, wIdx, speedMult = 1) => {
    const v = verses[vIdx % verses.length];
    if (!v) return [];
    const words = v.text.split(/\s+/).filter(Boolean);
    const needed = words[wIdx];
    if (!needed) return [];

    const decoys = pickDecoys(allWordsPool.current, needed, 2);
    const items = [
      { word: needed, isTarget: true },
      ...decoys.map((d) => ({ word: d, isTarget: false }))
    ].sort(() => Math.random() - 0.5);

    const lanes = [20, 50, 80].sort(() => Math.random() - 0.5);
    return items.map((item, i) => ({
      id: `${Date.now()}-${Math.random()}`,
      word: item.word,
      isTarget: item.isTarget,
      x: Math.max(14, Math.min(86, lanes[i % lanes.length] + (Math.random() * 8 - 4))),
      y: -8 - i * 11,
      speed: (14 + Math.random() * 4) * speedMult
    }));
  };

  stateRef.current = {
    phase,
    verseIdx,
    wordIdx,
    hearts,
    score,
    streak,
    maxStreak,
    versesCompleted,
    reviewedIds: stateRef.current.reviewedIds || new Set()
  };

  const startGame = () => {
    const startIdx = Math.floor(Math.random() * verses.length);
    stateRef.current.reviewedIds = new Set();
    stateRef.current.verseIdx = startIdx;
    stateRef.current.wordIdx = 0;
    stateRef.current.hearts = 3;
    stateRef.current.score = 0;
    stateRef.current.streak = 0;
    stateRef.current.maxStreak = 0;
    stateRef.current.versesCompleted = 0;
    correctTapsRef.current = 0;
    wrongTapsRef.current = 0;
    decoysSinceTargetRef.current = 0;
    spawnCooldownRef.current = 0.7;

    setVerseIdx(startIdx);
    setWordIdx(0);
    setHearts(3);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setVersesCompleted(0);
    setFeedback('');
    const initialDrops = spawnWave(startIdx, 0, 1);
    dropsRef.current = initialDrops;
    setDrops(initialDrops);
    setPhase('playing');
  };

  // Smooth continuous requestAnimationFrame falling rain loop
  useEffect(() => {
    if (phase !== 'playing') return;
    let rafId;
    let lastTs = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      spawnCooldownRef.current = Math.max(0, spawnCooldownRef.current - dt);

      // Advance existing drops synchronously; missed words quietly leave the screen (no penalty!)
      const next = [];
      for (const d of dropsRef.current) {
        const ny = d.y + d.speed * dt;
        if (ny < 92) {
          next.push({ ...d, y: ny });
        }
      }

      const s = stateRef.current;
      const v = verses[s.verseIdx % verses.length];
      if (v) {
        const words = v.text.split(/\s+/).filter(Boolean);
        const needed = words[s.wordIdx];
        const speedMult = 1 + s.versesCompleted * 0.14;
        const hasTargetOnScreen = next.some((d) => d.isTarget);

        if (needed && next.length < 4 && (spawnCooldownRef.current <= 0 || next.length === 0)) {
          const shouldSpawnTarget =
            !hasTargetOnScreen && (next.length === 0 || decoysSinceTargetRef.current >= 1);

          if (shouldSpawnTarget) {
            next.push(makeDrop(needed, true, next, speedMult, -8));
            decoysSinceTargetRef.current = 0;
          } else {
            const visibleLower = new Set(next.map((d) => d.word.toLowerCase()));
            const decoyCandidates = allWordsPool.current.filter(
              (w) => w.toLowerCase() !== needed.toLowerCase() && !visibleLower.has(w.toLowerCase())
            );
            const fallbackPool = allWordsPool.current.filter((w) => w.toLowerCase() !== needed.toLowerCase());
            const pool = decoyCandidates.length > 0 ? decoyCandidates : fallbackPool;
            if (pool.length > 0) {
              const chosen = pool[Math.floor(Math.random() * pool.length)];
              next.push(makeDrop(chosen, false, next, speedMult, -8));
              if (!hasTargetOnScreen) {
                decoysSinceTargetRef.current += 1;
              }
            } else if (!hasTargetOnScreen) {
              next.push(makeDrop(needed, true, next, speedMult, -8));
              decoysSinceTargetRef.current = 0;
            }
          }
          spawnCooldownRef.current = Math.max(0.55, 1.15 / speedMult);
        }
      }

      dropsRef.current = next;
      setDrops(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase, verses]);

  const computeAccuracy = () => {
    const total = correctTapsRef.current + wrongTapsRef.current;
    return total > 0 ? Math.round((correctTapsRef.current / total) * 100) : 100;
  };

  const handleTapDrop = (drop) => {
    if (phase !== 'playing') return;
    if (drop.isTarget) {
      correctTapsRef.current += 1;
      decoysSinceTargetRef.current = 0;
      const nextStreak = streak + 1;
      const nextMaxStreak = Math.max(maxStreak, nextStreak);
      const mult = Math.min(4, 1 + Math.floor(streak / 5));
      const nextScore = score + 10 * mult;
      setScore(nextScore);
      setStreak(nextStreak);
      setMaxStreak(nextMaxStreak);

      if (nextStreak % 5 === 0) {
        gameSound.streak(soundEnabled);
        setFeedback(`🔥 ${nextStreak} Streak! x${Math.min(4, 1 + Math.floor(nextStreak / 5))} Multiplier!`);
      } else {
        gameSound.correct(soundEnabled);
        setFeedback('');
      }

      const nextWIdx = wordIdx + 1;
      if (nextWIdx >= verseWords.length) {
        gameSound.victory(soundEnabled);
        stateRef.current.reviewedIds.add(currentVerse.id);
        const nextCompleted = versesCompleted + 1;
        const nextVIdx = (verseIdx + 1) % verses.length;
        const nextSpeedMult = 1 + nextCompleted * 0.14;
        stateRef.current.versesCompleted = nextCompleted;
        stateRef.current.verseIdx = nextVIdx;
        stateRef.current.wordIdx = 0;
        spawnCooldownRef.current = Math.max(0.55, 1.15 / nextSpeedMult);
        setVersesCompleted(nextCompleted);
        setVerseIdx(nextVIdx);
        setWordIdx(0);
        setScore(nextScore + 50);
        setFeedback(`✓ Finished ${formatVerseRef(currentVerse)}! Speed increased!`);
        const wave = spawnWave(nextVIdx, 0, nextSpeedMult);
        dropsRef.current = wave;
        setDrops(wave);
      } else {
        const nextSpeedMult = 1 + versesCompleted * 0.14;
        stateRef.current.wordIdx = nextWIdx;
        spawnCooldownRef.current = Math.max(0.55, 1.15 / nextSpeedMult);
        setWordIdx(nextWIdx);
        const wave = spawnWave(verseIdx, nextWIdx, nextSpeedMult);
        dropsRef.current = wave;
        setDrops(wave);
      }
    } else {
      wrongTapsRef.current += 1;
      gameSound.wrong(soundEnabled);
      const nextHearts = hearts - 1;
      stateRef.current.hearts = nextHearts;
      setHearts(nextHearts);
      setStreak(0);
      setFeedback(`Oops! "${drop.word}" is a decoy.`);
      const remaining = dropsRef.current.filter((d) => d.id !== drop.id);
      dropsRef.current = remaining;
      setDrops(remaining);
      if (nextHearts <= 0) {
        setPhase('gameover');
        onFinishGame?.({
          game_type: 'rush',
          score,
          verses_completed: versesCompleted,
          max_streak: maxStreak,
          accuracy_pct: computeAccuracy(),
          reviewed_verse_ids: [...stateRef.current.reviewedIds]
        });
      }
    }
  };

  if (phase === 'intro') {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 text-center space-y-5">
        <div className="text-4xl">🌧️</div>
        <h3 className="text-2xl font-black text-white">Verse Rush</h3>
        <ul className="text-left text-xs sm:text-sm text-slate-300 space-y-2 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
          <li>1. Words rain down continuously — tap the <strong>next word</strong> of the verse whenever you spot it.</li>
          <li>2. Missed a word? No problem! It cycles right back down with no penalty — <strong>only tapping a wrong decoy word</strong> costs a heart.</li>
          <li>3. Every 5 correct words in a row increases your score multiplier (up to x4); each verse speeds up the rain!</li>
        </ul>
        <button
          onClick={startGame}
          className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25"
        >
          <Play className="w-5 h-5 fill-current" /> Play Verse Rush
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* HUD */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                className={`w-5 h-5 ${i < hearts ? 'text-rose-500 fill-rose-500' : 'text-slate-700'}`}
              />
            ))}
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
            {formatVerseRef(currentVerse)}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs font-bold">
          <span className="text-amber-300 flex items-center gap-1">
            <Flame className="w-4 h-4" /> x{multiplier} ({streak} streak)
          </span>
          <span className="text-emerald-300 text-base font-black tabular-nums">{score} pts</span>
        </div>
      </div>

      {/* Verse Built So Far */}
      <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 min-h-[54px] text-sm leading-relaxed">
        <span className="text-slate-200 font-semibold">
          {verseWords.slice(0, wordIdx).join(' ')}
        </span>{' '}
        <span className="inline-block px-2 py-0.5 rounded bg-sky-500/20 border border-dashed border-sky-400 text-sky-300 text-xs font-bold">
          next word?
        </span>
      </div>

      {feedback && (
        <div className="text-center text-xs font-bold text-amber-300">{feedback}</div>
      )}

      {/* Rain Playfield */}
      <div className="relative h-[360px] sm:h-[420px] rounded-2xl bg-gradient-to-b from-[#0b1224] via-[#0f172a] to-sky-950/60 border border-slate-800 overflow-hidden select-none">
        {phase === 'playing' &&
          drops.map((d) => (
            <button
              key={d.id}
              onClick={() => handleTapDrop(d)}
              style={{ left: `${d.x}%`, top: `${d.y}%`, transform: 'translate(-50%, -50%)' }}
              className="absolute px-3.5 py-2 rounded-xl bg-slate-800/95 hover:bg-sky-600 active:scale-95 border border-sky-400/50 text-white font-extrabold text-sm shadow-lg transition-colors whitespace-nowrap"
            >
              {d.word}
            </button>
          ))}

        {/* Water Line */}
        <div className="absolute bottom-0 inset-x-0 h-12 bg-gradient-to-t from-sky-600/40 to-transparent border-t border-sky-400/30 flex items-center justify-center gap-1.5 text-[11px] font-bold text-sky-300/80">
          <Droplets className="w-3.5 h-3.5" /> Missed words loop back — only wrong taps cost a heart!
        </div>

        {/* Game Over Overlay */}
        {phase === 'gameover' && (
          <div className="absolute inset-0 bg-[#0b0f19]/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-4">
            <h4 className="text-2xl font-black text-white">Run Complete!</h4>
            <div className="grid grid-cols-3 gap-3 text-xs w-full max-w-sm">
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
                <div className="text-slate-400">Score</div>
                <div className="text-lg font-black text-emerald-300">{score}</div>
              </div>
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
                <div className="text-slate-400">Verses</div>
                <div className="text-lg font-black text-sky-300">{versesCompleted}</div>
              </div>
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
                <div className="text-slate-400">Best Streak</div>
                <div className="text-lg font-black text-amber-300">{maxStreak}</div>
              </div>
            </div>
            <button
              onClick={startGame}
              className="px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Play Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
