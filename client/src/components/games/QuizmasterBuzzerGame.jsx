import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Zap,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Award,
  Timer,
  FileText
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';
import {
  getDivisionConfig,
  buildBuzzerQuestionDeck
} from '../../utils/upciQuestionEngine';

const SPEED_MS = {
  relaxed: 360,
  tournament: 225,
  fast: 140
};

const SPEED_RATE = {
  relaxed: 0.92,
  tournament: 1.08,
  fast: 1.25
};

function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function stopSpeech() {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {}
}

export default function QuizmasterBuzzerGame({
  verses = [],
  concordance = null,
  uniqueBeginnings = null,
  divisionScope = 'All',
  questionSets = [],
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
  const usableSets = useMemo(
    () => (Array.isArray(questionSets) ? questionSets.filter((s) => Number(s.question_count) > 0) : []),
    [questionSets]
  );

  // Lobby settings
  const [drillLength, setDrillLength] = useState(divConfig.matchQuestions);
  const [sourceMode, setSourceMode] = useState('auto'); // 'auto' | 'set'
  const [selectedSetId, setSelectedSetId] = useState('');
  const [loadedSetQuestions, setLoadedSetQuestions] = useState([]);
  const [loadingSet, setLoadingSet] = useState(false);
  const [speed, setSpeed] = useState('tournament');
  const [readAloud, setReadAloud] = useState(false); // OFF by default per user choice

  // Match state
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [deck, setDeck] = useState([]);
  const [qIdx, setQIdx] = useState(0);
  const [streamStage, setStreamStage] = useState('qm_intro'); // 'qm_intro' | 'reading' | 'jump_clock' | 'buzzed' | 'result'
  const [shownIntroCount, setShownIntroCount] = useState(0);
  const [shownBodyCount, setShownBodyCount] = useState(0);
  const [jumpClock, setJumpClock] = useState(5.0);
  const [answerClock, setAnswerClock] = useState(30);
  const [interrupted, setInterrupted] = useState(false);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [foulCount, setFoulCount] = useState(0);
  const [interruptHits, setInterruptHits] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [quizOutAwarded, setQuizOutAwarded] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null); // { type, title, detail, chosen }
  const [foulFlash, setFoulFlash] = useState(null);

  const reviewedRef = useRef(new Set());
  const finishedRef = useRef(false);
  const currentQ = deck[qIdx] || null;
  const bodyWords = useMemo(
    () => (currentQ?.bodyText ? String(currentQ.bodyText).split(/\s+/).filter(Boolean) : []),
    [currentQ?.bodyText]
  );

  // Sync default match length when division changes
  useEffect(() => {
    setDrillLength((prev) => (prev === 15 || prev === 20 ? divConfig.matchQuestions : prev));
  }, [divConfig.matchQuestions]);

  // Cancel speech on unmount or mute
  useEffect(() => {
    if (!soundEnabled || !readAloud) stopSpeech();
    return () => stopSpeech();
  }, [soundEnabled, readAloud]);

  // Load selected uploaded question set
  useEffect(() => {
    if (sourceMode !== 'set' || !selectedSetId) {
      setLoadedSetQuestions([]);
      return;
    }
    let cancelled = false;
    setLoadingSet(true);
    apiFetch(`/api/question-sets/${selectedSetId}`)
      .then((res) => {
        if (!cancelled) {
          setLoadedSetQuestions(Array.isArray(res?.questions) ? res.questions : []);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedSetQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSet(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceMode, selectedSetId]);

  const speakCurrentQuestion = (q) => {
    if (!readAloud || !soundEnabled || !canSpeak() || !q) return;
    stopSpeech();
    try {
      const utter = new SpeechSynthesisUtterance(`${q.introText} ${q.bodyText}`);
      utter.rate = SPEED_RATE[speed] || 1.05;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  const beginQuestion = (q) => {
    setStreamStage('qm_intro');
    setShownIntroCount(0);
    setShownBodyCount(0);
    setJumpClock(5.0);
    setAnswerClock(30);
    setInterrupted(false);
    setLastOutcome(null);
    setFoulFlash(null);
    speakCurrentQuestion(q);
  };

  const startGame = () => {
    const built = buildBuzzerQuestionDeck({
      verses,
      concordance,
      uniqueBeginnings,
      divisionScope,
      count: drillLength,
      uploadedQuestions: sourceMode === 'set' && loadedSetQuestions.length > 0 ? loadedSetQuestions : null
    });
    if (!built.length) return;
    reviewedRef.current = new Set();
    finishedRef.current = false;
    setDeck(built);
    setQIdx(0);
    setScore(0);
    setCorrectCount(0);
    setErrorCount(0);
    setFoulCount(0);
    setInterruptHits(0);
    setStreak(0);
    setMaxStreak(0);
    setQuizOutAwarded(false);
    setPhase('playing');
    beginQuestion(built[0]);
  };

  // Stream intro words then body words
  useEffect(() => {
    if (phase !== 'playing' || !currentQ) return;
    if (streamStage !== 'qm_intro' && streamStage !== 'reading') return;
    if (foulFlash) return;

    const ms = SPEED_MS[speed] || 225;
    const id = setInterval(() => {
      if (streamStage === 'qm_intro') {
        setShownIntroCount((c) => {
          if (c + 1 >= currentQ.introWords.length) {
            setStreamStage('reading');
            return currentQ.introWords.length;
          }
          return c + 1;
        });
      } else {
        setShownBodyCount((c) => {
          if (c + 1 >= bodyWords.length) {
            setStreamStage('jump_clock');
            return bodyWords.length;
          }
          return c + 1;
        });
      }
    }, ms);
    return () => clearInterval(id);
  }, [phase, streamStage, currentQ, bodyWords.length, speed, foulFlash]);

  // 5-second jump clock countdown
  useEffect(() => {
    if (phase !== 'playing' || streamStage !== 'jump_clock' || !currentQ) return;
    const id = setInterval(() => {
      setJumpClock((prev) => {
        if (prev <= 0.1) {
          clearInterval(id);
          stopSpeech();
          gameSound.wrong(soundEnabled);
          setStreak(0);
          setStreamStage('result');
          setLastOutcome({
            type: 'timeout',
            title: '5-Second Jump Clock Elapsed',
            detail: 'No penalty — time ran out before buzzing in.',
            chosen: null
          });
          return 0;
        }
        return Number((prev - 0.1).toFixed(1));
      });
    }, 100);
    return () => clearInterval(id);
  }, [phase, streamStage, currentQ, soundEnabled]);

  // 30-second answer clock countdown
  useEffect(() => {
    if (phase !== 'playing' || streamStage !== 'buzzed' || !currentQ) return;
    const id = setInterval(() => {
      setAnswerClock((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          handleAnswerTimeout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, streamStage, currentQ]);

  const handleAnswerTimeout = () => {
    if (!currentQ) return;
    gameSound.wrong(soundEnabled);
    const penalty = Math.round(currentQ.points / 2);
    setScore((s) => s - penalty);
    setErrorCount((e) => e + 1);
    setStreak(0);
    setStreamStage('result');
    setLastOutcome({
      type: 'error',
      title: `30s Time Expired (-${penalty} pts)`,
      detail: `Correct answer: ${currentQ.answer}`,
      chosen: null
    });
  };

  const handleBuzz = () => {
    if (phase !== 'playing' || !currentQ || foulFlash) return;

    if (streamStage === 'qm_intro') {
      // Official UPCI intro foul!
      stopSpeech();
      gameSound.wrong(soundEnabled);
      setScore((s) => s - 5);
      setFoulCount((f) => f + 1);
      setStreak(0);
      setFoulFlash({
        title: 'JUMP FOUL (-5 pts)!',
        detail: 'You buzzed during the non-interruptible intro. Wait until the Quizmaster finishes saying "Question."'
      });
      setTimeout(() => {
        setFoulFlash(null);
        // Resume cleanly right at live question body
        setShownIntroCount(currentQ.introWords.length);
        setStreamStage('reading');
      }, 1500);
      return;
    }

    if (streamStage === 'reading' || streamStage === 'jump_clock') {
      stopSpeech();
      const wasInterrupt = streamStage === 'reading';
      setInterrupted(wasInterrupt);
      setAnswerClock(30);
      setStreamStage('buzzed');
    }
  };

  // Spacebar shortcut for buzzer
  useEffect(() => {
    if (phase !== 'playing') return;
    const onKey = (e) => {
      if (e.code !== 'Space') return;
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      if (streamStage === 'qm_intro' || streamStage === 'reading' || streamStage === 'jump_clock') {
        e.preventDefault();
        handleBuzz();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, streamStage, currentQ, foulFlash]);

  const handleSelectOption = (opt) => {
    if (streamStage !== 'buzzed' || !currentQ) return;
    const isCorrect = opt === currentQ.answer;

    if (isCorrect) {
      const interruptBonus = interrupted ? 5 : 0;
      const nextCorrect = correctCount + 1;
      const nextStreak = streak + 1;
      let bonusNote = interrupted ? ' (+5 Interrupt Bonus)' : '';
      let extraQuizOut = 0;

      if (!quizOutAwarded && nextCorrect >= divConfig.quizOutAt) {
        extraQuizOut = 10;
        setQuizOutAwarded(true);
        bonusNote += ` • QUIZ-OUT! +10 Bonus!`;
        gameSound.victory(soundEnabled);
      } else if (nextStreak >= 3 && nextStreak % 3 === 0) {
        gameSound.streak(soundEnabled);
      } else {
        gameSound.correct(soundEnabled);
      }

      setScore((s) => s + currentQ.points + interruptBonus + extraQuizOut);
      setCorrectCount(nextCorrect);
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      if (interrupted) setInterruptHits((h) => h + 1);
      for (const vid of currentQ.verseIds || []) reviewedRef.current.add(vid);

      setLastOutcome({
        type: 'correct',
        title: `Correct! +${currentQ.points + interruptBonus + extraQuizOut} pts${bonusNote}`,
        detail: currentQ.explanation,
        chosen: opt
      });
    } else {
      gameSound.wrong(soundEnabled);
      const penalty = Math.round(currentQ.points / 2);
      setScore((s) => s - penalty);
      setErrorCount((e) => e + 1);
      setStreak(0);
      setLastOutcome({
        type: 'error',
        title: `Error (-${penalty} pts — 50% of ${currentQ.points}pt question)`,
        detail: interrupted
          ? 'In UPCI quizzing, an interrupted miss is reread uninterrupted to the opposing team for full points!'
          : currentQ.explanation,
        chosen: opt
      });
    }
    setStreamStage('result');
  };

  const handleNext = () => {
    stopSpeech();
    if (qIdx + 1 >= deck.length) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        gameSound.victory(soundEnabled);
        const totalAttempted = correctCount + errorCount;
        const acc = totalAttempted > 0 ? Math.round((correctCount / totalAttempted) * 100) : 0;
        onFinishGame?.({
          game_type: 'buzzer',
          score: Math.max(0, score),
          verses_completed: reviewedRef.current.size,
          max_streak: maxStreak,
          accuracy_pct: acc,
          reviewed_verse_ids: [...reviewedRef.current]
        });
      }
      setPhase('gameover');
      return;
    }
    const nextIdx = qIdx + 1;
    setQIdx(nextIdx);
    beginQuestion(deck[nextIdx]);
  };

  if (sourceMode === 'auto' && verses.length < 2) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
        <div className="text-3xl">🎙️</div>
        <h3 className="text-lg font-extrabold text-white">Need at Least 2 Verses</h3>
        <p className="text-xs text-slate-400">
          Broaden your chapter or level filter so Quizmaster Buzzer Drill can generate answer choices.
        </p>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="text-4xl">🎙️</div>
          <h3 className="text-2xl font-black text-white">Quizmaster Buzzer Drill</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Practice listening to official <strong className="text-indigo-300">2027 UPCI {divConfig.label}</strong> phrasing, waiting past the intro, and buzzing in at tournament speed.
          </p>
        </div>

        <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 px-4 py-3 text-xs text-indigo-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">{divConfig.trackName} • {divConfig.matchQuestions}Q Match • Quiz-Out at {divConfig.quizOutAt} (+10)</span>
          <span className="text-indigo-300/90">{divConfig.tiers}</span>
        </div>

        {divConfig.excludedNote && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-[11px] text-amber-200">
            <strong>Beginner Rule:</strong> {divConfig.excludedNote}
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Question Source</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSourceMode('auto')}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${
                  sourceMode === 'auto'
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                Auto-Generated UPCI ({verses.length}v)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('set');
                  if (!selectedSetId && usableSets[0]) setSelectedSetId(String(usableSets[0].id));
                }}
                disabled={usableSets.length === 0}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition inline-flex items-center justify-center gap-1.5 ${
                  sourceMode === 'set'
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : usableSets.length === 0
                    ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                {usableSets.length > 0 ? `Uploaded Question Set (${usableSets.length})` : 'No Uploaded Sets Yet'}
              </button>
            </div>
            {sourceMode === 'set' && usableSets.length > 0 && (
              <select
                value={selectedSetId}
                onChange={(e) => setSelectedSetId(e.target.value)}
                className="w-full mt-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
              >
                {usableSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.question_count} Qs • {s.division})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Match Length</div>
              <div className="flex flex-wrap gap-1.5">
                {[5, 10, divConfig.matchQuestions].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDrillLength(n)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      drillLength === n
                        ? 'bg-indigo-600 border-indigo-400 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {n === divConfig.matchQuestions ? `Full ${n}Q` : `${n}Q`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Reading Speed</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'relaxed', label: 'Relaxed' },
                  { id: 'tournament', label: 'Tournament' },
                  { id: 'fast', label: 'Fast' }
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSpeed(s.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      speed === s.id
                        ? 'bg-amber-500 border-amber-300 text-slate-950'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800 px-4 py-3">
            <div className="text-xs">
              <div className="font-bold text-white">Quizmaster Voice (Read Aloud)</div>
              <div className="text-[11px] text-slate-400">
                {canSpeak()
                  ? 'Off by default — turn on to hear questions spoken aloud.'
                  : 'Voice readout not supported on this browser.'}
              </div>
            </div>
            <button
              type="button"
              disabled={!canSpeak()}
              onClick={() => setReadAloud((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 transition ${
                readAloud
                  ? 'bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {readAloud ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              {readAloud ? 'Read Aloud: On' : 'Read Aloud: Off'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={startGame}
          disabled={sourceMode === 'set' && (loadingSet || loadedSetQuestions.length === 0)}
          className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25"
        >
          <Zap className="w-5 h-5 fill-current" />
          {loadingSet ? 'Loading Question Set…' : 'Start Quizmaster Drill'}
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const totalAttempted = correctCount + errorCount;
    const acc = totalAttempted > 0 ? Math.round((correctCount / totalAttempted) * 100) : 0;
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-7 text-center space-y-5">
        <div className="text-4xl">{quizOutAwarded ? '🏆' : '🎙️'}</div>
        <div>
          <h3 className="text-2xl font-black text-white">This Quiz Is Closed!</h3>
          {quizOutAwarded && (
            <div className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
              <Award className="w-4 h-4" /> Quiz-Out Earned! (+10 Bonus)
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Score</div>
            <div className="text-xl font-black text-emerald-300">{score}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Accuracy</div>
            <div className="text-xl font-black text-sky-300">{acc}%</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Correct / Err</div>
            <div className="text-xl font-black text-white">{correctCount}/{errorCount}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-slate-400">Fouls / Int.</div>
            <div className="text-xl font-black text-amber-300">{foulCount} / {interruptHits}</div>
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={startGame}
            className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" /> Play Again
          </button>
          <button
            type="button"
            onClick={() => setPhase('intro')}
            className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-sm"
          >
            Change Settings
          </button>
        </div>
      </div>
    );
  }

  const displayedIntro = currentQ.introWords.slice(0, shownIntroCount).join(' ');
  const displayedBody = bodyWords.slice(0, shownBodyCount).join(' ');

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* HUD */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
            Q{qIdx + 1}/{deck.length}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300">
            {currentQ.points} pts
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200">
            {currentQ.officialType}
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-bold">
          {canSpeak() && (
            <button
              type="button"
              onClick={() => setReadAloud((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 transition ${
                readAloud
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
              }`}
              title="Toggle Quizmaster voice readout"
            >
              {readAloud ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{readAloud ? 'Voice On' : 'Voice Off'}</span>
            </button>
          )}
          <span className="text-emerald-300 font-black text-base tabular-nums">{score} pts</span>
        </div>
      </div>

      {/* Live Status Counters */}
      <div className="grid grid-cols-3 gap-2 text-[11px] font-bold">
        <div className="rounded-xl bg-[#111827] border border-slate-800 px-3 py-2 text-center text-emerald-300">
          Quiz-Out: {correctCount}/{divConfig.quizOutAt}
        </div>
        <div className="rounded-xl bg-[#111827] border border-slate-800 px-3 py-2 text-center text-rose-300">
          Errors: {errorCount}/{divConfig.errorOutAt}
        </div>
        <div className="rounded-xl bg-[#111827] border border-slate-800 px-3 py-2 text-center text-amber-300">
          Fouls: {foulCount}/3
        </div>
      </div>

      {/* Foul Flash Banner */}
      {foulFlash && (
        <div className="rounded-2xl bg-rose-500/20 border border-rose-500/50 p-4 flex items-start gap-3 text-rose-100 animate-pulse">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-black text-sm">{foulFlash.title}</div>
            <div>{foulFlash.detail}</div>
          </div>
        </div>
      )}

      {/* Streaming Question Card */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between text-[11px] font-bold">
          {streamStage === 'qm_intro' && (
            <span className="text-amber-300">⏳ Non-Interruptible Intro — Wait for &ldquo;Question.&rdquo;</span>
          )}
          {streamStage === 'reading' && (
            <span className="text-emerald-300">⚡ Question Live — Buzz Anytime to Interrupt (+5 Bonus!)</span>
          )}
          {streamStage === 'jump_clock' && (
            <span className="text-sky-300 inline-flex items-center gap-1">
              <Timer className="w-3.5 h-3.5" /> Jump Clock: {jumpClock.toFixed(1)}s left
            </span>
          )}
          {streamStage === 'buzzed' && (
            <span className="text-indigo-300 inline-flex items-center gap-1">
              <Timer className="w-3.5 h-3.5" /> Answer Clock: {answerClock}s {interrupted ? '• INTERRUPTED' : ''}
            </span>
          )}
          {streamStage === 'result' && (
            <span className="text-slate-400">{fmtCardRef(currentQ)}</span>
          )}
        </div>

        <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 min-h-[110px] space-y-2">
          <p className="text-xs sm:text-sm text-indigo-300 font-semibold italic">
            {streamStage === 'buzzed' || streamStage === 'result'
              ? currentQ.introText
              : displayedIntro || '…'}
          </p>
          {(streamStage !== 'qm_intro' || shownBodyCount > 0) && (
            <p className="text-base sm:text-lg text-white font-bold leading-relaxed">
              {streamStage === 'jump_clock' || streamStage === 'result'
                ? currentQ.bodyText
                : streamStage === 'buzzed'
                ? `${displayedBody}${shownBodyCount < bodyWords.length ? ' [INTERRUPTED]' : ''}`
                : displayedBody}
            </p>
          )}
        </div>

        {/* Big Buzzer Button */}
        {(streamStage === 'qm_intro' || streamStage === 'reading' || streamStage === 'jump_clock') && (
          <button
            type="button"
            onClick={handleBuzz}
            className={`w-full py-5 rounded-2xl font-black text-xl tracking-wide transition active:scale-[0.98] shadow-xl flex items-center justify-center gap-2.5 border-2 ${
              streamStage === 'qm_intro'
                ? 'bg-slate-800 hover:bg-rose-900/50 border-amber-500/50 text-amber-200'
                : 'bg-rose-600 hover:bg-rose-500 border-rose-300 text-white shadow-rose-600/30'
            }`}
          >
            <Zap className="w-6 h-6 fill-current" />
            {streamStage === 'qm_intro' ? 'WAIT… (INTRO PLAYING)' : 'BUZZ IN! (SPACE)'}
          </button>
        )}

        {/* Answer Options after Buzzing */}
        {streamStage === 'buzzed' && (
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-400">Pick the official answer:</div>
            <div className="grid grid-cols-1 gap-2.5">
              {currentQ.options.map((opt, idx) => (
                <button
                  key={`${idx}-${opt.slice(0, 12)}`}
                  type="button"
                  onClick={() => handleSelectOption(opt)}
                  className="p-3.5 rounded-xl bg-slate-900 hover:bg-indigo-600/25 border border-slate-700 hover:border-indigo-400 text-left text-xs sm:text-sm font-semibold text-white transition"
                >
                  <span className="inline-block w-6 text-indigo-400 font-black">{String.fromCharCode(65 + idx)}.</span>
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Result Card */}
        {streamStage === 'result' && lastOutcome && (
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-4 space-y-1.5 ${
                lastOutcome.type === 'correct'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                  : lastOutcome.type === 'error'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-100'
                  : 'bg-slate-800/80 border-slate-700 text-slate-200'
              }`}
            >
              <div className="font-black text-sm flex items-center gap-2">
                {lastOutcome.type === 'correct' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400" />
                )}
                {lastOutcome.title}
              </div>
              <div className="text-xs">
                <strong>Answer:</strong> {currentQ.answer}
              </div>
              <div className="text-xs opacity-90">{lastOutcome.detail}</div>
            </div>

            {currentQ.fullVerseText && (
              <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed">
                <span className="font-bold text-indigo-300">{fmtCardRef(currentQ)}: </span>
                {currentQ.fullVerseText}
              </div>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm inline-flex items-center justify-center gap-2"
            >
              {qIdx + 1 >= deck.length ? 'Finish Match & See Results' : 'Next Question'} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
