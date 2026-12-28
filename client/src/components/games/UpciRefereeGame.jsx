import React, { useMemo, useState } from 'react';
import { Scale, RotateCcw, ArrowRight, CheckCircle2, XCircle, Sparkles, BookOpen } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { getDivisionConfig, buildRefereeDeck } from '../../utils/upciQuestionEngine';

export default function UpciRefereeGame({
  divisionScope = 'All',
  poiEntries = [],
  soundEnabled = true,
  onFinishGame
}) {
  const divConfig = useMemo(() => getDivisionConfig(divisionScope), [divisionScope]);
  const fullDeckSize = useMemo(
    () => buildRefereeDeck({ divisionScope, poiEntries, count: 'all' }).length,
    [divisionScope, poiEntries]
  );
  const customPoiCount = useMemo(
    () =>
      divConfig.hasPoi
        ? (poiEntries || []).filter((e) => e && e.reference && String(e.reference).trim()).length
        : 0,
    [divConfig.hasPoi, poiEntries]
  );

  const [roundMode, setRoundMode] = useState(10); // 10 | 'all'
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [deck, setDeck] = useState([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedItems, setMissedItems] = useState([]);
  const [feedback, setFeedback] = useState(null); // { isCorrect, chosen }

  const current = deck[idx] || null;

  const startGame = (customDeck = null) => {
    const built =
      Array.isArray(customDeck) && customDeck.length > 0
        ? customDeck
        : buildRefereeDeck({ divisionScope, poiEntries, count: roundMode });
    if (!built.length) return;
    setDeck(built);
    setIdx(0);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setMissedItems([]);
    setFeedback(null);
    setPhase('playing');
  };

  const handleCall = (opt) => {
    if (!current || feedback) return;
    const isCorrect = opt === current.answer;
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 20 + nextStreak * 5);
      if (nextStreak >= 3 && nextStreak % 3 === 0) gameSound.streak(soundEnabled);
      else gameSound.correct(soundEnabled);
    } else {
      setStreak(0);
      setMissedItems((prev) => (prev.some((x) => x.id === current.id) ? prev : [...prev, current]));
      gameSound.wrong(soundEnabled);
    }
    setFeedback({ isCorrect, chosen: opt });
  };

  const handleNext = () => {
    if (idx + 1 >= deck.length) {
      gameSound.victory(soundEnabled);
      setPhase('gameover');
      const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
      onFinishGame?.({
        game_type: 'referee',
        score,
        verses_completed: 0,
        max_streak: maxStreak,
        accuracy_pct: acc,
        reviewed_verse_ids: []
      });
      return;
    }
    setIdx((i) => i + 1);
    setFeedback(null);
  };

  if (phase === 'intro') {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="text-4xl">⚖️</div>
          <h3 className="text-2xl font-black text-white">UPCI Rules &amp; PoI Referee Challenge</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Step into the Quizmaster &amp; Judge seat for <strong className="text-indigo-300">2027 UPCI {divConfig.label}</strong> ({divConfig.trackName}). Great for quizzers, parents, and coaches learning the official rules!
          </p>
        </div>

        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 text-xs text-slate-300 space-y-1.5">
          <div className="font-bold text-white flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-amber-400" /> Covers for {divConfig.label}:
          </div>
          <p>
            Intro &amp; Jump Fouls, 10/20/30 point tiers, Quiz-Out / Error-Out / Foul-Out, Interrupted Miss Rereads, 2027 Contest Limits, Timeouts, Overtime, and Official Points of Interpretation
            {customPoiCount > 0 ? ` (plus ${customPoiCount} live team PoI rulings!)` : '.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Round Length</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRoundMode(10)}
              className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                roundMode === 10
                  ? 'bg-indigo-600 border-indigo-400 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              10 Rulings
            </button>
            <button
              type="button"
              onClick={() => setRoundMode('all')}
              className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                roundMode === 'all'
                  ? 'bg-amber-500 border-amber-300 text-slate-950'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              Full Rulebook Blitz ({fullDeckSize})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => startGame()}
          className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25"
        >
          <Scale className="w-5 h-5" /> Start Referee Challenge
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-7 text-center space-y-5">
        <div className="text-4xl">⚖️</div>
        <h3 className="text-2xl font-black text-white">Referee Session Complete!</h3>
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
        <div className="flex flex-wrap justify-center gap-2.5">
          {missedItems.length > 0 && (
            <button
              type="button"
              onClick={() => startGame(missedItems)}
              className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" /> Drill Missed Rules ({missedItems.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => startGame()}
            className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" /> Play Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
            Ruling {idx + 1}/{deck.length}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200">
            {current.category}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-amber-300">🔥 {streak}</span>
          <span className="text-emerald-300 font-black text-base tabular-nums">{score} pts</span>
        </div>
      </div>

      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 sm:p-6 space-y-4">
        <p className="text-base sm:text-lg text-white font-bold leading-relaxed">{current.scenario}</p>

        <div className="grid grid-cols-1 gap-2.5">
          {current.options.map((opt, i) => {
            const isAnswer = opt === current.answer;
            const isChosen = feedback?.chosen === opt;
            let style = 'bg-slate-900 hover:bg-amber-500/15 border-slate-700 hover:border-amber-400 text-white';
            if (feedback) {
              if (isAnswer) style = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
              else if (isChosen) style = 'bg-rose-500/20 border-rose-400 text-rose-100';
              else style = 'bg-slate-900/50 border-slate-800 text-slate-500';
            }
            return (
              <button
                key={`${i}-${opt.slice(0, 12)}`}
                type="button"
                disabled={!!feedback}
                onClick={() => handleCall(opt)}
                className={`p-3.5 rounded-xl border text-left text-xs sm:text-sm font-semibold transition ${style}`}
              >
                <span className="inline-block w-6 font-black text-amber-400">{String.fromCharCode(65 + i)}.</span>
                {opt}
              </button>
            );
          })}
        </div>

        {feedback && (
          <div className="space-y-3 pt-1">
            <div
              className={`rounded-xl border p-4 space-y-1.5 ${
                feedback.isCorrect
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-100'
              }`}
            >
              <div className="font-black text-sm flex items-center gap-2">
                {feedback.isCorrect ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400" />
                )}
                {feedback.isCorrect ? 'Good Call!' : 'Reversed on Contest!'}
              </div>
              <div className="text-xs leading-relaxed opacity-95">{current.ruling}</div>
              <div className="text-[11px] font-bold opacity-75">{current.citation}</div>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2"
            >
              {idx + 1 >= deck.length ? 'See Final Score' : 'Next Ruling'} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
