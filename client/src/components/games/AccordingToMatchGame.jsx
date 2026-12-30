import React, { useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, ArrowRight, CheckCircle2, XCircle, Sparkles } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';
import { getDivisionConfig, buildAccordingToDeck } from '../../utils/upciQuestionEngine';

export default function AccordingToMatchGame({
  verses = [],
  quickRef = null,
  divisionScope = 'All',
  soundEnabled = true,
  onFinishGame
}) {
  const divConfig = useMemo(() => getDivisionConfig(divisionScope), [divisionScope]);
  const verseNumById = useMemo(
    () => new Map(verses.map((v) => [Number(v.id), v.verse_number || null])),
    [verses]
  );
  const fmtCardRef = (card) =>
    card ? formatVerseRef(card.reference, card.verseIds?.length === 1 ? verseNumById.get(Number(card.verseIds[0])) : null) : '';

  const [focusMode, setFocusMode] = useState('mixed'); // 'mixed' | 'direct' | 'multipart' | 'chartwork'
  const [roundLen, setRoundLen] = useState(10);

  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [deck, setDeck] = useState([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedItems, setMissedItems] = useState([]);
  const [multiPicked, setMultiPicked] = useState([]);
  const [feedback, setFeedback] = useState(null); // { isCorrect, chosen }

  const reviewedRef = useRef(new Set());
  const current = deck[idx] || null;

  const startGame = (customDeck = null) => {
    const built =
      Array.isArray(customDeck) && customDeck.length > 0
        ? customDeck
        : buildAccordingToDeck({
            verses,
            quickRef,
            divisionScope,
            mode: focusMode,
            count: roundLen
          });
    if (!built.length) return;
    reviewedRef.current = new Set();
    setDeck(built);
    setIdx(0);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setMissedItems([]);
    setMultiPicked([]);
    setFeedback(null);
    setPhase('playing');
  };

  const applyOutcome = (isCorrect, chosen) => {
    if (!current || feedback) return;
    for (const vid of current.verseIds || []) reviewedRef.current.add(vid);

    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + current.points + nextStreak * 5);
      if (nextStreak >= 3 && nextStreak % 3 === 0) gameSound.streak(soundEnabled);
      else gameSound.correct(soundEnabled);
    } else {
      setStreak(0);
      setMissedItems((prev) => (prev.some((x) => x.id === current.id) ? prev : [...prev, current]));
      gameSound.wrong(soundEnabled);
    }
    setFeedback({ isCorrect, chosen });
  };

  const toggleMultiPick = (opt) => {
    if (feedback || !current) return;
    setMultiPicked((prev) => {
      if (prev.includes(opt)) return prev.filter((x) => x !== opt);
      if (prev.length >= current.neededCount) return prev;
      return [...prev, opt];
    });
  };

  const submitMulti = () => {
    if (!current || feedback || multiPicked.length !== current.neededCount) return;
    const isExactOrder = current.answerSet.every((ans, i) => multiPicked[i] === ans);
    applyOutcome(isExactOrder, multiPicked);
  };

  const handleNext = () => {
    if (idx + 1 >= deck.length) {
      gameSound.victory(soundEnabled);
      setPhase('gameover');
      const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
      onFinishGame?.({
        game_type: 'accordingto',
        score,
        verses_completed: reviewedRef.current.size,
        max_streak: maxStreak,
        accuracy_pct: acc,
        reviewed_verse_ids: [...reviewedRef.current]
      });
      return;
    }
    setIdx((i) => i + 1);
    setMultiPicked([]);
    setFeedback(null);
  };

  if (verses.length < 4) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
        <div className="text-3xl">📋</div>
        <h3 className="text-lg font-extrabold text-white">Need at Least 4 Verses</h3>
        <p className="text-xs text-slate-400">
          Broaden your chapter or level filter so we can build 4-option &ldquo;According To&rdquo; and Multi-Part questions.
        </p>
      </div>
    );
  }

  if (phase === 'intro') {
    const chartCount = quickRef
      ? (quickRef.questions?.length || 0) +
        (quickRef.numbers?.length || 0) +
        (quickRef.people?.length || 0) +
        (quickRef.places?.length || 0) +
        (quickRef.quotes?.length || 0) +
        (quickRef.exclamations?.length || 0)
      : 0;

    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="text-4xl">📋</div>
          <h3 className="text-2xl font-black text-white">&ldquo;According To&rdquo; &amp; Multi-Part Match</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Practice Direct <strong className="text-sky-300">&ldquo;According to…&rdquo;</strong> questions, ordered{' '}
            <strong className="text-indigo-300">2–{divConfig.maxMultiPart} Part</strong> answers, and{' '}
            <strong className="text-amber-300">Chart Work</strong> (Numbers, People, Places, full `?` Questions, Selah).
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Focus Mode</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'mixed', label: 'Division Mix' },
                { id: 'direct', label: 'Direct' },
                { id: 'multipart', label: `Multi-Part (2–${Math.min(3, divConfig.maxMultiPart)})` },
                { id: 'chartwork', label: `Chart Work (${chartCount})` }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={m.id === 'chartwork' && chartCount === 0}
                  onClick={() => setFocusMode(m.id)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                    focusMode === m.id
                      ? 'bg-sky-600 border-sky-400 text-white'
                      : m.id === 'chartwork' && chartCount === 0
                      ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Round Length</div>
            <div className="flex gap-2">
              {[10, 15, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRoundLen(n)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition ${
                    roundLen === n
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {n} Questions
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => startGame()}
          className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-sky-600/25"
        >
          <Play className="w-5 h-5 fill-current" /> Start Match
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-7 text-center space-y-5">
        <div className="text-4xl">📋</div>
        <h3 className="text-2xl font-black text-white">Round Complete!</h3>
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
              <Sparkles className="w-4 h-4" /> Drill Missed Only ({missedItems.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => startGame()}
            className="px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-sm inline-flex items-center gap-2"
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
            Q{idx + 1}/{deck.length}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-200">
            {current.badge}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300">
            {current.points} pts
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-amber-300">🔥 {streak}</span>
          <span className="text-emerald-300 font-black text-base tabular-nums">{score} pts</span>
        </div>
      </div>

      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 sm:p-6 space-y-4">
        <p className="text-xs sm:text-sm text-indigo-300 italic font-semibold">{current.introText}</p>
        <p className="text-base sm:text-lg text-white font-bold leading-relaxed">{current.prompt}</p>

        {current.kind === 'multipart' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {current.options.map((opt, i) => {
                const orderIdx = multiPicked.indexOf(opt);
                const selected = orderIdx >= 0;
                const correctOrder = current.answerSet.indexOf(opt);
                let style = 'bg-slate-900 hover:bg-indigo-600/25 border-slate-700 text-white';
                if (feedback) {
                  if (correctOrder >= 0) style = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
                  else if (selected) style = 'bg-rose-500/20 border-rose-400 text-rose-100';
                  else style = 'bg-slate-900/50 border-slate-800 text-slate-500';
                } else if (selected) {
                  style = 'bg-indigo-600/30 border-indigo-400 text-white ring-1 ring-indigo-400';
                }

                return (
                  <button
                    key={`${i}-${opt.slice(0, 10)}`}
                    type="button"
                    disabled={!!feedback}
                    onClick={() => toggleMultiPick(opt)}
                    className={`p-3.5 rounded-xl border text-left text-xs sm:text-sm font-semibold transition flex items-start gap-2.5 ${style}`}
                  >
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 text-[11px] font-black bg-slate-800 border border-slate-600">
                      {feedback && correctOrder >= 0
                        ? correctOrder + 1
                        : selected
                        ? orderIdx + 1
                        : '•'}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {!feedback && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMultiPicked([])}
                  disabled={multiPicked.length === 0}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-300"
                >
                  Clear Order
                </button>
                <button
                  type="button"
                  onClick={submitMulti}
                  disabled={multiPicked.length !== current.neededCount}
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-black text-xs sm:text-sm"
                >
                  Lock In {multiPicked.length}/{current.neededCount} Parts
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            {current.options.map((opt, i) => {
              const isAnswer = opt === current.answer;
              const isChosen = feedback?.chosen === opt;
              let style = 'bg-slate-900 hover:bg-sky-600/20 border-slate-700 hover:border-sky-400 text-white';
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
                  onClick={() => applyOutcome(isAnswer, opt)}
                  className={`p-3.5 rounded-xl border text-left text-xs sm:text-sm font-semibold transition ${style}`}
                >
                  <span className="inline-block w-6 font-black text-sky-400">{String.fromCharCode(65 + i)}.</span>
                  {opt}
                </button>
              );
            })}
          </div>
        )}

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
                {feedback.isCorrect ? `Correct! +${current.points + streak * 5} pts` : 'Not Quite!'}
              </div>
              <div className="text-xs opacity-90">{current.explanation}</div>
            </div>

            {current.fullVerseText && (
              <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed">
                <span className="font-bold text-indigo-300">{fmtCardRef(current)}: </span>
                {current.fullVerseText}
              </div>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-sm inline-flex items-center justify-center gap-2"
            >
              {idx + 1 >= deck.length ? 'See Final Score' : 'Next Question'} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
