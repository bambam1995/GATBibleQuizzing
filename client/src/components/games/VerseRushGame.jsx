import React, { useEffect, useRef, useState } from 'react';
import { Play, Heart, RotateCcw, Flame, Droplets } from 'lucide-react';
import { gameSound } from '../../utils/sound';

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

    const lanes = [16, 50, 82].sort(() => Math.random() - 0.5);
    return items.map((item, i) => ({
      id: `${Date.now()}-${Math.random()}`,
      word: item.word,
      isTarget: item.isTarget,
      x: lanes[i % lanes.length] + (Math.random() * 8 - 4),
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
    drops,
    reviewedIds: stateRef.current.reviewedIds || new Set()
  };

  const startGame = () => {
    const startIdx = Math.floor(Math.random() * verses.length);
    stateRef.current.reviewedIds = new Set();
    setVerseIdx(startIdx);
    setWordIdx(0);
    setHearts(3);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setVersesCompleted(0);
    setFeedback('');
    setDrops(spawnWave(startIdx, 0, 1));
    setPhase('playing');
  };

  // Smooth requestAnimationFrame falling rain loop
  useEffect(() => {
    if (phase !== 'playing') return;
    let rafId;
    let lastTs = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      let missedTarget = false;
      setDrops((prev) => {
        const next = [];
        for (const d of prev) {
          const ny = d.y + d.speed * dt;
          if (ny >= 88) {
            if (d.isTarget) missedTarget = true;
          } else {
            next.push({ ...d, y: ny });
          }
        }
        return next;
      });

      if (missedTarget) {
        const s = stateRef.current;
        gameSound.wrong(soundEnabled);
        const nextHearts = s.hearts - 1;
        setHearts(nextHearts);
        setStreak(0);
        setFeedback('Target word splashed!');
        if (nextHearts <= 0) {
          setPhase('gameover');
          onFinishGame?.({
            game_type: 'rush',
            score: s.score,
            verses_completed: s.versesCompleted,
            max_streak: s.maxStreak,
            accuracy_pct: 100,
            reviewed_verse_ids: [...s.reviewedIds]
          });
          return;
        }
        const speedMult = 1 + s.versesCompleted * 0.14;
        setDrops(spawnWave(s.verseIdx, s.wordIdx, speedMult));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase, soundEnabled]);

  const handleTapDrop = (drop) => {
    if (phase !== 'playing') return;
    if (drop.isTarget) {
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
        setVersesCompleted(nextCompleted);
        setVerseIdx(nextVIdx);
        setWordIdx(0);
        setScore(nextScore + 50);
        setFeedback(`✓ Finished ${currentVerse.reference}! Speed increased!`);
        setDrops(spawnWave(nextVIdx, 0, 1 + nextCompleted * 0.14));
      } else {
        setWordIdx(nextWIdx);
        setDrops(spawnWave(verseIdx, nextWIdx, 1 + versesCompleted * 0.14));
      }
    } else {
      gameSound.wrong(soundEnabled);
      const nextHearts = hearts - 1;
      setHearts(nextHearts);
      setStreak(0);
      setFeedback(`Oops! "${drop.word}" is a decoy.`);
      setDrops((prev) => prev.filter((d) => d.id !== drop.id));
      if (nextHearts <= 0) {
        setPhase('gameover');
        onFinishGame?.({
          game_type: 'rush',
          score,
          verses_completed: versesCompleted,
          max_streak: maxStreak,
          accuracy_pct: 100,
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
          <li>1. Words rain down; tap the <strong>next word</strong> of the verse before it hits the water.</li>
          <li>2. Decoy words fall too — tapping a decoy or letting the needed word splash costs a heart.</li>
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
            {currentVerse?.reference}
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
          <Droplets className="w-3.5 h-3.5" /> Tap words before they splash!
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
