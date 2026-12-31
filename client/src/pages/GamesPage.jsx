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
  RefreshCw,
  Filter,
  BookOpen,
  ChevronDown,
  ChevronUp,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, MASTERY_META } from '../utils/api';
import { getNeedToReviewVerses, getStudiedVerses } from '../utils/review';
import { getDivisionConfig } from '../utils/upciQuestionEngine';
import {
  filterVersesForTournament,
  getMatchingTournamentsForDivision,
  pickDefaultTournament
} from '../utils/tournamentMaterial';
import QuizmasterBuzzerGame from '../components/games/QuizmasterBuzzerGame';
import QuotationCompletionGame from '../components/games/QuotationCompletionGame';
import AccordingToMatchGame from '../components/games/AccordingToMatchGame';
import UpciRefereeGame from '../components/games/UpciRefereeGame';
import UniqueBeginningsGame from '../components/games/UniqueBeginningsGame';
import VerseRushGame from '../components/games/VerseRushGame';
import VerseClimbGame from '../components/games/VerseClimbGame';
import BeatTheClockGame from '../components/games/BeatTheClockGame';
import VerseSnakeGame from '../components/games/VerseSnakeGame';
import JumpWordBlitzGame from '../components/games/JumpWordBlitzGame';
import CrossRefShowdownGame from '../components/games/CrossRefShowdownGame';

const TOURNAMENT_GAME_CARDS = [
  {
    id: 'buzzer',
    emoji: '🎙️',
    title: 'Quizmaster Buzzer Drill',
    badgeText: 'All Divisions • Live Timing',
    badgeCls: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
    desc: 'Listen to official UPCI intros, avoid -5 jump fouls, interrupt on live questions, and practice with auto-generated or uploaded question sets.',
    accent: 'from-rose-500/20 to-indigo-500/15 border-rose-500/40 hover:border-rose-400'
  },
  {
    id: 'quotecomp',
    emoji: '✍️',
    title: 'Quotation Completion Sprint',
    badgeText: 'Quotations & 2-Verse',
    badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
    desc: 'Finish verses word-for-word, quote by reference, and drill 2-verse consecutive Cross-Ref Quotations via Tap Phrases or 1st-Letter Speed.',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/40 hover:border-emerald-400'
  },
  {
    id: 'accordingto',
    emoji: '📋',
    title: '"According To" & Multi-Part Match',
    badgeText: 'Direct • Multi-Part • Charts',
    badgeCls: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
    desc: 'Master Direct "According to…" questions, ordered 2–4 part answers, and Chart Work (Numbers, People, Places, full "?" questions, Selah).',
    accent: 'from-sky-500/20 to-indigo-500/15 border-sky-500/40 hover:border-sky-400'
  },
  {
    id: 'uniquebeg',
    emoji: '🔤',
    title: 'Unique Beginnings Match',
    badgeText: 'Unique Beginnings',
    badgeCls: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
    desc: 'See the scripture location and pick the 1 right unique beginning out of 4. Filter by any chapter(s) or mastery level(s)!',
    accent: 'from-amber-500/25 to-emerald-500/10 border-amber-500/40 hover:border-amber-400'
  },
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
    badgeText: 'Jr / Int / Exp',
    badgeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    desc: 'Tell look-alike 2x & 3x verses apart, match every cross-reference, and master jump discipline.',
    accent: 'from-indigo-500/20 to-violet-500/10 border-indigo-500/40 hover:border-indigo-400',
    beginnerNote: 'Standalone Cross-Ref is not asked in Beginner — still great bonus memory practice!'
  },
  {
    id: 'referee',
    emoji: '⚖️',
    title: 'UPCI Rules & PoI Referee',
    badgeText: '2027 UPCI Rules',
    badgeCls: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
    desc: 'Make the call on intro fouls, point tiers, quiz-outs, rereads, 2027 contest limits, and official Points of Interpretation.',
    accent: 'from-amber-500/20 to-indigo-500/10 border-amber-500/35 hover:border-amber-400',
    ignoreVerseCount: true
  }
];

