import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Zap, RotateCcw, Timer, Flame, Lightbulb, ArrowRight, CheckCircle2, XCircle } from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';

function cleanWord(tok) {
  return String(tok || '')
    .replace(/[.,;:!?"()—–-]/g, '')
    .replace(/^'+|'+$/g, '')
    .trim()
    .toLowerCase();
}

function shuffle(arr) {
  return [...arr].sort(() => Math.random() - 0.5);
}

function buildJumpRound(poolEntries, scopedVerses, forceMode = null) {
  if (!poolEntries.length || !scopedVerses.length) return null;
  const entry = poolEntries[Math.floor(Math.random() * poolEntries.length)];
  const hit = entry.refs[0];
  if (!hit) return null;

  const isJumpToRef = forceMode ? forceMode === 'word-to-ref' : Math.random() < 0.55;
  const tokens = (hit.text || '').split(/\s+/).filter(Boolean);
  const wordPos = tokens.findIndex((t) => cleanWord(t) === entry.word);
  const startClue = Math.max(0, wordPos - 1);
  const endClue = Math.min(tokens.length, startClue + 3);
  const contextClue = wordPos >= 0 ? `"...${tokens.slice(startClue, endClue).join(' ')}..."` : hit.text;

  if (isJumpToRef || poolEntries.length < 4) {
    const decoyVerses = shuffle(scopedVerses.filter((v) => v.id !== hit.verse_id)).slice(0, 3);
    const hitLabel = formatVerseRef(hit);
    const options = shuffle([hitLabel, ...decoyVerses.map((v) => formatVerseRef(v))]);
    return {
      kind: 'word-to-ref',
      word: entry.word,
      display: entry.display,
      verseId: hit.verse_id,
      reference: hitLabel,
      fullText: hit.text,
      clue: contextClue,
      answer: hitLabel,
      options
    };
  }

  // Fill the 1x Jump Word
  const maskedText = tokens
    .map((t) => (cleanWord(t) === entry.word ? '_____' : t))
    .join(' ');
  const decoys = shuffle(poolEntries.filter((e) => e.word !== entry.word))
    .slice(0, 3)
    .map((e) => e.display);
  const options = shuffle([entry.display, ...decoys]);
  return {
    kind: 'fill-jump',
    word: entry.word,
    display: entry.display,
    verseId: hit.verse_id,
    reference: formatVerseRef(hit),
    fullText: hit.text,
    promptText: maskedText,
    answer: entry.display,
    options
  };
}

function HighlightVerse({ text, targetLower }) {
  return (
    <span>
      {String(text || '').split(/(\s+)/).map((tok, i) =>
        cleanWord(tok) === targetLower ? (
          <mark
            key={i}
            className="bg-amber-500/30 text-amber-200 px-1 rounded border border-amber-500/40 font-extrabold"
          >
            {tok}
          </mark>
        ) : (
          <React.Fragment key={i}>{tok}</React.Fragment>
        )
      )}
    </span>
  );
}

export default function JumpWordBlitzGame({
  verses = [],
  concordance,
  divisionScope = 'All',
  soundEnabled = true,
  onFinishGame
}) {
  const [mode, setMode] = useState('precision'); // 'precision' | 'blitz'
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [roundNum, setRoundNum] = useState(1);
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [clueShown, setClueShown] = useState(false);
  const [round, setRound] = useState(null);
  const [feedback, setFeedback] = useState(null); // { chosen, isCorrect }
  const [deltaFlash, setDeltaFlash] = useState(null);

  const TOTAL_PRECISION_ROUNDS = 10;
  const reviewedRef = useRef(new Set());
  const finishedRef = useRef(false);
  const statsRef = useRef({});
  statsRef.current = { score, maxStreak, correctCount, answeredCount };

  const scopedVerseIds = useMemo(() => new Set(verses.map((v) => v.id)), [verses]);

  const activeOneXEntries = useMemo(() => {
    const list = concordance?.oneX || [];
    const filtered = list.filter((e) => e.refs?.[0] && scopedVerseIds.has(e.refs[0].verse_id));
    return filtered.length >= 2 ? filtered : list;
  }, [concordance, scopedVerseIds]);

  const finishAndSave = (finalScore, finalMaxStreak, finalCorrect, finalAnswered) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    gameSound.victory(soundEnabled);
    setPhase('gameover');
    if (onFinishGame) {
      const reviewed = [...reviewedRef.current];
      onFinishGame({
        game_type: 'jumpword',
        score: finalScore,
        verses_completed: reviewed.length,
        max_streak: finalMaxStreak,
        accuracy_pct: finalAnswered ? Math.round((finalCorrect / finalAnswered) * 100) : 100,
        reviewed_verse_ids: reviewed
      });
    }
  };

  const startGame = (selectedMode = mode) => {
    setMode(selectedMode);
    reviewedRef.current = new Set();
    finishedRef.current = false;
    setRoundNum(1);
    setTimeLeft(60);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setClueShown(false);
    setFeedback(null);
    setDeltaFlash(null);
    setRound(buildJumpRound(activeOneXEntries, verses));
    setPhase('playing');
  };

  // Blitz 60s timer
  useEffect(() => {
    if (phase !== 'playing' || mode !== 'blitz') return;
    const t = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(t);
          const s = statsRef.current;
          finishAndSave(s.score, s.maxStreak, s.correctCount, s.answeredCount);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase, mode]);

  const handleAnswer = (chosen) => {
    if (!round || feedback) return;
    const isCorrect = chosen === round.answer;
    const nextAnswered = answeredCount + 1;
    setAnsweredCount(nextAnswered);

    let nextScore = score;
    let nextStreak = streak;
    let nextMax = maxStreak;
    let nextCorrect = correctCount;

    if (isCorrect) {
      nextStreak = streak + 1;
      nextMax = Math.max(maxStreak, nextStreak);
      nextCorrect = correctCount + 1;
      const basePts = clueShown ? 15 : 25;
      nextScore = score + basePts + nextStreak * 5;
      reviewedRef.current.add(round.verseId);
      if (nextStreak >= 3 && nextStreak % 3 === 0) gameSound.streak(soundEnabled);
      else gameSound.correct(soundEnabled);
      if (mode === 'blitz') {
        setTimeLeft((t) => t + 2);
        setDeltaFlash({ text: '+2s', ok: true });
      }
    } else {
      nextStreak = 0;
      nextScore = Math.max(0, score - 5);
      gameSound.wrong(soundEnabled);
      if (mode === 'blitz') {
        setTimeLeft((t) => Math.max(0, t - 3));
        setDeltaFlash({ text: '-3s', ok: false });
      }
    }

    setScore(nextScore);
    setStreak(nextStreak);
    setMaxStreak(nextMax);
    setCorrectCount(nextCorrect);
    setFeedback({ chosen, isCorrect });

    if (mode === 'blitz') {
      setTimeout(() => {
        setDeltaFlash(null);
        setFeedback(null);
        setClueShown(false);
        setRoundNum((r) => r + 1);
        setRound(buildJumpRound(activeOneXEntries, verses));
      }, 900);
    }
  };

  const handleNextPrecision = () => {
    if (roundNum >= TOTAL_PRECISION_ROUNDS) {
      finishAndSave(score, maxStreak, correctCount, answeredCount);
      return;
    }
    setFeedback(null);
    setClueShown(false);
    setRoundNum((r) => r + 1);
    setRound(buildJumpRound(activeOneXEntries, verses));
  };

  if (activeOneXEntries.length < 2 || verses.length < 2) {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
        <div className="text-3xl">⚡</div>
        <h3 className="text-lg font-extrabold text-white">Not Enough Unique Words in Filter</h3>
        <p className="text-xs text-slate-400">
          Switch to &quot;All Material&quot; or select a division/chapter with at least 2 verses to play Jump Word Blitz.
        </p>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 max-w-xl mx-auto text-center space-y-5">
        <div className="text-5xl">⚡</div>
        <div>
          <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
            {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`} • {activeOneXEntries.length} Unique 1x Words
          </span>
          <h2 className="text-2xl font-black text-white mt-3">Jump Word Blitz (1x)</h2>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">
          Master the <strong className="text-amber-300">1x unique jump words</strong> specific to your{' '}
          <strong className="text-white">{divisionScope}</strong> material. Match the unique word to its exact verse
          reference or fill in the missing jump word!
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
          <button
            type="button"
            onClick={() => startGame('precision')}
            className="rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 p-4 space-y-1 transition"
          >
            <div className="font-extrabold text-amber-300 text-sm flex items-center gap-1.5">
              <Zap className="w-4 h-4" /> 10-Round Precision
            </div>
            <div className="text-xs text-slate-300">Take your time, study each revealed verse, build streaks.</div>
          </button>

          <button
            type="button"
            onClick={() => startGame('blitz')}
            className="rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 p-4 space-y-1 transition"
          >
            <div className="font-extrabold text-rose-300 text-sm flex items-center gap-1.5">
              <Timer className="w-4 h-4" /> 60-Second Blitz
            </div>
            <div className="text-xs text-slate-300">Rapid-fire jump speed! Right = +2s, Wrong = -3s.</div>
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 100;
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 max-w-lg mx-auto text-center space-y-5">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-black text-white">Jump Word Blitz Complete!</h2>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Score</div>
            <div className="text-xl font-black text-amber-400">{score}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Best Streak</div>
            <div className="text-xl font-black text-emerald-400">{maxStreak}x</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Accuracy</div>
            <div className="text-xl font-black text-sky-400">{acc}%</div>
          </div>
        </div>
        <p className="text-xs text-emerald-300 font-semibold">
          {reviewedRef.current.size} {divisionScope} verse(s) credited toward today&apos;s review goal!
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => startGame('precision')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs"
          >
            <RotateCcw className="w-4 h-4" /> Play 10-Round
          </button>
          <button
            type="button"
            onClick={() => startGame('blitz')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
          >
            <Timer className="w-4 h-4" /> Play 60s Blitz
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* HUD */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {mode === 'blitz' ? (
            <div className={`flex items-center gap-1.5 text-lg font-black font-mono ${timeLeft <= 10 ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
              <Timer className="w-5 h-5 text-rose-400" /> {timeLeft}s
            </div>
          ) : (
            <div className="text-xs font-extrabold text-slate-300">
              Round {roundNum} / {TOTAL_PRECISION_ROUNDS}
            </div>
          )}
          {deltaFlash && (
            <span className={`px-2 py-0.5 rounded-full text-xs font-black ${deltaFlash.ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
              {deltaFlash.text}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" /> {streak}x
          </div>
          <div className="text-lg font-black text-indigo-400">{score} pts</div>
        </div>
      </div>

      {round && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5">
          {round.kind === 'word-to-ref' ? (
            <div className="text-center space-y-3">
              <span className="inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
                1x Unique Jump Word → Pick the Reference
              </span>
              <div className="text-3xl sm:text-4xl font-black text-amber-300 tracking-tight py-2">
                &ldquo;{round.display}&rdquo;
              </div>
              {!clueShown && !feedback ? (
                <button
                  type="button"
                  onClick={() => setClueShown(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-amber-400" /> Show Phrase Clue (-10 pts)
                </button>
              ) : (
                <div className="text-xs font-semibold text-sky-300 bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2 inline-block">
                  Clue: {round.clue}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
                  Fill the 1x Jump Word
                </span>
                <span className="text-xs font-extrabold text-slate-300">{round.reference}</span>
              </div>
              <p className="text-base sm:text-lg text-slate-100 leading-relaxed bg-[#0b0f19] border border-slate-800 rounded-xl p-4">
                {round.promptText}
              </p>
            </div>
          )}

          {/* Answer Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {round.options.map((opt) => {
              const isSelected = feedback?.chosen === opt;
              const isAnswer = opt === round.answer;
              let cls = 'bg-slate-900 hover:bg-indigo-600/25 border-slate-700 hover:border-indigo-500 text-white';
              if (feedback) {
                if (isAnswer) cls = 'bg-emerald-500/20 border-emerald-500 text-emerald-200';
                else if (isSelected) cls = 'bg-rose-500/20 border-rose-500 text-rose-200';
                else cls = 'bg-slate-900/50 border-slate-800 text-slate-500';
              }
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => handleAnswer(opt)}
                  className={`p-4 rounded-xl border text-sm font-bold transition text-center ${cls}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {/* Post-Answer Verse Reveal (Precision Mode & Brief Blitz Reveal) */}
          {feedback && (
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                feedback.isCorrect
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-rose-500/10 border-rose-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  {feedback.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-300">Correct! {round.reference}</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-rose-400" />
                      <span className="text-rose-300">Answer: {round.answer} ({round.reference})</span>
                    </>
                  )}
                </div>
                {mode === 'precision' && (
                  <button
                    type="button"
                    onClick={handleNextPrecision}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                  >
                    {roundNum >= TOTAL_PRECISION_ROUNDS ? 'See Results' : 'Next'} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                <HighlightVerse text={round.fullText} targetLower={round.word} />
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
