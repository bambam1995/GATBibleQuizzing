import React, { useEffect, useRef, useState } from 'react';
import { Play, Heart, RotateCcw, Pause, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';

const COLS = 12;
const ROWS = 10;

function randomEmptyCell(occupied) {
  const occSet = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const free = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!occSet.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  return free[Math.floor(Math.random() * free.length)] || { x: 0, y: 0 };
}

export default function VerseSnakeGame({ verses, soundEnabled, onFinishGame }) {
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'paused' | 'gameover'
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [versesCompleted, setVersesCompleted] = useState(0);

  const [verseIdx, setVerseIdx] = useState(0);
  const [wordIdx, setWordIdx] = useState(0);
  const [snake, setSnake] = useState([
    { x: 4, y: 5 },
    { x: 3, y: 5 },
    { x: 2, y: 5 }
  ]);
  const [foods, setFoods] = useState([]);
  const [feedback, setFeedback] = useState('');

  const dirRef = useRef({ x: 1, y: 0 });
  const pendingDirRef = useRef({ x: 1, y: 0 });
  const touchStartRef = useRef(null);
  const reviewedRef = useRef(new Set());
  const stateRef = useRef({});

  const allWordsPool = useRef([]);
  useEffect(() => {
    const w = [];
    verses.forEach((v) => v.text.split(/\s+/).forEach((x) => x && w.push(x)));
    allWordsPool.current = [...new Set(w)];
  }, [verses]);

  const currentVerse = verses[verseIdx % verses.length] || verses[0];
  const verseWords = currentVerse ? currentVerse.text.split(/\s+/).filter(Boolean) : [];

  const spawnFoods = (snakeBody, vIdx, wIdx) => {
    const v = verses[vIdx % verses.length];
    if (!v) return [];
    const words = v.text.split(/\s+/).filter(Boolean);
    const target = words[wIdx];
    if (!target) return [];

    const pool = allWordsPool.current.filter((w) => w.toLowerCase() !== target.toLowerCase());
    const decoys = [];
    for (let i = 0; i < 2 && pool.length; i++) {
      decoys.push(pool[Math.floor(Math.random() * pool.length)]);
    }

    const placed = [...snakeBody];
    const items = [
      { word: target, isTarget: true },
      ...decoys.map((d) => ({ word: d, isTarget: false }))
    ];
    return items.map((item) => {
      const cell = randomEmptyCell(placed);
      placed.push(cell);
      return { ...item, ...cell };
    });
  };

  stateRef.current = {
    phase,
    snake,
    foods,
    verseIdx,
    wordIdx,
    hearts,
    score,
    streak,
    maxStreak,
    versesCompleted
  };

  const startGame = () => {
    const startV = Math.floor(Math.random() * verses.length);
    const initSnake = [
      { x: 4, y: 5 },
      { x: 3, y: 5 },
      { x: 2, y: 5 }
    ];
    dirRef.current = { x: 1, y: 0 };
    pendingDirRef.current = { x: 1, y: 0 };
    reviewedRef.current = new Set();
    setVerseIdx(startV);
    setWordIdx(0);
    setHearts(3);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setVersesCompleted(0);
    setFeedback('');
    setSnake(initSnake);
    setFoods(spawnFoods(initSnake, startV, 0));
    setPhase('playing');
  };

  const setDirection = (nx, ny) => {
    const cur = dirRef.current;
    if (cur.x === -nx && cur.y === -ny) return; // Prevent 180 reversal
    pendingDirRef.current = { x: nx, y: ny };
  };

  // Keyboard controls (Arrows, WASD, Spacebar to pause)
  useEffect(() => {
    const onKey = (e) => {
      if (phase !== 'playing' && phase !== 'paused') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === ' ') {
        setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p));
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') setDirection(0, -1);
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') setDirection(0, 1);
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setDirection(-1, 0);
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setDirection(1, 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  // Game Loop
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      const s = stateRef.current;
      dirRef.current = pendingDirRef.current;
      const head = s.snake[0];
      const nextHead = { x: head.x + dirRef.current.x, y: head.y + dirRef.current.y };

      // Wall or self collision -> Game Over immediately
      const hitWall = nextHead.x < 0 || nextHead.x >= COLS || nextHead.y < 0 || nextHead.y >= ROWS;
      const hitSelf = s.snake.some((seg) => seg.x === nextHead.x && seg.y === nextHead.y);
      if (hitWall || hitSelf) {
        gameSound.wrong(soundEnabled);
        setPhase('gameover');
        onFinishGame?.({
          game_type: 'snake',
          score: s.score,
          verses_completed: s.versesCompleted,
          max_streak: s.maxStreak,
          accuracy_pct: 100,
          reviewed_verse_ids: [...reviewedRef.current]
        });
        return;
      }

      const eatenFood = s.foods.find((f) => f.x === nextHead.x && f.y === nextHead.y);
      const nextSnake = [nextHead, ...s.snake];
      if (!eatenFood || !eatenFood.isTarget) {
        nextSnake.pop();
      }
      setSnake(nextSnake);

      if (eatenFood) {
        if (eatenFood.isTarget) {
          const nextStreak = s.streak + 1;
          const nextMax = Math.max(s.maxStreak, nextStreak);
          const nextScore = s.score + 15;
          setScore(nextScore);
          setStreak(nextStreak);
          setMaxStreak(nextMax);
          setFeedback('');

          const curV = verses[s.verseIdx % verses.length];
          const curWords = curV.text.split(/\s+/).filter(Boolean);
          const nextW = s.wordIdx + 1;

          if (nextW >= curWords.length) {
            gameSound.victory(soundEnabled);
            reviewedRef.current.add(curV.id);
            const nextComp = s.versesCompleted + 1;
            const nextV = (s.verseIdx + 1) % verses.length;
            setVersesCompleted(nextComp);
            setVerseIdx(nextV);
            setWordIdx(0);
            setScore(nextScore + 50);
            setFeedback(`✓ Completed ${formatVerseRef(curV)}!`);
            setFoods(spawnFoods(nextSnake, nextV, 0));
          } else {
            gameSound.correct(soundEnabled);
            setWordIdx(nextW);
            setFoods(spawnFoods(nextSnake, s.verseIdx, nextW));
          }
        } else {
          // Wrong word costs a life
          gameSound.wrong(soundEnabled);
          const nextHearts = s.hearts - 1;
          setHearts(nextHearts);
          setStreak(0);
          setFeedback(`Wrong word "${eatenFood.word}"! -1 Heart`);
          if (nextHearts <= 0) {
            setPhase('gameover');
            onFinishGame?.({
              game_type: 'snake',
              score: s.score,
              verses_completed: s.versesCompleted,
              max_streak: s.maxStreak,
              accuracy_pct: 100,
              reviewed_verse_ids: [...reviewedRef.current]
            });
            return;
          }
          setFoods((prev) => prev.filter((f) => !(f.x === eatenFood.x && f.y === eatenFood.y)));
        }
      }
    }, 240);

    return () => clearInterval(id);
  }, [phase, soundEnabled]);

  if (phase === 'intro') {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 text-center space-y-5">
        <div className="text-4xl">🐍</div>
        <h3 className="text-2xl font-black text-white">Verse Snake</h3>
        <ul className="text-left text-xs sm:text-sm text-slate-300 space-y-2 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
          <li>1. Steer the snake to eat the words of the verse <strong>in order</strong>; each word eaten grows your snake.</li>
          <li>2. Eating the wrong word costs a heart; hitting the wall or your own tail ends the run immediately.</li>
          <li>3. Use Arrow Keys / WASD, Spacebar to pause, touch swipes, or the on-screen D-Pad.</li>
        </ul>
        <button
          onClick={startGame}
          className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25"
        >
          <Play className="w-5 h-5 fill-current" /> Play Verse Snake
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-3">
      {/* HUD */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                className={`w-4 h-4 ${i < hearts ? 'text-rose-500 fill-rose-500' : 'text-slate-700'}`}
              />
            ))}
          </div>
          <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
            {formatVerseRef(currentVerse)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p))}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
            title="Pause / Resume (Space)"
          >
            {phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <span className="text-emerald-300 font-black text-sm tabular-nums">{score} pts</span>
        </div>
      </div>

      {/* Verse Built So Far */}
      <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs sm:text-sm leading-relaxed">
        <span className="text-slate-200 font-semibold">{verseWords.slice(0, wordIdx).join(' ')}</span>{' '}
        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-dashed border-emerald-400 text-emerald-300 font-bold text-xs">
          eat: {verseWords[wordIdx]}
        </span>
        {feedback && <span className="ml-3 text-amber-300 font-bold text-xs">{feedback}</span>}
      </div>

      {/* Grid Board (Swipeable) */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = t.clientY - touchStartRef.current.y;
          if (Math.abs(dx) > Math.abs(dy)) {
            if (Math.abs(dx) > 15) setDirection(dx > 0 ? 1 : -1, 0);
          } else {
            if (Math.abs(dy) > 15) setDirection(0, dy > 0 ? 1 : -1);
          }
          touchStartRef.current = null;
        }}
        className="relative w-full aspect-[12/10] rounded-2xl bg-[#0b0f19] border-2 border-slate-800 overflow-hidden select-none"
      >
        <div
          className="grid w-full h-full"
          style={{
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`
          }}
        >
          {Array.from({ length: ROWS * COLS }).map((_, idx) => {
            const x = idx % COLS;
            const y = Math.floor(idx / COLS);
            const isHead = snake[0]?.x === x && snake[0]?.y === y;
            const isBody = !isHead && snake.some((s) => s.x === x && s.y === y);
            const food = foods.find((f) => f.x === x && f.y === y);

            return (
              <div
                key={idx}
                className={`border border-slate-900/50 flex items-center justify-center relative ${
                  isHead
                    ? 'bg-emerald-400 rounded-md'
                    : isBody
                    ? 'bg-emerald-600/80 rounded-sm'
                    : ''
                }`}
              >
                {food && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] sm:text-xs font-extrabold shadow-md whitespace-nowrap z-10 ${
                      food.isTarget
                        ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200'
                        : 'bg-indigo-500/85 text-white border border-indigo-300/40'
                    }`}
                  >
                    {food.word}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {(phase === 'paused' || phase === 'gameover') && (
          <div className="absolute inset-0 bg-[#0b0f19]/85 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-4 text-center z-20">
            <h4 className="text-2xl font-black text-white">
              {phase === 'paused' ? 'Paused' : 'Game Over!'}
            </h4>
            <p className="text-xs text-slate-300">
              Score: <strong className="text-emerald-300">{score}</strong> • Verses Completed: <strong>{versesCompleted}</strong>
            </p>
            {phase === 'paused' ? (
              <button
                onClick={() => setPhase('playing')}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm"
              >
                Resume
              </button>
            ) : (
              <button
                onClick={startGame}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" /> Play Again
              </button>
            )}
          </div>
        )}
      </div>

      {/* On-Screen Mobile Directional Pad */}
      <div className="flex flex-col items-center gap-1.5 pt-1">
        <button
          type="button"
          onClick={() => setDirection(0, -1)}
          className="w-12 h-10 rounded-xl bg-slate-800 active:bg-indigo-600 border border-slate-700 flex items-center justify-center text-white"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setDirection(-1, 0)}
            className="w-12 h-10 rounded-xl bg-slate-800 active:bg-indigo-600 border border-slate-700 flex items-center justify-center text-white"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setDirection(0, 1)}
            className="w-12 h-10 rounded-xl bg-slate-800 active:bg-indigo-600 border border-slate-700 flex items-center justify-center text-white"
          >
            <ArrowDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setDirection(1, 0)}
            className="w-12 h-10 rounded-xl bg-slate-800 active:bg-indigo-600 border border-slate-700 flex items-center justify-center text-white"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