const ARCADE_GAME_CARDS = [
  {
    id: 'rush',
    emoji: '🌧️',
    title: 'Verse Rush',
    desc: 'Words rain continuously. Tap the next word — missed words loop back, only wrong taps cost a heart.',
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

  const [activeGame, setActiveGame] = useState(null);
  const [climbSessionVerses, setClimbSessionVerses] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scope, setScope] = useState('all'); // 'all' | 'tournament' | 'review' | 'studied' | 'reached' | chapter number
  const [selectedChapters, setSelectedChapters] = useState([]); // multi-chapter filter
  const [selectedLevels, setSelectedLevels] = useState([]); // multi-level filter
  const [showPoolFilters, setShowPoolFilters] = useState(false);
  const [showDivisionGuide, setShowDivisionGuide] = useState(false);
  const [activeAssignedTask, setActiveAssignedTask] = useState(null); // null | { id, title }
  const [tournaments, setTournaments] = useState([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [verses, setVerses] = useState([]);
  const [uniqueBeginnings, setUniqueBeginnings] = useState({ totalVerses: 0, items: [] });
  const [quickRef, setQuickRef] = useState(null);
  const [questionSets, setQuestionSets] = useState([]);
  const [poiEntries, setPoiEntries] = useState([]);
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

  const divConfig = useMemo(() => getDivisionConfig(divisionScope), [divisionScope]);

  const loadAll = useCallback(async () => {
    try {
      const divParam = encodeURIComponent(divisionScope);
      const [vList, conc, ub, sum, qr, qSets, poiRes, tourneys] = await Promise.all([
        apiFetch(`/api/verses?division=${divParam}`),
        apiFetch(`/api/concordance?division=${divParam}`),
        apiFetch(`/api/unique-beginnings?division=${divParam}`),
        apiFetch(`/api/games/summary${defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : ''}`),
        apiFetch(`/api/quick-reference?division=${divParam}`).catch(() => null),
        apiFetch(`/api/question-sets?division=${divParam}`).catch(() => []),
        apiFetch('/api/poi').catch(() => ({ entries: [] })),
        apiFetch('/api/tournaments').catch(() => [])
      ]);
      setVerses(vList);
      setConcordance(conc);
      setUniqueBeginnings(ub || { totalVerses: vList.length, items: [] });
      setSummary(sum);
      setQuickRef(qr || null);
      setQuestionSets(Array.isArray(qSets) ? qSets : []);
      setPoiEntries(Array.isArray(poiRes?.entries) ? poiRes.entries : []);
      setTournaments(Array.isArray(tourneys) ? tourneys : []);
      if (defaultQuizzerId) {
        const prog = await apiFetch(`/api/progress/${defaultQuizzerId}`);
        setProgressRows(prog);
      }
    } catch {}
  }, [defaultQuizzerId, divisionScope]);

  useEffect(() => {
    loadAll();
  }, [loadAll, versesVersion, progressVersion]);

  const progressLevelMap = useMemo(() => {
    const m = new Map();
    for (const r of Array.isArray(progressRows) ? progressRows : []) {
      m.set(Number(r.verse_id), Number(r.mastery_level || 1));
    }
    return m;
  }, [progressRows]);

  const needToReviewVerses = useMemo(() => getNeedToReviewVerses(progressRows), [progressRows]);
  const needToReviewVerseIds = useMemo(
    () => needToReviewVerses.map((p) => Number(p.verse_id)),
    [needToReviewVerses]
  );
  const studiedVerses = useMemo(() => getStudiedVerses(progressRows), [progressRows]);

  const matchingTournaments = useMemo(
    () => getMatchingTournamentsForDivision(tournaments, divisionScope),
    [tournaments, divisionScope]
  );

  const selectedTournament = useMemo(() => {
    return (
      matchingTournaments.find((t) => String(t.id) === String(selectedTournamentId)) ||
      pickDefaultTournament(matchingTournaments, divisionScope) ||
      null
    );
  }, [matchingTournaments, selectedTournamentId, divisionScope]);

  useEffect(() => {
    if (matchingTournaments.length === 0) return;
    const stillValid = matchingTournaments.some((t) => String(t.id) === String(selectedTournamentId));
    if (!selectedTournamentId || !stillValid) {
      const defT = pickDefaultTournament(matchingTournaments, divisionScope);
      if (defT) setSelectedTournamentId(String(defT.id));
    }
  }, [matchingTournaments, selectedTournamentId, divisionScope]);

  const tournamentPoolInfo = useMemo(
    () => filterVersesForTournament(verses, selectedTournament, divisionScope),
    [verses, selectedTournament, divisionScope]
  );

  const tournamentVerseIds = useMemo(
    () => tournamentPoolInfo.verses.map((v) => Number(v.id)),
    [tournamentPoolInfo.verses]
  );

  const poolCountBase = scope === 'tournament' ? tournamentPoolInfo.verses : verses;

  const chapters = useMemo(
    () => [...new Set(poolCountBase.map((v) => v.chapter))].sort((a, b) => a - b),
    [poolCountBase]
  );

  const chapterVerseCounts = useMemo(() => {
    const map = new Map();
    for (const v of poolCountBase) {
      map.set(v.chapter, (map.get(v.chapter) || 0) + 1);
    }
    return map;
  }, [poolCountBase]);

  const levelVerseCounts = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const v of poolCountBase) {
      if (selectedChapters.length > 0 && !selectedChapters.includes(v.chapter)) continue;
      const lvl = progressLevelMap.get(Number(v.id)) ?? 1;
      c[lvl] = (c[lvl] || 0) + 1;
    }
    return c;
  }, [poolCountBase, progressLevelMap, selectedChapters]);

  const uniqueBooks = useMemo(() => [...new Set(verses.map((v) => v.book))], [verses]);
  const chapterPrefix = uniqueBooks.length === 1 ? `${uniqueBooks[0]} ` : 'Chapter ';

  const scopedVerses = useMemo(() => {
    let base = verses;
    if (scope === 'tournament') {
      base = tournamentPoolInfo.verses.length >= 1 ? tournamentPoolInfo.verses : verses;
    } else if (scope === 'review') {
      const reviewIds = new Set(needToReviewVerses.map((p) => p.verse_id));
      const reviewSub = verses.filter((v) => reviewIds.has(v.id));
      if (reviewSub.length >= 1) base = reviewSub;
      else {
        const studiedIds = new Set(studiedVerses.map((p) => p.verse_id));
        const studiedSub = verses.filter((v) => studiedIds.has(v.id));
        base = studiedSub.length >= 1 ? studiedSub : verses;
      }
    } else if (scope === 'studied') {
      const studiedIds = new Set(studiedVerses.map((p) => p.verse_id));
      const studiedSub = verses.filter((v) => studiedIds.has(v.id));
      base = studiedSub.length >= 1 ? studiedSub : verses;
    } else if (scope === 'reached') {
      const reachedIds = new Set(progressRows.filter((p) => p.mastery_level >= 2).map((p) => p.verse_id));
      const subset = verses.filter((v) => reachedIds.has(v.id));
      base = subset.length >= 4 ? subset : verses;
    } else if (scope !== 'all') {
      const ch = Number(scope);
      const subset = verses.filter((v) => v.chapter === ch);
      base = subset.length >= 1 ? subset : verses;
    }

    if (selectedChapters.length > 0) {
      base = base.filter((v) => selectedChapters.includes(v.chapter));
    }
    if (selectedLevels.length > 0) {
      base = base.filter((v) => selectedLevels.includes(progressLevelMap.get(Number(v.id)) ?? 1));
    }
    return base;
  }, [verses, tournamentPoolInfo.verses, progressRows, progressLevelMap, needToReviewVerses, studiedVerses, scope, selectedChapters, selectedLevels]);

  useEffect(() => {
    if (reviewLaunchPreset?.target !== 'games') return;
    if (reviewLaunchPreset.tournamentId) {
      setSelectedTournamentId(String(reviewLaunchPreset.tournamentId));
    }
    if (reviewLaunchPreset.filter) {
      setScope(reviewLaunchPreset.filter);
    }
    const presetChapters = Array.isArray(reviewLaunchPreset.chapters)
      ? reviewLaunchPreset.chapters.map(Number).filter((n) => n > 0)
      : [];
    const presetLevels = Array.isArray(reviewLaunchPreset.levels)
      ? reviewLaunchPreset.levels.map(Number).filter((n) => n >= 1 && n <= 4)
      : [];
    setSelectedChapters(presetChapters);
    setSelectedLevels(presetLevels);
    if (presetChapters.length > 0 || presetLevels.length > 0) {
      setShowPoolFilters(true);
    }
    if (reviewLaunchPreset.assignedTaskId) {
      setActiveAssignedTask({
        id: reviewLaunchPreset.assignedTaskId,
        title: reviewLaunchPreset.assignedTaskTitle || 'Assigned Review Game'
      });
    } else {
      setActiveAssignedTask(null);
    }
    if (reviewLaunchPreset.gameType) {
      if (reviewLaunchPreset.gameType === 'climb') {
        let baseForClimb = verses;
        if (reviewLaunchPreset.filter === 'tournament') {
          const targetT =
            tournaments.find((t) => String(t.id) === String(reviewLaunchPreset.tournamentId)) ||
            pickDefaultTournament(tournaments, divisionScope);
          const tRes = filterVersesForTournament(verses, targetT, divisionScope);
          baseForClimb = tRes.verses.length > 0 ? tRes.verses : verses;
        } else if (reviewLaunchPreset.filter === 'review') {
          const reviewIds = new Set(needToReviewVerses.map((p) => p.verse_id));
          const reviewSub = verses.filter((v) => reviewIds.has(v.id));
          if (reviewSub.length > 0) baseForClimb = reviewSub;
        }
        const subset = baseForClimb.filter((v) => {
          if (presetChapters.length > 0 && !presetChapters.includes(v.chapter)) return false;
          if (presetLevels.length > 0 && !presetLevels.includes(progressLevelMap.get(Number(v.id)) ?? 1)) return false;
          return true;
        });
        setClimbSessionVerses(subset.length > 0 ? subset : baseForClimb);
      }
      setActiveGame(reviewLaunchPreset.gameType);
    }
    clearReviewLaunchPreset();
  }, [reviewLaunchPreset, clearReviewLaunchPreset, verses, progressLevelMap, tournaments, divisionScope, needToReviewVerses]);

  const toggleSelectedChapter = (ch) => {
    if (scope !== 'tournament') setScope('all');
    setSelectedChapters((prev) =>
      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch].sort((a, b) => a - b)
    );
  };

  const toggleSelectedLevel = (lvl) => {
    if (scope !== 'tournament') setScope('all');
    setSelectedLevels((prev) =>
      prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort((a, b) => a - b)
    );
  };

  const activeFilterCount = selectedChapters.length + selectedLevels.length;
  const activeFilterLabel = useMemo(() => {
    const parts = [];
    if (selectedChapters.length === 1) parts.push(`Ch. ${selectedChapters[0]}`);
    else if (selectedChapters.length > 1) parts.push(`${selectedChapters.length} ch.`);
    if (selectedLevels.length > 0) parts.push(selectedLevels.map((l) => `L${l}`).join(' + '));
    return parts.join(' • ');
  }, [selectedChapters, selectedLevels]);

  const handleFinishGame = async (payload) => {
    try {
      const qs = defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : '';
      const res = await apiFetch(`/api/games/score${qs}`, {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          quizzer_id: defaultQuizzerId || undefined,
          assigned_task_id: activeAssignedTask?.id || undefined
        })
      });
      await loadAll();
      if (res?.taskCompleted) {
        addToast({
          type: 'success',
          title: 'Assigned Game Completed! ✓',
          body: `${activeAssignedTask?.title || 'Today\'s game'} has been checked off automatically.`,
          duration: 4000
        });
        setActiveAssignedTask(null);
      } else if (payload.reviewed_verse_ids?.length > 0) {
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
          quizzer_id: defaultQuizzerId || undefined,
          assigned_task_id: activeAssignedTask?.id || undefined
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
      if (res?.taskCompleted) {
        addToast({
          type: 'success',
          title: 'Assigned Game Completed! ✓',
          body: `${activeAssignedTask?.title || 'Today\'s Verse Climb'} has been checked off automatically.`,
          duration: 4000
        });
        setActiveAssignedTask(null);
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
                setActiveAssignedTask(null);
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

        {activeAssignedTask && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-200">
            <span className="font-bold">
              Assigned Task: {activeAssignedTask.title} — finish the round to check it off automatically!
            </span>
          </div>
        )}

        {activeGame === 'referee' && (
          <UpciRefereeGame
            divisionScope={divisionScope}
            poiEntries={poiEntries}
            soundEnabled={soundEnabled}
            onFinishGame={handleFinishGame}
          />
        )}
        {activeGame === 'uniquebeg' && (
          <UniqueBeginningsGame
            allVerses={verses}
            uniqueBeginnings={uniqueBeginnings}
            progressRows={progressRows}
            needToReviewVerseIds={needToReviewVerseIds}
            initialReviewOnly={scope === 'review'}
            initialTournamentOnly={scope === 'tournament'}
            tournamentVerseIds={tournamentVerseIds}
            tournamentName={selectedTournament?.name || ''}
            tournamentLabel={tournamentPoolInfo.label}
            divisionScope={divisionScope}
            initialChapters={selectedChapters}
            initialLevels={selectedLevels}
            soundEnabled={soundEnabled}
            onFinishGame={handleFinishGame}
          />
        )}
        {activeGame !== 'uniquebeg' && activeGame !== 'referee' && scopedVerses.length === 0 ? (
          <div className="max-w-xl mx-auto rounded-2xl bg-[#111827] border border-rose-500/35 p-6 text-center space-y-3">
            <div className="text-sm font-bold text-white">No verses match your current chapter &amp; level filters</div>
            <p className="text-xs text-slate-400">Clear the filters to practice across the full division material.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedChapters([]);
                setSelectedLevels([]);
                setScope('all');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <>
            {activeGame === 'buzzer' && (
              <QuizmasterBuzzerGame
                verses={scopedVerses}
                concordance={concordance}
                uniqueBeginnings={uniqueBeginnings}
                divisionScope={divisionScope}
                questionSets={questionSets}
                soundEnabled={soundEnabled}
                onFinishGame={handleFinishGame}
              />
            )}
            {activeGame === 'quotecomp' && (
              <QuotationCompletionGame
                verses={scopedVerses}
                uniqueBeginnings={uniqueBeginnings}
                divisionScope={divisionScope}
                soundEnabled={soundEnabled}
                onFinishGame={handleFinishGame}
              />
            )}
            {activeGame === 'accordingto' && (
              <AccordingToMatchGame
                verses={scopedVerses}
                quickRef={quickRef}
                divisionScope={divisionScope}
                soundEnabled={soundEnabled}
                onFinishGame={handleFinishGame}
              />
            )}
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
          </>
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
            value={
              scope === 'all' && selectedChapters.length === 1 && selectedLevels.length === 0
                ? String(selectedChapters[0])
                : scope
            }
            onChange={(e) => {
              const val = e.target.value;
              if (['all', 'tournament', 'review', 'studied', 'reached'].includes(val)) {
                setScope(val);
                setSelectedChapters([]);
                setSelectedLevels([]);
              } else {
                setScope('all');
                setSelectedChapters([Number(val)]);
                setShowPoolFilters(true);
              }
            }}
            className="flex-1 sm:flex-none min-w-0 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
          >
            <option value="all">Full {divisionScope === 'All' ? 'Season' : divisionScope} ({verses.length} verses)</option>
            <option value="tournament">🏆 Tournament Material ({tournamentPoolInfo.verses.length} verses)</option>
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

      {/* Tournament Material Pool Bar */}
      <div
        className={`rounded-2xl border p-3.5 sm:px-4 transition ${
          scope === 'tournament'
            ? 'bg-amber-500/10 border-amber-500/45'
            : 'bg-[#111827] border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (scope === 'tournament') {
                  setScope('all');
                } else {
                  setScope('tournament');
                  setSelectedChapters([]);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
                scope === 'tournament'
                  ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
                  : 'bg-[#0b0f19] text-amber-200 border-amber-500/35 hover:border-amber-400 hover:bg-amber-500/10'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              {scope === 'tournament' ? 'Tournament Material ON' : 'Tournament Material'}
            </button>

            {matchingTournaments.length > 0 ? (
              <select
                value={selectedTournament ? String(selectedTournament.id) : ''}
                onChange={(e) => {
                  setSelectedTournamentId(e.target.value);
                  setScope('tournament');
                  setSelectedChapters([]);
                }}
                className="min-w-0 max-w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-white"
              >
                {matchingTournaments.map((t) => {
                  const res = filterVersesForTournament(verses, t, divisionScope);
                  return (
                    <option key={t.id} value={String(t.id)}>
                      {t.name} ({res.label} • {res.verses.length}v)
                    </option>
                  );
                })}
              </select>
            ) : (
              <span className="text-xs text-slate-400">
                No scheduled tournaments match {divisionScope === 'All' ? 'this view' : `${divisionScope} division`} yet.
              </span>
            )}
          </div>

          {selectedTournament && (
            <span className="px-2.5 py-1 rounded-lg bg-[#0b0f19] border border-amber-500/30 text-[11px] font-bold text-amber-200 shrink-0">
              {tournamentPoolInfo.label} • {scope === 'tournament' ? scopedVerses.length : tournamentPoolInfo.verses.length} verses{scope === 'tournament' ? ' in pool' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Collapsible How [Division] Questions Work (2027 UPCI Guide) */}
      <div className="rounded-2xl bg-[#111827] border border-indigo-500/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDivisionGuide((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-indigo-500/5 transition"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-200">
            <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
            How {divConfig.label} Questions Work (2027 UPCI Guide)
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-400 shrink-0">
            {showDivisionGuide ? 'Hide' : 'Learn'}
            {showDivisionGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showDivisionGuide && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-800 space-y-3 bg-[#0b0f19]/70 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Branch &amp; Age Cutoff</div>
                <div className="text-white font-bold mt-0.5">{divConfig.trackName}</div>
                <div className="text-slate-400 text-[11px]">{divConfig.ageLabel}</div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Match &amp; Point Tiers</div>
                <div className="text-white font-bold mt-0.5">{divConfig.matchQuestions} Regular Questions</div>
                <div className="text-amber-300 text-[11px]">{divConfig.tiers}</div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quiz-Out / Outs</div>
                <div className="text-emerald-300 font-bold mt-0.5">Quiz-Out at {divConfig.quizOutAt} (+10 bonus)</div>
                <div className="text-slate-400 text-[11px]">Error-Out: {divConfig.errorOutAt} • Foul-Out: 3</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Allowed Question Types</div>
              <div className="flex flex-wrap gap-1.5">
                {divConfig.allowedQuestionTypes.map((qt) => (
                  <span key={qt} className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 text-[11px] font-bold">
                    {qt}
                  </span>
                ))}
              </div>
              {divConfig.excludedNote && (
                <p className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 mt-1.5">
                  <strong>Note:</strong> {divConfig.excludedNote}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Official Quizmaster Phrasing (Buzz only AFTER &ldquo;Question.&rdquo;!)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {divConfig.phrasingExamples.map((ex) => (
                  <div key={ex.type} className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1">
                    <div className="text-[11px] font-extrabold text-amber-300">{ex.type}</div>
                    <p className="text-[11px] text-slate-300 italic leading-relaxed">{ex.example}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Multi-Chapter & Multi-Level Filter Panel (applies to all games) */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
        <div className="px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowPoolFilters((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <Filter className="w-3.5 h-3.5 text-emerald-400" />
            Filter by Chapters &amp; Levels
            {activeFilterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold">
                {activeFilterLabel} • {scopedVerses.length}v
              </span>
            )}
          </button>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedChapters([]);
                  setSelectedLevels([]);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-white"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPoolFilters((v) => !v)}
              className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300"
            >
              {showPoolFilters ? 'Hide' : 'Choose'}
            </button>
          </div>
        </div>

        {showPoolFilters && (
          <div className="px-3.5 pb-3.5 pt-2 sm:px-4 sm:pb-4 border-t border-slate-800 space-y-3 bg-[#0b0f19]/60">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3 h-3 text-sky-400" /> Levels (pick one or multiple)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (scope !== 'tournament') setScope('all');
                    setSelectedLevels([]);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                    selectedLevels.length === 0
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  All Levels
                </button>
                {[1, 2, 3, 4].map((lvl) => {
                  const meta = MASTERY_META[lvl];
                  const active = selectedLevels.includes(lvl);
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => toggleSelectedLevel(lvl)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                        active
                          ? `${meta.bg} ${meta.border} ${meta.color} ring-1 ring-current`
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      L{lvl} ({levelVerseCounts[lvl] || 0})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <BookOpen className="w-3 h-3 text-emerald-400" /> Whole Chapters (pick one or multiple)
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => {
                    if (scope !== 'tournament') setScope('all');
                    setSelectedChapters([]);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                    selectedChapters.length === 0
                      ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  All Chapters
                </button>
                {chapters.map((ch) => {
                  const active = selectedChapters.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => toggleSelectedChapter(ch)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                        active
                          ? 'bg-emerald-600/30 border-emerald-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      Ch. {ch} <span className="opacity-70">({chapterVerseCounts.get(ch) || 0})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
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
            onClick={() => {
              if (scope === 'review') {
                setScope('all');
              } else {
                setScope('review');
                setSelectedChapters([]);
                setSelectedLevels([]);
              }
            }}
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

      {/* Section 1: Tournament Question Drills */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
            🏆 Tournament Question Drills
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-bold text-indigo-300">
              {TOURNAMENT_GAME_CARDS.length} Games
            </span>
          </h3>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Tailored to 2027 UPCI {divConfig.label} format
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {TOURNAMENT_GAME_CARDS.map((g) => {
            const best = summary.bestByGame?.[g.id];
            const showBegNote = g.beginnerNote && divConfig.key === 'beginner';
            return (
              <button
                key={g.id}
                onClick={() => setActiveGame(g.id)}
                className={`rounded-2xl bg-gradient-to-br ${g.accent} border bg-[#111827] p-5 sm:p-6 text-left transition group flex flex-col justify-between gap-4 shadow-xl`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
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
                  <h3 className="text-lg sm:text-xl font-black text-white group-hover:translate-x-0.5 transition">
                    {g.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{g.desc}</p>
                  {showBegNote && (
                    <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                      {g.beginnerNote}
                    </p>
                  )}
                </div>
                <div className="text-xs font-extrabold text-white/90 group-hover:text-white flex items-center justify-between pt-2 border-t border-white/10">
                  <span>
                    {g.ignoreVerseCount
                      ? `▶ Play Now (${divConfig.label} Rules)`
                      : `▶ Play Now (${activeFilterCount > 0 ? `${activeFilterLabel} • ` : ''}${scopedVerses.length}v)`}
                  </span>
                  <span className="text-[11px] text-slate-400">{best ? `${best.plays} plays` : 'New'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: Memorization Arcade */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
            🎮 Memorization Arcade
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
              {ARCADE_GAME_CARDS.length} Games
            </span>
          </h3>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Fast word-order &amp; recall games
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ARCADE_GAME_CARDS.map((g) => {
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
                className={`rounded-2xl bg-gradient-to-br ${g.accent} border bg-[#111827] p-5 sm:p-6 text-left transition group flex flex-col justify-between gap-4 shadow-xl`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-3xl">{g.emoji}</span>
                    {best && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-xs font-bold text-amber-300">
                        Best: {best.best_score} pts
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white group-hover:translate-x-0.5 transition">
                    {g.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{g.desc}</p>
                </div>
                <div className="text-xs font-extrabold text-white/90 group-hover:text-white flex items-center justify-between pt-2 border-t border-white/10">
                  <span>
                    ▶ Play Now ({activeFilterCount > 0 ? `${activeFilterLabel} • ` : ''}{scopedVerses.length}v)
                  </span>
                  <span className="text-[11px] text-slate-400">{best ? `${best.plays} plays` : 'New'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
