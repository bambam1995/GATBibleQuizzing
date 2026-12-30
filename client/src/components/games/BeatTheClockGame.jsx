import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Timer, Flame } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';

function buildRapidQuestion(verses) {
  const v = verses[Math.floor(Math.random() * verses.length)];
  const words = v.text.split(/\s+/).filter(Boolean);
  const modeRoll = Math.random();

  // 1. "What comes next"
  if (modeRoll < 0.34 && words.length >= 6) {
    const pos = Math.floor(Math.random() * (words.length - 5));
    const stem = words.slice(pos, pos + 4).join(' ');
    const answer = words[pos + 4];
    const pool = verses.flatMap((x) => x.text.split(/\s+/)).filter((w) => w && w.toLowerCase() !== answer.toLowerCase());
    const decoys = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      decoys.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return {
      verseId: v.id,
      badge: 'What Comes Next?',
      prompt: `(${formatVerseRef(v)}) "...${stem} _____"`,
      answer,
      options: [answer, ...decoys].sort(() => Math.random() - 0.5)
    };
  }

  // 2. "Which verse is it"
  if (modeRoll < 0.67 && verses.length >= 4) {
    const others = verses.filter((x) => x.id !== v.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const snippetWords = words.slice(0, Math.min(12, words.length)).join(' ');
    return {
      verseId: v.id,
      badge: 'Which Verse Is It?',
      prompt: `"${snippetWords}${words.length > 12 ? '...' : ''}"`,
      answer: formatVerseRef(v),
      options: [formatVerseRef(v), ...others.map((o) => formatVerseRef(o))].sort(() => Math.random() - 0.5)
    };
  }

  // 3. "The missing word"
  const candidates = words
    .map((w, idx) => ({ w, idx }))
    .filter((x) => x.w.replace(/[^a-zA-Z]/g, '').length >= 4);
  const pick = candidates[Math.floor(Math.random() * candidates.length)] || { w: words[0], idx: 0 };
  const masked = words.map((w, i) => (i === pick.idx ? '_____' : w)).join(' ');
  const pool = verses.flatMap((x) => x.text.split(/\s+/)).filter((w) => w && w.toLowerCase() !== pick.w.toLowerCase());
  const decoys = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    decoys.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  return {
    verseId: v.id,
    badge: 'The Missing Word',
    prompt: `(${formatVerseRef(v)}) ${masked}`,
    answer: pick.w,
    options: [pick.w, ...decoys].sort(() => Math.random() - 0.5)
  };
}

export default function BeatTheClockGame({ verses, soundEnabled, onFinishGame }) {
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [question, setQuestion] = useState(null);
  const [deltaFlash, setDeltaFlash] = useState(null); // { text, type }

  const reviewedRef = useRef(new Set());
  const statsRef = useRef({});
  statsRef.current = { score, maxStreak, answeredCount, correctCount };

  const startGame = () => {
    reviewedRef.current = new Set();
    setTimeLeft(60);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setAnsweredCount(0);
    setCorrectCount(0);
    setDeltaFlash(null);
    setQuestion(buildRapidQuestion(verses));
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 0.1) {
          clearInterval(id);
          setPhase('gameover');
          const s = statsRef.current;
          const acc = s.answeredCount ? Math.round((s.correctCount / s.answeredCount) * 100) : 100;
          onFinishGame?.({
            game_type: 'clock',
            score: s.score,
            verses_completed: reviewedRef.current.size,
            max_streak: s.maxStreak,
            accuracy_pct: acc,
            reviewed_verse_ids: [...reviewedRef.current]
          });
          return 0;
        }
        return Number((prev - 0.1).toFixed(1));
      });
    }, 100);
    return () => clearInterval(id);
  }, [phase]);

  const handleAnswer = (opt) => {
    if (phase !== 'playing' || !question) return;
    const isRight = opt === question.answer;
    setAnsweredCount((c) => c + 1);

    if (isRight) {
      gameSound.correct(soundEnabled);
      reviewedRef.current.add(question.verseId);
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 10 + streak * 5);
      setTimeLeft((t) => Math.min(90, Number((t + 3).toFixed(1))));
      setDeltaFlash({ text: '+3s Correct!', type: 'good' });
      setQuestion(buildRapidQuestion(verses));
    } else {
      gameSound.wrong(soundEnabled);
      setStreak(0);
      setTimeLeft((t) => Math.max(0, Number((t - 5).toFixed(1))));
      setDeltaFlash({ text: `-5s! Answer: ${question.answer}`, type: 'bad' });
      setTimeout(() => {
        setQuestion(buildRapidQuestion(verses));
      }, 650);
    }
  };

  if (phase === 'intro') {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 text-center space-y-5">
        <div className="text-4xl">⏱️</div>
        <h3 className="text-2xl font-black text-white">Beat the Clock</h3>
        <ul className="text-left text-xs sm:text-sm text-slate-300 space-y-2 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
          <li>1. Start with <strong>60 seconds</strong> across 3 rapid formats: <em>What comes next</em>, <em>Which verse is it</em>, and <em>The missing word</em>.</li>
          <li>2. Right answers add <strong>+3 seconds</strong> and award streak bonus points.</li>
          <li>3. Wrong answers subtract <strong>5 seconds</strong> and briefly reveal the correct answer.</li>
        </ul>
        <button
          onClick={startGame}
          className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25"
        >
          <Play className="w-5 h-5 fill-current" /> Play Beat the Clock
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 0;
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-5">
        <h3 className="text-2xl font-black text-white">Time&apos;s Up!</h3>
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Score</div>
            <div className="text-xl font-black text-emerald-300">{score}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Accuracy</div>
            <div className="text-xl font-black text-sky-300">{acc}%</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Best Streak</div>
            <div className="text-xl font-black text-amber-300">{maxStreak}</div>
          </div>
        </div>
        <button
          onClick={startGame}
          className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" /> Play Again
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex items-center justify-between">
        <div className={`flex items-center gap-2 text-2xl font-black tabular-nums ${timeLeft <= 10 ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
          <Timer className="w-6 h-6 text-amber-400" />
          {timeLeft.toFixed(1)}s
        </div>
        {deltaFlash && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold ${
              deltaFlash.type === 'good'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
            }`}
          >
            {deltaFlash.text}
          </span>
        )}
        <div className="flex items-center gap-4 text-xs font-bold">
          <span className="text-amber-300 flex items-center gap-1">
            <Flame className="w-4 h-4" /> {streak}
          </span>
          <span className="text-emerald-300 text-lg font-black tabular-nums">{score} pts</span>
        </div>
      </div>

      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-100 ${timeLeft <= 10 ? 'bg-rose-500' : 'bg-amber-400'}`}
          style={{ width: `${Math.min(100, (timeLeft / 60) * 100)}%` }}
        />
      </div>

      {question && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5">
          <span className="inline-block px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
            {question.badge}
          </span>
          <p className="text-base sm:text-lg text-white font-semibold leading-relaxed">
            {question.prompt}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {question.options.map((opt, idx) => (
              <button
                key={`${opt}-${idx}`}
                onClick={() => handleAnswer(opt)}
                className="py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-400 text-white font-bold text-sm text-left transition"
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
