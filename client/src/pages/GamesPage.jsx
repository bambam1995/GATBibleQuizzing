import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ChevronLeft,
  Volume2,
  VolumeX,
  Trophy,
  Star,
  CheckCircle2,
  Gamepad2,
  Layers,
  RefreshCw
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import { getNeedToReviewVerses, getStudiedVerses } from '../utils/review';
import VerseRushGame from '../components/games/VerseRushGame';
import VerseClimbGame from '../components/games/VerseClimbGame';
import BeatTheClockGame from '../components/games/BeatTheClockGame';
import VerseSnakeGame from '../components/games/VerseSnakeGame';
import JumpWordBlitzGame from '../components/games/JumpWordBlitzGame';
import CrossRefShowdownGame from '../components/games/CrossRefShowdownGame';

const GAME_CARDS = [
  {
    id: 'jumpword',
    emoji: '⚡',
    title: 'Jump Word Blitz (1x)',
    badgeText: '1x Jump Words',
    badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    desc: 'Spot your division’s 1x unique jump words in 10-round precision or 60-second blitz speed.',
    accent: 'from-amber-500/20 to-yellow-500/10 border-amber-500/40 hover:border-amber-400'
  },
  {
    id: 'crossref',
    emoji: '🔀',
    title: 'Cross-Ref Showdown (2x/3x)',
    badgeText: '2x & 3x Cross-Ref',
    badgeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    desc: 'Tell look-alike 2x & 3x verses apart, match every cross-reference, and master jump discipline.',
    accent: 'from-indigo-500/20 to-violet-500/10 border-indigo-500/40 hover:border-indigo-400'
  },
  {
    id: 'rush',
    emoji: '🌧️',
    title: 'Verse Rush',
    desc: 'Words fall. Tap the next word of the verse before it lands. Decoys fall too.',
    accent: 'from-sky-500/20 to-indigo-500/10 border-sky-500/40 hover:border-sky-400'
  },
  {
    id: 'climb',
    emoji: '⛰️',
    title: 'Verse Climb',
    desc: 'Climb your verses one stop at a time. Earn up to 3 stars each, beat a boss every 5–10 stops.',
    accent: 'from-amber-500/20 to-orange-500/10 border-amber-500/40 hover:border-amber-400'
  },
  {
    id: 'clock',
    emoji: '⏱️',
    title: 'Beat the Clock',
    desc: '60 seconds of rapid questions. Right answers add +3s, wrong ones take 5s away.',
    accent: 'from-rose-500/20 to-amber-500/10 border-rose-500/40 hover:border-rose-400'
  },
  {
    id: 'snake',
    emoji: '🐍',
    title: 'Verse Snake',
    desc: 'Steer the snake to eat the words in order. Wrong word costs a life.',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/40 hover:border-emerald-400'
  }
];

