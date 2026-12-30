import React, { useMemo, useRef, useState } from 'react';
import { Shuffle, Flame, RotateCcw, ArrowRight, CheckCircle2, XCircle, Layers } from 'lucide-react';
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

function HighlightWord({ text, targetLower, count }) {
  const cls =
    count === 1
      ? 'bg-amber-500/30 text-amber-200 border-amber-500/40'
      : count === 2
      ? 'bg-sky-500/30 text-sky-200 border-sky-500/40'
      : 'bg-violet-500/30 text-violet-200 border-violet-500/40';
  return (
    <span>
      {String(text || '').split(/(\s+)/).map((tok, i) =>
        cleanWord(tok) === targetLower ? (
          <mark key={i} className={`${cls} px-1 rounded border font-extrabold`}>
            {tok}
          </mark>
        ) : (
          <React.Fragment key={i}>{tok}</React.Fragment>
        )
      )}
    </span>
  );
}

function buildCrossRefRound(roundIndex, multiEntries, oneXEntries, scopedVerses) {
  if (!multiEntries.length || !scopedVerses.length) return null;

  const roll = roundIndex % 3;

  // Kind 2: Jump or Wait? (1x vs 2x vs 3x tournament judgment)
  if (roll === 2 && oneXEntries.length > 0) {
    const pickBucket = Math.floor(Math.random() * 3);
    const twoOnly = multiEntries.filter((e) => e.count === 2);
    const threeOnly = multiEntries.filter((e) => e.count === 3);

    let chosen = null;
    if (pickBucket === 0 || (!twoOnly.length && !threeOnly.length)) {
      chosen = oneXEntries[Math.floor(Math.random() * oneXEntries.length)];
    } else if (pickBucket === 1 && twoOnly.length) {
      chosen = twoOnly[Math.floor(Math.random() * twoOnly.length)];
    } else if (threeOnly.length) {
      chosen = threeOnly[Math.floor(Math.random() * threeOnly.length)];
    } else {
      chosen = multiEntries[Math.floor(Math.random() * multiEntries.length)];
    }

    return {
      kind: 'frequency',
      word: chosen.word,
      display: chosen.display,
      count: chosen.count,
      refs: chosen.refs,
      answer: `${chosen.count}x`,
      options: [
        { id: '1x', label: '1x — Unique Jump Word!' },
        { id: '2x', label: '2x — Double Cross-Ref' },
        { id: '3x', label: '3x — Triple Cross-Ref' }
      ]
    };
  }

  const entry = multiEntries[Math.floor(Math.random() * multiEntries.length)];
  const answerRefs = entry.refs.map((r) => r.reference);

  // Kind 1: Multi-select Find All Cross-Refs
  if (roll === 1 && entry.refs.length >= 2) {
    const decoys = shuffle(
      scopedVerses.filter((v) => !answerRefs.includes(v.reference))
    )
      .slice(0, Math.min(2, Math.max(1, 5 - answerRefs.length)))
      .map((v) => v.reference);
    const options = shuffle([...answerRefs, ...decoys]);
    return {
      kind: 'multiselect',
      word: entry.word,
      display: entry.display,
      count: entry.count,
      refs: entry.refs,
      answerSet: answerRefs,
      neededCount: answerRefs.length,
      options
    };
  }

  // Kind 0: Tell Them Apart (Disambiguate between cross-referenced verses using phrase snippet)
  const targetHit = entry.refs[Math.floor(Math.random() * entry.refs.length)];
  const tokens = (targetHit.text || '').split(/\s+/).filter(Boolean);
  const wIdx = tokens.findIndex((t) => cleanWord(t) === entry.word);
  const lo = Math.max(0, wIdx - 3);
  const hi = Math.min(tokens.length, lo + 8);
  const snippet = `${lo > 0 ? '...' : ''}${tokens.slice(lo, hi).join(' ')}${hi < tokens.length ? '...' : ''}`;

  const extraDecoys = shuffle(scopedVerses.filter((v) => !answerRefs.includes(v.reference)))
    .slice(0, Math.max(0, 4 - answerRefs.length))
    .map((v) => v.reference);
  const options = shuffle([...answerRefs, ...extraDecoys]);

  return {
    kind: 'disambiguate',
    word: entry.word,
    display: entry.display,
    count: entry.count,
    refs: entry.refs,
    targetVerseId: targetHit.verse_id,
    targetRef: targetHit.reference,
    snippet,
    answer: targetHit.reference,
    options
  };
}

