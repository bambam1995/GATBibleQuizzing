import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Sparkles,
  Keyboard,
  LayoutGrid,
  Eye,
  Lightbulb
} from 'lucide-react';
import { gameSound } from '../../utils/sound';
import { formatVerseRef } from '../../utils/api';
import {
  getDivisionConfig,
  findConsecutiveVersePairs,
  buildQuotationSprintItems
} from '../../utils/upciQuestionEngine';

function firstAlpha(word = '') {
  const m = String(word).match(/[a-zA-Z0-9]/);
  return m ? m[0].toLowerCase() : '';
}

function shuffle(arr) {
  return [...arr].sort(() => Math.random() - 0.5);
}

function UnderlinedVerseText({ text, uniqueWordCount = 0 }) {
  if (!uniqueWordCount || uniqueWordCount <= 0) return <span>{text}</span>;
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const head = words.slice(0, uniqueWordCount).join(' ');
  const tail = words.slice(uniqueWordCount).join(' ');
  return (
    <span>
      <span className="underline decoration-amber-400 decoration-2 underline-offset-4 text-amber-200 font-bold">
        {head}
      </span>
      {tail ? ` ${tail}` : ''}
    </span>
  );
}

export default function QuotationCompletionGame({
  verses = [],
  uniqueBeginnings = null,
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
  const pairCount = useMemo(() => findConsecutiveVersePairs(verses).length, [verses]);

  const [formatMode, setFormatMode] = useState('mixed'); // 'mixed' | 'completion' | 'reference' | 'crossref-quote'
  const [inputMode, setInputMode] = useState(divConfig.defaultQuoteInput); // 'phrases' | 'typing'
  const [roundLen, setRoundLen] = useState(10);

  const [phase, setPhase] = useState('intro'); // 'intro' | 'playing' | 'gameover'
  const [deck, setDeck] = useState([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedItems, setMissedItems] = useState([]);
  const [revealed, setRevealed] = useState(false);
  const [roundResult, setRoundResult] = useState(null); // 'correct' | 'missed'

  // Tap Phrases state
  const [shuffledChunks, setShuffledChunks] = useState([]);
  const [placedChunks, setPlacedChunks] = useState([]);
  const [wrongChunkShake, setWrongChunkShake] = useState(null);

  // First-Letter Typing state
  const [wordCursor, setWordCursor] = useState(0);
  const [typos, setTypos] = useState(0);
  const [typingInput, setTypingInput] = useState('');
  const [typingFlash, setTypingFlash] = useState('');

  const reviewedRef = useRef(new Set());
  const typingRef = useRef(null);
  const current = deck[idx] || null;

  const setupRound = (item) => {
    setRevealed(false);
    setRoundResult(null);
    setPlacedChunks([]);
    setWrongChunkShake(null);
    setShuffledChunks(
      shuffle((item.chunks || []).map((text, i) => ({ id: `${item.id}-c${i}`, text, order: i })))
    );
    setWordCursor(0);
    setTypos(0);
    setTypingInput('');
    setTypingFlash('');
    if (inputMode === 'typing') {
      setTimeout(() => typingRef.current?.focus(), 60);
    }
  };

  const startGame = (customDeck = null) => {
    const built =
      Array.isArray(customDeck) && customDeck.length > 0
        ? customDeck
        : buildQuotationSprintItems({
            verses,
            uniqueBeginnings,
            mode: formatMode,
            divisionScope,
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
    setPhase('playing');
    setupRound(built[0]);
  };

  const finishItem = (item, passed) => {
    if (revealed) return;
    setRevealed(true);
    setRoundResult(passed ? 'correct' : 'missed');

    for (const vid of item.verseIds || []) reviewedRef.current.add(vid);

    if (passed) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setCorrectCount((c) => c + 1);
      setScore((s) => s + item.points + nextStreak * 5);
      if (nextStreak >= 3 && nextStreak % 3 === 0) gameSound.streak(soundEnabled);
      else gameSound.correct(soundEnabled);
    } else {
      setStreak(0);
      setMissedItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [...prev, item]));
      gameSound.wrong(soundEnabled);
    }
  };

  const handlePickChunk = (chip) => {
    if (revealed || !current) return;
    const expectedOrder = placedChunks.length;
    if (chip.order === expectedOrder) {
      gameSound.correct(soundEnabled);
      const nextPlaced = [...placedChunks, chip];
      setPlacedChunks(nextPlaced);
      setShuffledChunks((prev) => prev.filter((c) => c.id !== chip.id));
      if (nextPlaced.length === current.chunks.length) {
        finishItem(current, true);
      }
    } else {
      gameSound.wrong(soundEnabled);
      setTypos((t) => t + 1);
      setWrongChunkShake(chip.id);
      setTimeout(() => setWrongChunkShake(null), 450);
    }
  };

  const handleUndoLastChunk = () => {
    if (revealed || placedChunks.length === 0) return;
    const last = placedChunks[placedChunks.length - 1];
    setPlacedChunks((prev) => prev.slice(0, -1));
    setShuffledChunks((prev) => [...prev, last]);
  };

  const handleTypingChange = (e) => {
    if (revealed || !current) return;
    const val = e.target.value;
    setTypingInput('');
    const ch = val.slice(-1).toLowerCase();
    if (!/[a-z0-9]/.test(ch)) return;

    const targetWord = current.targetWords[wordCursor];
    const expected = firstAlpha(targetWord);
    if (!expected || ch === expected) {
      const nextCursor = wordCursor + 1;
      setWordCursor(nextCursor);
      setTypingFlash('good');
      if (nextCursor >= current.targetWords.length) {
        finishItem(current, typos <= 3);
      }
    } else {
      gameSound.wrong(soundEnabled);
      setTypos((t) => t + 1);
      setTypingFlash('bad');
    }
  };

  const handleHintWord = () => {
    if (revealed || !current || inputMode !== 'typing') return;
    const nextCursor = wordCursor + 1;
    setWordCursor(nextCursor);
    setTypos((t) => t + 1);
    if (nextCursor >= current.targetWords.length) {
      finishItem(current, false);
    }
  };

  const handleNext = () => {
    if (idx + 1 >= deck.length) {
      gameSound.victory(soundEnabled);
      setPhase('gameover');
      const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
      onFinishGame?.({
        game_type: 'quotecomp',
        score,
        verses_completed: reviewedRef.current.size,
        max_streak: maxStreak,
        accuracy_pct: acc,
        reviewed_verse_ids: [...reviewedRef.current]
      });
      return;
    }
    const nextIdx = idx + 1;
    setIdx(nextIdx);
    setupRound(deck[nextIdx]);
  };

  if (verses.length === 0) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
        <div className="text-3xl">✍️</div>
        <h3 className="text-lg font-extrabold text-white">No Verses in Active Filter</h3>
        <p className="text-xs text-slate-400">Select a chapter or level with at least 1 verse to play Quotation Completion Sprint.</p>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="text-4xl">✍️</div>
          <h3 className="text-2xl font-black text-white">Quotation Completion Sprint</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Drill exact KJV <strong className="text-emerald-300">Quotation</strong>, <strong className="text-sky-300">Quotation Completion</strong>, and <strong className="text-amber-300">2-Verse Cross-Ref Quotation</strong> questions.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Question Format</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'mixed', label: 'Mixed Official' },
                { id: 'completion', label: 'Completion' },
                { id: 'reference', label: 'Quote by Ref' },
                { id: 'crossref-quote', label: `2-Verse Quote (${pairCount})` }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={m.id === 'crossref-quote' && pairCount === 0}
                  onClick={() => setFormatMode(m.id)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                    formatMode === m.id
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : m.id === 'crossref-quote' && pairCount === 0
                      ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Input Mode (default for {divConfig.label})
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode('phrases')}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition ${
                    inputMode === 'phrases'
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> Tap Phrases
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('typing')}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition ${
                    inputMode === 'typing'
                      ? 'bg-amber-500 border-amber-300 text-slate-950'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" /> 1st-Letter Speed
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Round Length</div>
              <div className="flex gap-2">
                {[5, 10, 15].map((n) => (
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
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => startGame()}
          className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25"
        >
          <Play className="w-5 h-5 fill-current" /> Start Quotation Sprint
        </button>
      </div>
    );
  }

  if (phase === 'gameover') {
    const acc = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#111827] border border-slate-800 p-7 text-center space-y-5">
        <div className="text-4xl">✍️</div>
        <h3 className="text-2xl font-black text-white">Quotation Sprint Complete!</h3>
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
            className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm inline-flex items-center gap-2"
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
            {idx + 1}/{deck.length}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200">
            {current.officialType}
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
        <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {current.format === 'completion' ? 'Finish the verse word-for-word:' : fmtCardRef(current)}
          </div>
          <p className="text-base sm:text-lg text-white font-bold leading-relaxed">{current.promptText}</p>
        </div>

        {!revealed && inputMode === 'phrases' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 min-h-[72px] flex flex-wrap gap-1.5 items-center">
              {current.stemWords.length > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/30 text-indigo-200 text-xs font-semibold">
                  {current.stemWords.join(' ')}
                </span>
              )}
              {placedChunks.map((c) => (
                <span
                  key={c.id}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-100 text-xs font-bold"
                >
                  {c.text}
                </span>
              ))}
              {placedChunks.length === 0 && (
                <span className="text-xs text-slate-500 italic">Tap the next phrase below in order…</span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {shuffledChunks.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handlePickChunk(chip)}
                  className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition text-left ${
                    wrongChunkShake === chip.id
                      ? 'bg-rose-500/30 border-rose-400 text-rose-100 animate-pulse'
                      : 'bg-slate-900 hover:bg-indigo-600/25 border-slate-700 hover:border-indigo-400 text-white'
                  }`}
                >
                  {chip.text}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleUndoLastChunk}
                  disabled={placedChunks.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-300"
                >
                  Undo
                </button>
                <span className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-slate-400">
                  Mistakes: {typos}
                </span>
              </div>
              <button
                type="button"
                onClick={() => finishItem(current, false)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-bold text-amber-300 inline-flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" /> Show Answer
              </button>
            </div>
          </div>
        )}

        {!revealed && inputMode === 'typing' && (
          <div className="space-y-4">
            <div
              onClick={() => typingRef.current?.focus()}
              className={`rounded-xl bg-slate-900/80 border p-4 cursor-text leading-relaxed text-sm sm:text-base transition ${
                typingFlash === 'bad'
                  ? 'border-rose-500/60'
                  : typingFlash === 'good'
                  ? 'border-emerald-500/50'
                  : 'border-slate-800'
              }`}
            >
              {current.stemWords.length > 0 && (
                <span className="text-indigo-200 font-semibold">{current.stemWords.join(' ')} </span>
              )}
              {current.targetWords.map((w, i) => {
                if (i < wordCursor) {
                  return (
                    <span key={i} className="text-emerald-300 font-bold">
                      {w}{' '}
                    </span>
                  );
                }
                if (i === wordCursor) {
                  return (
                    <span
                      key={i}
                      className="inline-block px-1.5 py-0.5 mr-1 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 font-mono text-xs"
                    >
                      ___
                    </span>
                  );
                }
                return (
                  <span key={i} className="text-slate-600 font-mono text-xs mr-1">
                    {'•'.repeat(Math.min(5, Math.max(2, w.replace(/[^a-zA-Z]/g, '').length)))}
                  </span>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={typingRef}
                type="text"
                value={typingInput}
                onChange={handleTypingChange}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                placeholder="Type first letter of the next word…"
                className="flex-1 min-w-[180px] bg-[#0b0f19] border border-indigo-500/50 focus:border-indigo-400 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={handleHintWord}
                className="px-3 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-200 text-xs font-bold inline-flex items-center gap-1"
              >
                <Lightbulb className="w-3.5 h-3.5" /> Hint Word
              </button>
              <button
                type="button"
                onClick={() => finishItem(current, false)}
                className="px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold"
              >
                Reveal
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
              <span>Progress: {wordCursor}/{current.targetWords.length} words</span>
              <span>Mistakes: {typos}</span>
            </div>
          </div>
        )}

        {revealed && (
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                roundResult === 'correct'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-100'
              }`}
            >
              <div className="font-black text-sm flex items-center gap-2">
                {roundResult === 'correct' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400" />
                )}
                {roundResult === 'correct' ? `Spot On! +${current.points + streak * 5} pts` : 'Keep Practicing!'}
              </div>
              <div className="text-xs text-slate-200 leading-relaxed">
                <strong className="text-indigo-200">{fmtCardRef(current)}: </strong>
                <UnderlinedVerseText text={current.fullText} uniqueWordCount={current.uniqueWordCount} />
              </div>
              {current.uniqueBeginning && (
                <div className="text-[11px] text-amber-200/90">
                  Underlined unique beginning: <strong>&ldquo;{current.uniqueBeginning}&rdquo;</strong>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm inline-flex items-center justify-center gap-2"
            >
              {idx + 1 >= deck.length ? 'See Final Score' : 'Next Quotation'} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