export default function GamesPage() {
  const {
    currentUser,
    linkedQuizzers,
    activeDivisions,
    defaultQuizzerId,
    setSelectedQuizzerId,
    reviewLaunchPreset,
    clearReviewLaunchPreset,
    progressVersion,
    versesVersion,
    addToast
  } = useApp();

  const activeChildObj = useMemo(
    () => (linkedQuizzers || []).find((q) => q.id === defaultQuizzerId) || null,
    [linkedQuizzers, defaultQuizzerId]
  );

  const [divisionScope, setDivisionScope] = useState(() => {
    if (currentUser?.role === 'quizzer' && currentUser?.division) return currentUser.division;
    if (currentUser?.role === 'parent' && activeChildObj?.division) return activeChildObj.division;
    return 'All';
  });

  useEffect(() => {
    if (currentUser?.role === 'quizzer' && currentUser?.division) {
      setDivisionScope(currentUser.division);
    } else if (currentUser?.role === 'parent' && activeChildObj?.division) {
      setDivisionScope(activeChildObj.division);
    }
  }, [currentUser?.role, currentUser?.division, activeChildObj?.division]);

  const [activeGame, setActiveGame] = useState(null); // null | 'rush' | 'climb' | 'clock' | 'snake' | 'jumpword' | 'crossref'
  const [climbSessionVerses, setClimbSessionVerses] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scope, setScope] = useState('all'); // 'all' | 'reached' | chapter number
  const [verses, setVerses] = useState([]);
  const [concordance, setConcordance] = useState({
    totalVerses: 0,
    counts: { oneX: 0, twoX: 0, threeX: 0 },
    oneX: [],
    twoX: [],
    threeX: [],
    byVerse: {}
  });
  const [progressRows, setProgressRows] = useState([]);
  const [summary, setSummary] = useState({
    bestByGame: {},
    recentScores: [],
    climbStops: [],
    totalClimbStars: 0,
    reviewedToday: 0,
    reachedVersesCount: 0
  });

  const loadAll = useCallback(async () => {
    try {
      const divParam = encodeURIComponent(divisionScope);
      const [vList, conc, sum] = await Promise.all([
        apiFetch(`/api/verses?division=${divParam}`),
        apiFetch(`/api/concordance?division=${divParam}`),
        apiFetch(`/api/games/summary${defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : ''}`)
      ]);
      setVerses(vList);
      setConcordance(conc);
      setSummary(sum);
      if (defaultQuizzerId) {
        const prog = await apiFetch(`/api/progress/${defaultQuizzerId}`);
        setProgressRows(prog);
      }
    } catch {}
  }, [defaultQuizzerId, divisionScope]);

  useEffect(() => {
    loadAll();
  }, [loadAll, versesVersion, progressVersion]);

  useEffect(() => {
    if (reviewLaunchPreset?.target === 'games') {
      setScope(reviewLaunchPreset.filter === 'studied' ? 'studied' : 'review');
      clearReviewLaunchPreset();
    }
  }, [reviewLaunchPreset, clearReviewLaunchPreset]);

  const needToReviewVerses = useMemo(() => getNeedToReviewVerses(progressRows), [progressRows]);
  const studiedVerses = useMemo(() => getStudiedVerses(progressRows), [progressRows]);

  const chapters = useMemo(
    () => [...new Set(verses.map((v) => v.chapter))].sort((a, b) => a - b),
    [verses]
  );

  const uniqueBooks = useMemo(() => [...new Set(verses.map((v) => v.book))], [verses]);
  const chapterPrefix = uniqueBooks.length === 1 ? `${uniqueBooks[0]} ` : 'Chapter ';

  const scopedVerses = useMemo(() => {
    if (scope === 'all') return verses;
    if (scope === 'review') {
      const reviewIds = new Set(needToReviewVerses.map((p) => p.verse_id));
      const reviewSub = verses.filter((v) => reviewIds.has(v.id));
      if (reviewSub.length >= 1) return reviewSub;
      const studiedIds = new Set(studiedVerses.map((p) => p.verse_id));
      const studiedSub = verses.filter((v) => studiedIds.has(v.id));
      return studiedSub.length >= 1 ? studiedSub : verses;
    }
    if (scope === 'studied') {
      const studiedIds = new Set(studiedVerses.map((p) => p.verse_id));
      const studiedSub = verses.filter((v) => studiedIds.has(v.id));
      return studiedSub.length >= 1 ? studiedSub : verses;
    }
    if (scope === 'reached') {
      const reachedIds = new Set(progressRows.filter((p) => p.mastery_level >= 2).map((p) => p.verse_id));
      const subset = verses.filter((v) => reachedIds.has(v.id));
      return subset.length >= 4 ? subset : verses;
    }
    const ch = Number(scope);
    const subset = verses.filter((v) => v.chapter === ch);
    return subset.length >= 1 ? subset : verses;
  }, [verses, progressRows, needToReviewVerses, studiedVerses, scope]);

  const handleFinishGame = async (payload) => {
    try {
      const qs = defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : '';
      await apiFetch(`/api/games/score${qs}`, {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          quizzer_id: defaultQuizzerId || undefined
        })
      });
      await loadAll();
      if (payload.reviewed_verse_ids?.length > 0) {
        addToast({
          type: 'success',
          title: 'Game Score & Review Saved!',
          body: `Credited ${payload.reviewed_verse_ids.length} reviewed verse(s)${activeChildObj ? ` for ${activeChildObj.name}` : ''} toward today's goal.`,
          duration: 3500
        });
      }
    } catch {}
  };

  const handleSaveClimbStop = async (payload) => {
    try {
      const qs = defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : '';
      const res = await apiFetch(`/api/games/climb/stop${qs}`, {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          quizzer_id: defaultQuizzerId || undefined
        })
      });
      if (Array.isArray(res?.climbStops)) {
        const totalClimbStars = res.climbStops.reduce((acc, s) => acc + (s.stars || 0), 0);
        setSummary((prev) => ({
          ...prev,
          climbStops: res.climbStops,
          totalClimbStars
        }));
      }
      await loadAll();
    } catch {}
  };

  // Shared In-Game Top Bar (`‹ Games` + Division Badge + `🔊` sound toggle)
  if (activeGame) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setActiveGame(null);
                setClimbSessionVerses([]);
                loadAll();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
            >
              <ChevronLeft className="w-4 h-4" /> Games
            </button>
            <span className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-bold">
              {currentUser?.role === 'parent' && activeChildObj ? `${activeChildObj.name} • ` : ''}
              {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`} •{' '}
              {(activeGame === 'climb' && climbSessionVerses.length > 0 ? climbSessionVerses : scopedVerses).length}v
            </span>
          </div>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
            title={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            {soundEnabled ? 'Sound On' : 'Muted'}
          </button>
        </div>

        {activeGame === 'jumpword' && (
          <JumpWordBlitzGame
            verses={scopedVerses}
            concordance={concordance}
            divisionScope={divisionScope}
            soundEnabled={soundEnabled}
            onFinishGame={handleFinishGame}
          />
        )}
        {activeGame === 'crossref' && (
          <CrossRefShowdownGame
            verses={scopedVerses}
            concordance={concordance}
            divisionScope={divisionScope}
            soundEnabled={soundEnabled}
            onFinishGame={handleFinishGame}
          />
        )}
        {activeGame === 'rush' && (
          <VerseRushGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
        {activeGame === 'climb' && (
          <VerseClimbGame
            verses={climbSessionVerses.length > 0 ? climbSessionVerses : scopedVerses}
            climbStops={summary.climbStops}
            soundEnabled={soundEnabled}
            onSaveStop={handleSaveClimbStop}
          />
        )}
        {activeGame === 'clock' && (
          <BeatTheClockGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
        {activeGame === 'snake' && (
          <VerseSnakeGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
      </div>
    );
  }

  // Games Hub Screen
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Gamepad2 className="w-6 h-6 text-indigo-400" /> Review Games
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tailored to <strong className="text-indigo-300">{divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`}</strong> ({scopedVerses.length} verses in active pool).
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="flex-1 sm:flex-none min-w-0 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
          >
            <option value="all">Full {divisionScope === 'All' ? 'Season' : divisionScope} ({verses.length} verses)</option>
            <option value="review">Need to Review ({needToReviewVerses.length} verses)</option>
            <option value="studied">All Studied ({studiedVerses.length} verses)</option>
            <option value="reached">Reached Verses L2+ ({summary.reachedVersesCount})</option>
            {chapters.map((c) => (
              <option key={c} value={c}>{chapterPrefix}{c}</option>
            ))}
          </select>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-white"
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
        </div>
      </div>

      {/* Parent Child Practice Selector (For kids without their own phone) */}
      {currentUser?.role === 'parent' && (
        <div className="rounded-2xl bg-[#111827] border border-emerald-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 mr-1">
              Practicing For:
            </span>
            {linkedQuizzers.length === 0 ? (
              <span className="text-xs text-amber-300">
                No child linked yet — add your child on the Dashboard so game reviews credit their progress.
              </span>
            ) : (
              linkedQuizzers.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQuizzerId(q.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                    defaultQuizzerId === q.id
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {q.name} ({q.division})
                </button>
              ))
            )}
          </div>
          {activeChildObj && (
            <span className="text-[11px] text-slate-400">
              Scores & verse reviews save to <strong className="text-white">{activeChildObj.name}</strong>
            </span>
          )}
        </div>
      )}

      {/* Division Scope Bar */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
            <Layers className="w-3.5 h-3.5 text-indigo-400" /> Division Pool:
          </span>
          {currentUser?.role === 'coach' ? (
            ['All', ...(activeDivisions || ['Beginner', 'Junior', 'Intermediate', 'Experienced'])].map((div) => (
              <button
                key={div}
                type="button"
                onClick={() => {
                  setDivisionScope(div);
                  setScope('all');
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                  divisionScope === div
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {div === 'All' ? 'All Material' : div}
              </button>
            ))
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs font-bold">
              {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division Material`}
            </span>
          )}
        </div>
        <div className="hidden sm:flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
            1x: {concordance.counts?.oneX || 0}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">
            2x: {concordance.counts?.twoX || 0}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/30">
            3x: {concordance.counts?.threeX || 0}
          </span>
        </div>
      </div>

      {/* Review & Achievement Stats Strip */}
      {(needToReviewVerses.length > 0 || scope === 'review' || scope === 'studied') && (
        <div className="rounded-2xl bg-[#111827] border border-sky-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <RefreshCw className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="text-xs text-slate-200">
              {scope === 'review' ? (
                <>
                  <strong className="text-sky-300">Need to Review Mode Active:</strong> Games below focus on your {needToReviewVerses.length} studied verse(s) due for review and automatically mark them reviewed today!
                </>
              ) : scope === 'studied' ? (
                <>
                  <strong className="text-emerald-300">All Studied Mode Active:</strong> Practicing across all {studiedVerses.length} studied verses.
                </>
              ) : (
                <>
                  You have <strong className="text-sky-300">{needToReviewVerses.length} studied verse(s)</strong> that need review!
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setScope(scope === 'review' ? 'all' : 'review')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition shrink-0 ${
              scope === 'review'
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
            }`}
          >
            {scope === 'review' ? 'Show Full Division Pool' : `Focus Games on Need to Review (${needToReviewVerses.length})`}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Reviewed Today
          </div>
          <div className="text-2xl font-black text-white mt-1">{summary.reviewedToday} verses</div>
        </div>
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
            <Star className="w-4 h-4 fill-amber-400" /> Verse Climb Stars
          </div>
          <div className="text-2xl font-black text-white mt-1">{summary.totalClimbStars} ★</div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
            <Trophy className="w-4 h-4" /> High Score (All Games)
          </div>
          <div className="text-2xl font-black text-white mt-1">
            {Math.max(0, ...Object.values(summary.bestByGame || {}).map((x) => x.best_score || 0))} pts
          </div>
        </div>
      </div>

      {/* 6 Division-Scoped Sword Drills Games */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GAME_CARDS.map((g) => {
          const best = summary.bestByGame?.[g.id];
          return (
            <button
              key={g.id}
              onClick={() => {
                if (g.id === 'climb') {
                  setClimbSessionVerses(scopedVerses);
                }
                setActiveGame(g.id);
              }}
              className={`rounded-2xl bg-gradient-to-br ${g.accent} border bg-[#111827] p-6 text-left transition group flex flex-col justify-between gap-4 shadow-xl`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-3xl">{g.emoji}</span>
                    {g.badgeText && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${g.badgeCls}`}>
                        {g.badgeText}
                      </span>
                    )}
                  </div>
                  {best && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-xs font-bold text-amber-300">
                      Best: {best.best_score} pts
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-black text-white group-hover:translate-x-0.5 transition">
                  {g.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{g.desc}</p>
              </div>
              <div className="text-xs font-extrabold text-white/90 group-hover:text-white flex items-center justify-between pt-2 border-t border-white/10">
                <span>▶ Play Now ({divisionScope})</span>
                <span className="text-[11px] text-slate-400">{best ? `${best.plays} plays` : 'New'}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