export default function CrossRefShowdownGame({
  verses = [],
  concordance,
  divisionScope = 'All',
  soundEnabled = true,
  onFinishGame
}) {
  const TOTAL_ROUNDS = 10;
  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [roundNum, setRoundNum] = useState(1);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [round, setRound] = useState(null);
  const [selectedMulti, setSelectedMulti] = useState([]);
  const [feedback, setFeedback] = useState(null); // { isCorrect, chosenLabel }

  const reviewedRef = useRef(new Set());
  const scopedVerseIds = useMemo(() => new Set(verses.map((v) => v.id)), [verses]);

  // Prefer 2x & 3x words spanning 2+ distinct verses inside active filter
  const multiEntries = useMemo(() => {
    const combined = [...(concordance?.twoX || []), ...(concordance?.threeX || [])];
    const withMultipleVerses = combined.filter(
      (e) => e.refs.length >= 2 && e.refs.some((r) => scopedVerseIds.has(r.verse_id))
    );
    if (withMultipleVerses.length >= 3) return withMultipleVerses;
    const anyMulti = combined.filter((e) => e.refs.length >= 2);
    return anyMulti.length > 0 ? anyMulti : combined;
  }, [concordance, scopedVerseIds]);

  const oneXEntries = useMemo(() => {
    const list = concordance?.oneX || [];
    const scoped = list.filter((e) => e.refs?.[0] && scopedVerseIds.has(e.refs[0].verse_id));
    return scoped.length > 0 ? scoped : list;
  }, [concordance, scopedVerseIds]);

  const startGame = () => {
    reviewedRef.current = new Set();
    setRoundNum(1);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setSelectedMulti([]);
    setFeedback(null);
    setRound(buildCrossRefRound(0, multiEntries, oneXEntries, verses));
    setPhase('playing');
  };

  const applyResult = (isCorrect, chosenLabel) => {
    if (feedback) return;
    setAnsweredCount((c) => c + 1);
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 30 + nextStreak * 5);
      for (const r of round.refs || []) {
        reviewedRef.current.add(r.verse_id);
      }
      if (nextStreak >= 3 && nextStreak % 3 === 0) gameSound.streak(soundEnabled);
      else gameSound.correct(soundEnabled);
    } else {
      setStreak(0);
      setScore((s) => Math.max(0, s - 5));
      gameSound.wrong(soundEnabled);
    }
    setFeedback({ isCorrect, chosenLabel });
  };

  const toggleMultiOption = (opt) => {
    if (feedback) return;
    setSelectedMulti((prev) =>
      prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
    );
  };

  const submitMulti = () => {
    if (!round || feedback) return;
    const expected = new Set(round.answerSet);
    const chosen = new Set(selectedMulti);
    const isCorrect =
      expected.size === chosen.size && [...expected].every((x) => chosen.has(x));
    applyResult(isCorrect, selectedMulti.join(', '));
  };

  const handleNext = () => {
    if (roundNum >= TOTAL_ROUNDS) {
      gameSound.victory(soundEnabled);
      setPhase('gameover');
      if (onFinishGame) {
        const reviewed = [...reviewedRef.current];
        onFinishGame({
          game_type: 'crossref',
          score,
          verses_completed: reviewed.length,
          max_streak: maxStreak,
          accuracy_pct: answeredCount ? Math.round((correctCount / answeredCount) * 100) : 100,
          reviewed_verse_ids: reviewed
        });
      }
      return;
    }
    const nextNum = roundNum + 1;
    setRoundNum(nextNum);
    setSelectedMulti([]);
    setFeedback(null);
    setRound(buildCrossRefRound(nextNum - 1, multiEntries, oneXEntries, verses));
  };

  if (multiEntries.length === 0 || verses.length < 2) {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
        <div className="text-3xl">🔀</div>
        <h3 className="text-lg font-extrabold text-white">Need More Cross-Reference Verses</h3>
        <p className="text-xs text-slate-400">
          Select a division or &quot;All Material&quot; scope that has 2x and 3x shared words to play Cross-Ref Showdown.
        </p>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 max-w-xl mx-auto text-center space-y-5">
        <div className="text-5xl">🔀</div>
        <div>
          <span className="px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-extrabold">
            {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`} • {multiEntries.length} Shared 2x/3x Words
          </span>
          <h2 className="text-2xl font-black text-white mt-3">Cross-Ref Showdown (2x &amp; 3x)</h2>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">
          Train tournament-level cross-reference discipline in your{' '}
          <strong className="text-white">{divisionScope}</strong> material: distinguish look-alike{' '}
          <strong className="text-sky-300">2x</strong> and <strong className="text-violet-300">3x</strong> verses,
          collect every matching reference, and know when to jump vs. wait!
        </p>
        <button
          type="button"
          onClick={startGame}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg"
        >
          <Shuffle className="w-4 h-4" /> Start 10-Round Showdown
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 100;
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 max-w-lg mx-auto text-center space-y-5">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-black text-white">Cross-Ref Showdown Complete!</h2>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Score</div>
            <div className="text-xl font-black text-sky-400">{score}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Best Streak</div>
            <div className="text-xl font-black text-emerald-400">{maxStreak}x</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400 font-bold">Accuracy</div>
            <div className="text-xl font-black text-amber-400">{acc}%</div>
          </div>
        </div>
        <p className="text-xs text-emerald-300 font-semibold">
          {reviewedRef.current.size} cross-referenced {divisionScope} verse(s) credited toward today&apos;s review!
        </p>
        <button
          type="button"
          onClick={startGame}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs"
        >
          <RotateCcw className="w-4 h-4" /> Play Again
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* HUD */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex items-center justify-between gap-3">
        <div className="text-xs font-extrabold text-slate-300">
          Round {roundNum} / {TOTAL_ROUNDS}
        </div>
        <div className="flex items-center gap-3">
          <div className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" /> {streak}x
          </div>
          <div className="text-lg font-black text-sky-400">{score} pts</div>
        </div>
      </div>

      {round && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5">
          {round.kind === 'disambiguate' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                  round.count === 2
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    : 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                }`}>
                  Tell Them Apart • {round.count}x Word &ldquo;{round.display}&rdquo;
                </span>
                <span className="text-[11px] text-slate-400">Pick the exact verse for this phrase</span>
              </div>
              <div className="p-4 rounded-xl bg-[#0b0f19] border border-slate-800 text-base text-slate-100 leading-relaxed">
                <HighlightWord text={round.snippet} targetLower={round.word} count={round.count} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {round.options.map((opt) => {
                  const isAnswer = opt === round.answer;
                  const isChosen = feedback?.chosenLabel === opt;
                  let cls = 'bg-slate-900 hover:bg-sky-600/25 border-slate-700 hover:border-sky-500 text-white';
                  if (feedback) {
                    if (isAnswer) cls = 'bg-emerald-500/20 border-emerald-500 text-emerald-200';
                    else if (isChosen) cls = 'bg-rose-500/20 border-rose-500 text-rose-200';
                    else cls = 'bg-slate-900/50 border-slate-800 text-slate-500';
                  }
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => applyResult(opt === round.answer, opt)}
                      className={`p-4 rounded-xl border text-sm font-bold transition ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {round.kind === 'multiselect' && (
            <div className="space-y-3">
              <div className="text-center space-y-2">
                <span className={`inline-block px-3 py-1 rounded-full text-xs font-extrabold border ${
                  round.count === 2
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    : 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                }`}>
                  Find All {round.neededCount} Cross-References ({round.count}x in {divisionScope})
                </span>
                <div className="text-3xl font-black text-white">&ldquo;{round.display}&rdquo;</div>
                <p className="text-xs text-slate-400">
                  Tap all {round.neededCount} verses that contain this word ({selectedMulti.length}/{round.neededCount} selected)
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {round.options.map((opt) => {
                  const isPicked = selectedMulti.includes(opt);
                  const isInAnswer = round.answerSet.includes(opt);
                  let cls = isPicked
                    ? 'bg-sky-600/30 border-sky-400 text-sky-100'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200';
                  if (feedback) {
                    if (isInAnswer && isPicked) cls = 'bg-emerald-500/25 border-emerald-500 text-emerald-200';
                    else if (isInAnswer && !isPicked) cls = 'bg-amber-500/20 border-amber-500 text-amber-200';
                    else if (!isInAnswer && isPicked) cls = 'bg-rose-500/25 border-rose-500 text-rose-200';
                    else cls = 'bg-slate-900/50 border-slate-800 text-slate-500';
                  }
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => toggleMultiOption(opt)}
                      className={`p-3.5 rounded-xl border text-sm font-bold transition ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {!feedback && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    disabled={selectedMulti.length === 0}
                    onClick={submitMulti}
                    className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-extrabold"
                  >
                    Lock In Answer
                  </button>
                </div>
              )}
            </div>
          )}

          {round.kind === 'frequency' && (
            <div className="space-y-4 text-center">
              <span className="inline-block px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
                Jump or Wait? How many times in {divisionScope}?
              </span>
              <div className="text-3xl sm:text-4xl font-black text-white py-1">
                &ldquo;{round.display}&rdquo;
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {round.options.map((opt) => {
                  const isAnswer = opt.id === round.answer;
                  const isChosen = feedback?.chosenLabel === opt.id;
                  let cls = 'bg-slate-900 hover:bg-indigo-600/25 border-slate-700 hover:border-indigo-500 text-white';
                  if (feedback) {
                    if (isAnswer) cls = 'bg-emerald-500/20 border-emerald-500 text-emerald-200';
                    else if (isChosen) cls = 'bg-rose-500/20 border-rose-500 text-rose-200';
                    else cls = 'bg-slate-900/50 border-slate-800 text-slate-500';
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => applyResult(opt.id === round.answer, opt.id)}
                      className={`p-3.5 rounded-xl border text-xs font-extrabold transition ${cls}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Post-Answer Side-by-Side Cross-Reference Comparison */}
          {feedback && (
            <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  {feedback.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-300">Spot On!</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-rose-400" />
                      <span className="text-rose-300">
                        Review the {round.count}x comparison for &ldquo;{round.display}&rdquo; below
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  {roundNum >= TOTAL_ROUNDS ? 'Finish' : 'Next Question'} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Layers className="w-3 h-3" /> All Matching {divisionScope} Verses ({round.refs.length})
                </div>
                {round.refs.map((r) => (
                  <div key={r.verse_id} className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5 text-xs space-y-1">
                    <div className="font-bold text-indigo-300">
                      {formatVerseRef(r)}
                      {r.occurrencesInVerse > 1 && (
                        <span className="ml-1.5 text-[10px] text-slate-400">({r.occurrencesInVerse}x in verse)</span>
                      )}
                    </div>
                    <p className="text-slate-200 leading-relaxed">
                      <HighlightWord text={r.text} targetLower={round.word} count={round.count} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
