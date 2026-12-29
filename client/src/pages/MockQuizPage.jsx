import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  Zap,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  Undo2,
  Download,
  Timer,
  Flag,
  Play,
  RotateCcw,
  Award,
  ShieldAlert,
  Shuffle,
  Plus,
  ClipboardList,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  BookOpen,
  History,
  Printer,
  ArrowLeftRight,
  Trophy,
  Scale,
  Check
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth } from '../utils/api';
import {
  isSeniorMatch,
  getOfficialQuestionPoints,
  computeMatchLockStatus
} from '../utils/matchCalculations';
import { buildTournamentQuestionCard } from '../utils/upciQuestionEngine';
import ScoresheetGrid from '../components/mockquiz/ScoresheetGrid';
import VerseLookupDrawer from '../components/mockquiz/VerseLookupDrawer';
import MatchHistoryPanel from '../components/mockquiz/MatchHistoryPanel';

const SUB_DIVISIONS = [
  { key: 'beginner', scope: 'Beginner', label: 'Beginner (15Q • QO:6)', short: 'Beginner' },
  { key: 'junior', scope: 'Junior', label: 'Junior (15Q • QO:6)', short: 'Junior' },
  { key: 'intermediate', scope: 'Intermediate', label: 'Intermediate (20Q • QO:8)', short: 'Intermediate' },
  { key: 'experienced', scope: 'Experienced', label: 'Experienced (20Q • QO:8)', short: 'Experienced' }
];

function inferMaterialScope(matchDivision = '') {
  const s = String(matchDivision || '').toLowerCase();
  if (s.includes('beginner')) return 'Beginner';
  if (s.includes('junior')) return 'Junior';
  if (s.includes('intermediate')) return 'Intermediate';
  if (s.includes('experienced') || s.includes('senior')) return 'Experienced';
  return 'Junior';
}

const QUESTION_TYPES = [
  'Auto',
  'Direct',
  'Quotation',
  'Quotation Completion',
  'Two-Part',
  'Three-Part',
  'Cross Reference',
  'Cross Reference Quotation'
];

const FOUL_TYPES = [
  'Buzzer Hold / Table Posture',
  'Intro Jump Foul (before "Question.")',
  'Conferring / Eye / Hand Signal',
  'Unauthorized Response',
  'Exaggerated Movement / Dropping Buzzer',
  'Electronics / Looking at Material',
  'Improper Point of Order / Contest'
];

export default function MockQuizPage() {
  const {
    users,
    socket,
    activeDivisions,
    versesVersion,
    mockQuizQuestionSetId,
    clearMockQuizQuestionSetId,
    addToast
  } = useApp();
  const quizzers = useMemo(() => users.filter((u) => u.role === 'quizzer'), [users]);

  const [presets, setPresets] = useState([]);
  const [verses, setVerses] = useState([]);
  const [concordance, setConcordance] = useState(null);
  const [uniqueBeginnings, setUniqueBeginnings] = useState(null);
  const [matchesList, setMatchesList] = useState([]);
  const [match, setMatch] = useState(null);
  const [currentPrompt, setCurrentPrompt] = useState(null);
  const [showPromptAnswer, setShowPromptAnswer] = useState(true);
  const usedVerseIdsRef = useRef(new Set());

  // Mode toggle: Both (Scoresheet + Quizmaster) vs Scoresheet Only
  const [showQuizmaster, setShowQuizmaster] = useState(true);
  const [showLog, setShowLog] = useState(true);
  const [showBenchByTeam, setShowBenchByTeam] = useState({ red: false, blue: false });

  // Drawers / Modals
  const [lookupOpen, setLookupOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showFoulModal, setShowFoulModal] = useState(false);
  const [foulType, setFoulType] = useState(FOUL_TYPES[0]);
  const [foulIsCoach, setFoulIsCoach] = useState(false);
  const [showContestModal, setShowContestModal] = useState(false);
  const [contestNote, setContestNote] = useState('');
  const [subModal, setSubModal] = useState(null); // null | { team, activeSeat }

  // Uploaded Question Set integration
  const [questionSets, setQuestionSets] = useState([]);
  const [selectedSetId, setSelectedSetId] = useState('');
  const [activeSet, setActiveSet] = useState(null);
  const [shuffledSetQuestions, setShuffledSetQuestions] = useState([]);
  const [setQIdx, setSetQIdx] = useState(0);
  const [showSetAnswer, setShowSetAnswer] = useState(false);

  // New match setup controls (exact 4 UPCI sub-divisions)
  const [division, setDivision] = useState(() => {
    const first = (activeDivisions || [])[0];
    if (first) return String(first).toLowerCase();
    return 'beginner';
  });
  const [redName, setRedName] = useState('Red Team');
  const [blueName, setBlueName] = useState('Blue Team');
  const [verseScope, setVerseScope] = useState(() => {
    const first = (activeDivisions || [])[0];
    return first || 'Beginner';
  });

  // Active question & seat selection
  const [selectedVerseId, setSelectedVerseId] = useState('');
  const [questionType, setQuestionType] = useState('Auto');
  const [questionPoints, setQuestionPoints] = useState(10);
  const [interrupted, setInterrupted] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState('red');
  const [selectedSeat, setSelectedSeat] = useState(1);

  // Timers
  const [jumpClock, setJumpClock] = useState(5);
  const [jumpRunning, setJumpRunning] = useState(false);
  const [answerClock, setAnswerClock] = useState(30);
  const [answerRunning, setAnswerRunning] = useState(false);
  const [timeoutClock, setTimeoutClock] = useState(0);
  const [timeoutTeam, setTimeoutTeam] = useState(null);

  const answerStartRef = useRef(null);

  const refreshMatchesList = useCallback(async () => {
    try {
      const mList = await apiFetch('/api/matches');
      setMatchesList(Array.isArray(mList) ? mList : []);
      return mList;
    } catch {
      return [];
    }
  }, []);

  const generateRandomPrompt = useCallback((opts = {}) => {
    const pool = opts.verses || verses;
    if (!Array.isArray(pool) || pool.length === 0) {
      setCurrentPrompt(null);
      return;
    }
    const card = buildTournamentQuestionCard({
      verses: pool,
      concordance: opts.concordance !== undefined ? opts.concordance : concordance,
      uniqueBeginnings: opts.uniqueBeginnings !== undefined ? opts.uniqueBeginnings : uniqueBeginnings,
      divisionScope: opts.divisionScope || verseScope,
      qNum: opts.qNum || match?.current_question || 1,
      points: opts.points !== undefined ? opts.points : questionPoints,
      preferredType: opts.preferredType || questionType,
      excludeVerseIds: opts.forcedVerse ? [] : [...usedVerseIdsRef.current],
      forcedVerse: opts.forcedVerse || null
    });
    if (card) {
      if (!opts.forcedVerse && card.verseId) {
        if (usedVerseIdsRef.current.size >= Math.max(1, pool.length - 1)) {
          usedVerseIdsRef.current = new Set();
        }
        usedVerseIdsRef.current.add(Number(card.verseId));
      }
      setCurrentPrompt(card);
      setSelectedVerseId(String(card.verseId || pool[0].id));
    }
  }, [verses, concordance, uniqueBeginnings, verseScope, match?.current_question, questionPoints, questionType]);

  useEffect(() => {
    const scopeParam = encodeURIComponent(verseScope);
    Promise.all([
      apiFetch('/api/division-presets'),
      apiFetch(`/api/verses?division=${scopeParam}`),
      apiFetch(`/api/concordance?division=${scopeParam}`).catch(() => null),
      apiFetch(`/api/unique-beginnings?division=${scopeParam}`).catch(() => null),
      refreshMatchesList()
    ]).then(([pList, vList, conc, ub, mList]) => {
      setPresets(Array.isArray(pList) ? pList : []);
      const safeVerses = Array.isArray(vList) ? vList : [];
      setVerses(safeVerses);
      setConcordance(conc || null);
      setUniqueBeginnings(ub || null);
      usedVerseIdsRef.current = new Set();

      if (safeVerses.length > 0 && !selectedSetId) {
        generateRandomPrompt({
          verses: safeVerses,
          concordance: conc || null,
          uniqueBeginnings: ub || null,
          divisionScope: verseScope
        });
      }

      if (Array.isArray(mList) && mList.length > 0 && !match) {
        apiFetch(`/api/matches/${mList[0].id}`).then((loaded) => {
          setMatch(loaded);
          const inferred = inferMaterialScope(loaded?.division);
          if (inferred !== verseScope) setVerseScope(inferred);
        });
      }
    });
  }, [versesVersion, verseScope]);

  // Load uploaded question sets
  useEffect(() => {
    const loadQuestionSets = () => {
      apiFetch('/api/question-sets')
        .then((list) => setQuestionSets(Array.isArray(list) ? list : []))
        .catch(() => setQuestionSets([]));
    };
    loadQuestionSets();
    if (!socket) return;
    socket.on('question-sets:updated', loadQuestionSets);
    return () => socket.off('question-sets:updated', loadQuestionSets);
  }, [socket]);

  useEffect(() => {
    if (mockQuizQuestionSetId) {
      setSelectedSetId(String(mockQuizQuestionSetId));
      setShowQuizmaster(true);
      clearMockQuizQuestionSetId();
    }
  }, [mockQuizQuestionSetId, clearMockQuizQuestionSetId]);

  const shuffleArray = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  useEffect(() => {
    if (!selectedSetId) {
      setActiveSet(null);
      setShuffledSetQuestions([]);
      setSetQIdx(0);
      setShowSetAnswer(false);
      return;
    }
    apiFetch(`/api/question-sets/${selectedSetId}`)
      .then((full) => {
        setActiveSet(full);
        const qs = Array.isArray(full?.questions) ? shuffleArray(full.questions) : [];
        setShuffledSetQuestions(qs);
        setSetQIdx(0);
        setShowSetAnswer(false);
      })
      .catch(() => {
        setActiveSet(null);
        setShuffledSetQuestions([]);
      });
  }, [selectedSetId]);

  const activeSetQuestions = shuffledSetQuestions;
  const activeSetQ = activeSetQuestions[setQIdx] || null;

  useEffect(() => {
    if (!activeSetQ) return;
    if ([10, 20, 30].includes(Number(activeSetQ.points))) {
      setQuestionPoints(Number(activeSetQ.points));
    }
    if (activeSetQ.type && QUESTION_TYPES.includes(activeSetQ.type)) {
      setQuestionType(activeSetQ.type);
    }
  }, [activeSet?.id, setQIdx]);

  // Auto-default UPCI question point tier when question changes
  useEffect(() => {
    if (!match) return;
    const info = getOfficialQuestionPoints(match.current_question || 1, isSeniorMatch(match));
    setQuestionPoints(info.points);
    if (!selectedSetId && verses.length > 0) {
      generateRandomPrompt({
        qNum: match.current_question || 1,
        points: info.points
      });
    }
  }, [match?.id, match?.current_question, match?.division]);

  // Clocks
  useEffect(() => {
    if (!jumpRunning) return;
    const id = setInterval(() => {
      setJumpClock((prev) => {
        if (prev <= 1) {
          setJumpRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [jumpRunning]);

  useEffect(() => {
    if (!answerRunning) return;
    const id = setInterval(() => {
      setAnswerClock((prev) => {
        if (prev <= 1) {
          setAnswerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [answerRunning]);

  useEffect(() => {
    if (timeoutClock <= 0) return;
    const id = setInterval(() => {
      setTimeoutClock((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [timeoutClock]);

  const handleStartNewMatch = async () => {
    try {
      const created = await apiFetch('/api/matches', {
        method: 'POST',
        body: JSON.stringify({
          division,
          red_team_name: redName.trim() || 'Red Team',
          blue_team_name: blueName.trim() || 'Blue Team'
        })
      });
      setMatch(created);
      setInterrupted(false);
      usedVerseIdsRef.current = new Set();
      setAnswerClock(created.rules?.answer_timer_sec || 30);
      setJumpClock(created.rules?.jump_timer_sec || 5);
      setVerseScope(inferMaterialScope(created.division));
      await refreshMatchesList();
      addToast({ type: 'success', title: 'New Match Started', body: `${created.division} (${created.rules.question_count} Questions)` });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', body: err.message });
    }
  };

  const handleOpenSavedMatch = async (matchId) => {
    try {
      const loaded = await apiFetch(`/api/matches/${matchId}`);
      setMatch(loaded);
      setInterrupted(false);
      usedVerseIdsRef.current = new Set();
      setVerseScope(inferMaterialScope(loaded?.division));
    } catch (err) {
      addToast({ type: 'error', title: 'Open Failed', body: err.message });
    }
  };

  const handleDeleteSavedMatch = async (matchId) => {
    try {
      await apiFetch(`/api/matches/${matchId}`, { method: 'DELETE' });
      const list = await refreshMatchesList();
      if (match?.id === matchId) {
        if (list.length > 0) handleOpenSavedMatch(list[0].id);
        else setMatch(null);
      }
      addToast({ type: 'info', title: 'Match Deleted' });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleCompleteMatch = async () => {
    if (!match) return;
    if (!window.confirm('Mark this match Completed and save final stats to Activity History?')) return;
    try {
      const res = await apiFetch(`/api/matches/${match.id}/complete`, { method: 'POST' });
      setMatch(res.match);
      await refreshMatchesList();
      addToast({
        type: 'success',
        title: 'Match Completed!',
        body: `Final: ${res.match.red_team_name} ${res.match.red_score} – ${res.match.blue_team_name} ${res.match.blue_score}`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Failed', body: err.message });
    }
  };

  const handleAssignSeatQuizzer = async (teamKey, seatNum, quizzerIdStr) => {
    if (!match) return;
    const nextRoster = JSON.parse(JSON.stringify(match.roster));
    const seatObj = nextRoster[teamKey].find((s) => s.seat === seatNum);
    if (!seatObj) return;
    if (!quizzerIdStr) {
      seatObj.quizzer_id = null;
      seatObj.name = seatNum <= 3 ? `${teamKey === 'red' ? 'Red' : 'Blue'} Seat ${seatNum}` : `${teamKey === 'red' ? 'Red' : 'Blue'} Sub ${seatNum - 3}`;
    } else {
      const q = quizzers.find((x) => x.id === Number(quizzerIdStr));
      seatObj.quizzer_id = q ? q.id : null;
      seatObj.name = q ? q.name : seatObj.name;
    }
    const updated = await apiFetch(`/api/matches/${match.id}/roster`, {
      method: 'PATCH',
      body: JSON.stringify({ roster: nextRoster })
    });
    setMatch(updated);
  };

  const handleSubstitute = async (teamKey, activeSeat, benchSeat, useSubTimeout) => {
    if (!match) return;
    try {
      const res = await apiFetch(`/api/matches/${match.id}/substitute`, {
        method: 'POST',
        body: JSON.stringify({ team: teamKey, activeSeat, benchSeat, useSubTimeout })
      });
      setMatch(res.match);
      setSubModal(null);
      if (useSubTimeout && !isSeniorMatch(match)) {
        setTimeoutTeam(`${teamKey === 'red' ? match.red_team_name : match.blue_team_name} Sub`);
        setTimeoutClock(10);
      }
      addToast({
        type: 'success',
        title: 'Substitution Complete',
        body: useSubTimeout ? 'Used Substitution Timeout (no conferring).' : 'Free automatic substitution recorded.'
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Substitution Failed', body: err.message });
    }
  };

  const recordEvent = async (result, extra = {}) => {
    if (!match) return;
    setAnswerRunning(false);
    setJumpRunning(false);

    const elapsedSec = answerStartRef.current
      ? Math.max(1, Math.round((Date.now() - answerStartRef.current) / 1000))
      : null;
    answerStartRef.current = null;

    const teamKey = extra.team !== undefined ? extra.team : selectedTeam;
    const seatNum = extra.seat !== undefined ? extra.seat : selectedSeat;
    const isCoachFoul = Boolean(extra.is_coach_foul);
    const seatObj = !isCoachFoul && teamKey && seatNum ? (match.roster?.[teamKey] || []).find((s) => s.seat === seatNum) : null;
    const activeVerse = verses.find((v) => String(v.id) === String(selectedVerseId)) || verses[0];

    try {
      const res = await apiFetch(`/api/matches/${match.id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          team: teamKey,
          seat: isCoachFoul ? null : seatNum,
          quizzer_id: isCoachFoul ? null : (seatObj?.quizzer_id || null),
          quizzer_name: isCoachFoul ? null : (seatObj?.name || null),
          verse_id: activeVerse?.id || null,
          result,
          foul_type: extra.foul_type || null,
          question_type: result.startsWith('reread')
            ? 'Reread'
            : activeSetQ?.type || currentPrompt?.officialType || questionType,
          question_points: extra.question_points || questionPoints,
          response_time_sec: elapsedSec,
          interrupted: extra.interrupted !== undefined ? extra.interrupted : interrupted,
          is_coach_foul: isCoachFoul,
          notes: extra.notes || ''
        })
      });

      setMatch(res.match);
      refreshMatchesList();

      if (res.autoFoul) {
        addToast({ type: 'warning', title: '5th Withdrawn Contest = -5 Foul!', body: 'Automatic foul penalty applied per 2027 UPCI rules.' });
      }

      if (res.triggerRebound) {
        setSelectedTeam(res.reboundTeam);
      } else if (
        ['correct', 'reread_correct', 'reread_error', 'reread_no_response', 'reread_opposing_foul', 'no_jump', 'bonus_error'].includes(result) ||
        (result === 'error' && !interrupted)
      ) {
        setInterrupted(false);
        if (activeSetQuestions.length > 0) {
          setSetQIdx((i) => (i + 1) % activeSetQuestions.length);
          setShowSetAnswer(false);
        }
        // Verse prompts auto-randomize in the match.current_question effect (never in sequential order!)
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Action Failed', body: err.message });
    }
  };

  const handleTimeout = (teamKey) => {
    const left = teamKey === 'red' ? match.red_timeouts_left : match.blue_timeouts_left;
    if (left <= 0) {
      addToast({ type: 'warning', title: 'No Timeouts Left', body: 'This team has used all official timeouts.' });
      return;
    }
    const dur = match.rules?.timeout_duration_sec || 60;
    setTimeoutTeam(teamKey === 'red' ? match.red_team_name : match.blue_team_name);
    setTimeoutClock(dur);
    recordEvent('timeout', { team: teamKey, seat: null, notes: `${dur}s Official Timeout` });
  };

  const handleUndo = async () => {
    if (!match) return;
    try {
      const res = await apiFetch(`/api/matches/${match.id}/undo`, { method: 'POST' });
      setMatch(res.match);
      setInterrupted(false);
      await refreshMatchesList();
      addToast({ type: 'info', title: 'Undid Last Action', body: 'Scoreboard, roster, contests, and question restored.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Undo Failed', body: err.message });
    }
  };

  const lockStatus = useMemo(() => computeMatchLockStatus(match), [match]);
  const qInfo = useMemo(
    () => (match ? getOfficialQuestionPoints(match.current_question || 1, isSeniorMatch(match)) : { points: 10, tierLabel: '10pt' }),
    [match]
  );

  const rules = match?.rules || {};
  const meta = match?.meta || {};
  const pendingRereadTeam = meta.pending_reread_team;
  const rereadPts = meta.pending_reread_points || questionPoints;
  const activeVerse = verses.find((v) => String(v.id) === String(selectedVerseId)) || verses[0];
  const senior = match ? isSeniorMatch(match) : false;

  const teamOutNeedsSub = (side) =>
    (match?.roster?.[side] || []).some(
      (s) => s.seat <= 3 && (s.quizzed_out || s.errored_out || s.fouled_out)
    ) && (match?.roster?.[side] || []).some((s) => s.seat >= 4 && !s.quizzed_out && !s.errored_out && !s.fouled_out);

  return (
    <div className="space-y-4">
      {/* Top Bar: Setup + Modes + Utilities */}
      <div className="print:hidden rounded-2xl bg-[#111827] border border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="bg-[#0b0f19] border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-white"
          >
            {SUB_DIVISIONS.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
          <input
            value={redName}
            onChange={(e) => setRedName(e.target.value)}
            className="w-28 bg-[#0b0f19] border border-rose-500/40 rounded-xl px-2.5 py-2 text-xs text-rose-200 font-semibold"
            placeholder="Red Team"
          />
          <input
            value={blueName}
            onChange={(e) => setBlueName(e.target.value)}
            className="w-28 bg-[#0b0f19] border border-sky-500/40 rounded-xl px-2.5 py-2 text-xs text-sky-200 font-semibold"
            placeholder="Blue Team"
          />
          <button
            type="button"
            onClick={handleStartNewMatch}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> New Match
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {match && (
            <button
              type="button"
              onClick={() => setShowQuizmaster((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                showQuizmaster
                  ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
              title="Toggle Quizmaster prompt panel"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              {showQuizmaster ? 'Scoresheet + QM' : 'Scoresheet Only'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300"
          >
            <History className="w-3.5 h-3.5" /> Matches ({matchesList.length})
          </button>
          <button
            type="button"
            onClick={() => setLookupOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-sky-300"
          >
            <BookOpen className="w-3.5 h-3.5" /> Lookup
          </button>
          {match && (
            <>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!match.events?.length}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/40 text-amber-300 text-xs font-bold"
              >
                <Undo2 className="w-3.5 h-3.5" /> Undo
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Print Official Scoresheet"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=csv`)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
              >
                <Download className="w-3 h-3" /> CSV
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=json`)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
              >
                <Download className="w-3 h-3" /> JSON
              </button>
              {match.status !== 'completed' && (
                <button
                  type="button"
                  onClick={handleCompleteMatch}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold"
                >
                  <Check className="w-3.5 h-3.5" /> Finish
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!match ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center space-y-3">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h3 className="text-lg font-extrabold text-white">Tournament Scoresheet &amp; Mock Quiz Ready</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Start a Junior (15Q) or Senior (20Q) match with 5-quizzer rosters, 2027 contest tracking, automatic overtime, mathematical lock alerts, and printable scoresheets. Mock Quiz never auto-changes L1–L4 mastery levels.
          </p>
          <button
            type="button"
            onClick={handleStartNewMatch}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white"
          >
            Launch Tournament Match
          </button>
        </div>
      ) : (
        <>
          {/* Live Match Status, Points Remaining & Mathematical Lock Banner */}
          <div
            className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              lockStatus.decided || match.status === 'completed'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                : lockStatus.isLocked
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                : qInfo.isOvertime
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-100'
                : 'bg-[#0f172a] border-slate-800 text-slate-300'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold">
              <span className="text-white">
                {match.status === 'completed'
                  ? 'FINAL SCORE'
                  : qInfo.isOvertime
                  ? `${qInfo.isSuddenDeath ? 'SUDDEN DEATH' : 'OVERTIME'} Q${match.current_question}`
                  : `Q${match.current_question} / ${rules.question_count || (senior ? 20 : 15)}`}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 text-[10px]">
                {qInfo.tierLabel}
              </span>
              {!qInfo.isOvertime && match.status !== 'completed' && (
                <span className="text-slate-400 font-semibold">
                  {lockStatus.questionsRemaining} Q left • {lockStatus.basePointsRemaining} base pts ({lockStatus.maxPossibleSwing} max w/ QO)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 font-black">
              {lockStatus.decided || match.status === 'completed' ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <Trophy className="w-4 h-4" />
                  {lockStatus.leadingTeam === 'tie'
                    ? 'TIED'
                    : `${lockStatus.leadingTeam === 'red' ? match.red_team_name : match.blue_team_name} WINS by ${lockStatus.lead}!`}
                </span>
              ) : lockStatus.isLocked ? (
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <Trophy className="w-4 h-4" />
                  MATCH LOCKED — {lockStatus.leadingTeam === 'red' ? match.red_team_name : match.blue_team_name} (+{lockStatus.lead})
                </span>
              ) : (
                <span className="text-slate-400 font-semibold">
                  {lockStatus.leadingTeam === 'tie'
                    ? 'Tied Score'
                    : `${lockStatus.leadingTeam === 'red' ? match.red_team_name : match.blue_team_name} leads by ${lockStatus.lead}`}
                </span>
              )}
            </div>
          </div>

          {/* Timeout Active Banner */}
          {timeoutClock > 0 && (
            <div className="print:hidden rounded-xl bg-amber-500/20 border border-amber-500/50 p-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-200 text-sm font-bold">
                <Timer className="w-4 h-4 animate-spin" />
                Timeout ({timeoutTeam}): {timeoutClock}s remaining
              </div>
              <button
                type="button"
                onClick={() => setTimeoutClock(0)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
              >
                End Early
              </button>
            </div>
          )}

          {/* Active Interrupted Reread Banner */}
          {pendingRereadTeam && (
            <div className="print:hidden rounded-2xl bg-sky-500/15 border-2 border-sky-400/60 p-4 space-y-2.5">
              <div className="text-sm font-black text-sky-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  ⚡ UNINTERRUPTED REREAD ({rereadPts} pts) →{' '}
                  {pendingRereadTeam === 'red' ? match.red_team_name : match.blue_team_name}
                </span>
                <span className="text-[11px] font-semibold text-sky-300/90">
                  No half-value rebound • Full points
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => recordEvent('reread_correct', { team: pendingRereadTeam, question_points: rereadPts, notes: 'Reread Correct' })}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
                >
                  Reread Correct (+{rereadPts})
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('reread_error', { team: pendingRereadTeam, question_points: rereadPts, notes: 'Reread Error' })}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white"
                >
                  Reread Error (-{Math.round(rereadPts / 2)})
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('reread_opposing_foul', { team: pendingRereadTeam, notes: 'Opposing team jumped during reread' })}
                  className="px-3 py-2 rounded-xl bg-amber-600/80 hover:bg-amber-600 text-xs font-bold text-white"
                >
                  Opp. Jump Foul (-5, Close Q)
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('reread_erring_foul', { team: pendingRereadTeam === 'red' ? 'blue' : 'red', seat: null, is_coach_foul: false, notes: 'Erring team jumped during reread' })}
                  className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-200"
                >
                  Erring Jump Foul (-5, Restart)
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('reread_no_response', { team: pendingRereadTeam, seat: null, notes: 'No response on reread' })}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                >
                  No Response (Next Q)
                </button>
              </div>
            </div>
          )}

          {/* Dual-Team Scoreboard with 5-Quizzer Roster & 2027 Controls */}
          <div className="print:hidden grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              {
                key: 'red',
                name: match.red_team_name,
                score: match.red_score,
                errors: match.red_errors,
                fouls: match.red_fouls,
                timeouts: match.red_timeouts_left,
                subTo: meta.red_sub_to_left ?? 1,
                onTime: meta.red_on_time,
                denied: meta.red_denied_contests || 0,
                withdrawn: meta.red_withdrawn_contests || 0,
                border: 'border-rose-500/40',
                header: 'from-rose-500/20 to-transparent',
                text: 'text-rose-300',
                ring: 'ring-rose-500'
              },
              {
                key: 'blue',
                name: match.blue_team_name,
                score: match.blue_score,
                errors: match.blue_errors,
                fouls: match.blue_fouls,
                timeouts: match.blue_timeouts_left,
                subTo: meta.blue_sub_to_left ?? 1,
                onTime: meta.blue_on_time,
                denied: meta.blue_denied_contests || 0,
                withdrawn: meta.blue_withdrawn_contests || 0,
                border: 'border-sky-500/40',
                header: 'from-sky-500/20 to-transparent',
                text: 'text-sky-300',
                ring: 'ring-sky-500'
              }
            ].map((t) => {
              const sideSlots = match.roster?.[t.key] || [];
              const activeSeats = sideSlots.filter((s) => s.seat <= 3);
              const benchSeats = sideSlots.filter((s) => s.seat >= 4);
              const needsSub = teamOutNeedsSub(t.key);

              return (
                <div key={t.key} className={`rounded-2xl bg-[#111827] border ${t.border} overflow-hidden shadow-lg`}>
                  <div className={`bg-gradient-to-r ${t.header} px-4 py-3 border-b border-slate-800 space-y-2`}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className={`text-sm font-black uppercase tracking-wide ${t.text}`}>{t.name}</div>
                        <div className="text-[11px] text-slate-400">
                          Err: <strong className="text-slate-200">{t.errors}</strong> • Foul:{' '}
                          <strong className="text-slate-200">{t.fouls}</strong> • Contests:{' '}
                          <strong className={t.denied >= 2 ? 'text-rose-300' : 'text-amber-200'}>D {t.denied}/2</strong>{' '}
                          <strong className={t.withdrawn >= 3 ? 'text-amber-300' : 'text-slate-300'}>W {t.withdrawn}/4</strong>
                        </div>
                      </div>
                      <div className="text-4xl font-black text-white tabular-nums">{t.score}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={t.onTime}
                        onClick={() => recordEvent('on_time', { team: t.key, seat: null, notes: 'On-Time Reporting Bonus' })}
                        className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 border border-emerald-500/30 text-[10px] font-bold text-emerald-300"
                      >
                        {t.onTime ? '✓ On-Time' : '+10 On-Time'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTimeout(t.key)}
                        className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200"
                      >
                        TO ({t.timeouts})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!senior) {
                            setTimeoutTeam(`${t.name} Sub`);
                            setTimeoutClock(10);
                          }
                          recordEvent('sub_timeout', { team: t.key, seat: null, notes: senior ? 'Sub TO (Coach only)' : '10s Sub TO' });
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-amber-300"
                      >
                        Sub TO ({t.subTo})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeam(t.key);
                          setFoulIsCoach(true);
                          setShowFoulModal(true);
                        }}
                        className="px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-[10px] font-bold text-amber-200"
                      >
                        Coach Foul (-5)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeam(t.key);
                          setContestNote('');
                          setShowContestModal(true);
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[10px] font-bold text-indigo-200 inline-flex items-center gap-1"
                      >
                        <Scale className="w-3 h-3" /> Contest / PO
                      </button>
                    </div>
                  </div>

                  {needsSub && (
                    <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 py-1.5 text-[11px] font-bold text-amber-200">
                      ⚠️ Seat Out detected — tap <strong>Sub</strong> on the exited seat for a free automatic replacement!
                    </div>
                  )}

                  {/* 3 Active Seats */}
                  <div className="p-3 space-y-1.5">
                    {activeSeats.map((s) => {
                      const isSelected = selectedTeam === t.key && selectedSeat === s.seat;
                      const isOut = s.quizzed_out || s.errored_out || s.fouled_out;
                      return (
                        <div
                          key={s.seat}
                          onClick={() => {
                            setSelectedTeam(t.key);
                            setSelectedSeat(s.seat);
                          }}
                          className={`rounded-xl p-2 border cursor-pointer transition flex flex-wrap items-center justify-between gap-2 ${
                            isSelected
                              ? `bg-slate-800/90 border-white/40 ring-1 ${t.ring}`
                              : isOut
                              ? 'bg-slate-900/40 border-amber-500/30'
                              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-slate-800 text-[10px] font-bold text-slate-300 flex items-center justify-center shrink-0">
                              #{s.seat}
                            </span>
                            {s.is_captain && (
                              <span
                                className="px-1 py-0.5 rounded bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[9px] font-black shrink-0"
                                title="Team Captain (Seat #3)"
                              >
                                C
                              </span>
                            )}
                            <select
                              value={s.quizzer_id || ''}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => handleAssignSeatQuizzer(t.key, s.seat, e.target.value)}
                              className="bg-transparent text-xs font-bold text-white focus:outline-none max-w-[140px] sm:max-w-none"
                            >
                              <option value="" className="bg-slate-900">
                                {t.key === 'red' ? 'Red' : 'Blue'} Seat {s.seat} (Guest)
                              </option>
                              {quizzers.map((q) => (
                                <option key={q.id} value={q.id} className="bg-slate-900">
                                  {q.name}
                                </option>
                              ))}
                            </select>
                            {s.quizzed_out && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 text-[9px] font-black inline-flex items-center gap-0.5">
                                <Award className="w-2.5 h-2.5" /> QO
                              </span>
                            )}
                            {s.errored_out && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 text-[9px] font-black inline-flex items-center gap-0.5">
                                <ShieldAlert className="w-2.5 h-2.5" /> EO
                              </span>
                            )}
                            {s.fouled_out && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 text-[9px] font-black inline-flex items-center gap-0.5">
                                <AlertOctagon className="w-2.5 h-2.5" /> FO
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-[11px] font-bold">
                            <span className="text-emerald-400">{s.correct}✓</span>
                            <span className="text-rose-400">{s.errors}✗</span>
                            <span className="text-amber-400">{s.fouls}F</span>
                            <span className="text-white tabular-nums min-w-[26px] text-right">{s.points}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSubModal({ team: t.key, activeSeat: s.seat });
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-indigo-600/40 border border-slate-700 text-[10px] text-slate-300 hover:text-white inline-flex items-center gap-0.5"
                              title="Substitute quizzer"
                            >
                              <ArrowLeftRight className="w-2.5 h-2.5" /> Sub
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Collapsible Bench Subs (#4 & #5) */}
                    <button
                      type="button"
                      onClick={() => setShowBenchByTeam((p) => ({ ...p, [t.key]: !p[t.key] }))}
                      className="w-full pt-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-white"
                    >
                      <span>Bench Subs (#4 &amp; #5)</span>
                      {showBenchByTeam[t.key] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showBenchByTeam[t.key] && (
                      <div className="space-y-1.5 pt-1">
                        {benchSeats.map((b) => (
                          <div key={b.seat} className="rounded-lg p-2 bg-[#0b0f19] border border-slate-800 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-mono text-slate-500">B{b.seat - 3}</span>
                              <select
                                value={b.quizzer_id || ''}
                                onChange={(e) => handleAssignSeatQuizzer(t.key, b.seat, e.target.value)}
                                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none"
                              >
                                <option value="" className="bg-slate-900">
                                  {t.key === 'red' ? 'Red' : 'Blue'} Sub {b.seat - 3} (Empty)
                                </option>
                                {quizzers.map((q) => (
                                  <option key={q.id} value={q.id} className="bg-slate-900">
                                    {q.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <span className="text-[10px] text-slate-400 font-bold">
                              {b.correct}✓ {b.errors}✗ {b.fouls}F • {b.points}p
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Scoring Controls + Clocks (+ Optional Collapsible Quizmaster Panel) */}
          <div className="print:hidden grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3.5">
              {/* Point Tier + Question Type + Interrupted Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs font-black">
                    Q{match.current_question}
                  </span>
                  {[10, 20, 30].map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => setQuestionPoints(pts)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition ${
                        questionPoints === pts
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {pts}pt
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setInterrupted((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition ${
                      interrupted
                        ? 'bg-amber-500 border-amber-300 text-slate-950'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                    title="When ON, an error triggers an uninterrupted full-value reread to the opposing team"
                  >
                    {interrupted ? '⚡ Interrupted' : 'Uninterrupted'}
                  </button>
                </div>

                <select
                  value={questionType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setQuestionType(nextType);
                    if (!selectedSetId && verses.length > 0) {
                      generateRandomPrompt({ preferredType: nextType });
                    }
                  }}
                  className="bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-indigo-200"
                >
                  {QUESTION_TYPES.filter((qt) => !(verseScope === 'Beginner' && qt === 'Cross Reference')).map((qt) => (
                    <option key={qt} value={qt}>
                      {qt === 'Auto' ? 'Random Official Mix' : qt}
                    </option>
                  ))}
                </select>
              </div>

              {/* Collapsible Quizmaster Prompt Box (Always-Randomized Official UPCI Phrasing) */}
              {showQuizmaster && (
                <div className="space-y-2.5 rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {[...SUB_DIVISIONS.map((d) => d.scope), 'All'].map((scopeKey) => (
                        <button
                          key={scopeKey}
                          type="button"
                          onClick={() => {
                            setSelectedSetId('');
                            if (scopeKey === 'Beginner' && questionType === 'Cross Reference') {
                              setQuestionType('Auto');
                            }
                            setVerseScope(scopeKey);
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition ${
                            !selectedSetId && verseScope === scopeKey
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {scopeKey}{!selectedSetId && verseScope === scopeKey && verses.length > 0 ? ` (${verses.length}v)` : ''}
                        </button>
                      ))}
                      {questionSets.length > 0 && (
                        <select
                          value={selectedSetId}
                          onChange={(e) => setSelectedSetId(e.target.value)}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-300 max-w-[190px]"
                        >
                          <option value="">Use Official Pool…</option>
                          {questionSets.map((qs) => (
                            <option key={qs.id} value={qs.id}>
                              Set: {qs.title} ({qs.question_count}Q)
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {activeSetQ ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShuffledSetQuestions((prev) => shuffleArray(prev));
                            setSetQIdx(0);
                            setShowSetAnswer(false);
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 inline-flex items-center gap-1"
                          title="Re-shuffle question set"
                        >
                          <Shuffle className="w-3 h-3" /> Shuffle
                        </button>
                        <button
                          type="button"
                          onClick={() => { setSetQIdx((i) => Math.max(0, i - 1)); setShowSetAnswer(false); }}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[11px] font-bold text-slate-300">
                          {setQIdx + 1}/{activeSetQuestions.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => { setSetQIdx((i) => (i + 1) % activeSetQuestions.length); setShowSetAnswer(false); }}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => generateRandomPrompt()}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-[11px] font-extrabold text-indigo-200 inline-flex items-center gap-1.5"
                        title="Generate another randomized official question"
                      >
                        <Shuffle className="w-3.5 h-3.5" /> New Random Q
                      </button>
                    )}
                  </div>

                  {activeSetQ ? (
                    <div className="space-y-1.5 text-xs">
                      <p className="text-indigo-300 italic font-semibold">
                        Question number {match.current_question}
                        {activeSetQ.type && activeSetQ.type !== 'Direct' ? ` is a ${activeSetQ.type} Question` : ' is'} worth {questionPoints} points. Question.
                      </p>
                      <p className="text-white text-sm sm:text-base font-bold leading-relaxed">{activeSetQ.question}</p>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowSetAnswer((v) => !v)}
                          className="text-[11px] font-bold text-indigo-300 inline-flex items-center gap-1"
                        >
                          {showSetAnswer ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {showSetAnswer ? 'Hide Answer' : 'Show Answer'}
                        </button>
                        {activeSetQ.reference && (
                          <span className="text-[11px] text-slate-400">{activeSetQ.reference}</span>
                        )}
                      </div>
                      {showSetAnswer && (
                        <p className="text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2">
                          {activeSetQ.answer}
                        </p>
                      )}
                    </div>
                  ) : currentPrompt ? (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="text-indigo-300 italic font-semibold">{currentPrompt.introText}</p>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold text-amber-300">
                          {currentPrompt.officialType} • {verseScope}
                        </span>
                      </div>
                      <p className="text-white text-sm sm:text-base font-bold leading-relaxed">
                        {currentPrompt.bodyText}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setShowPromptAnswer((v) => !v)}
                          className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1"
                        >
                          {showPromptAnswer ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {showPromptAnswer ? 'Hide Answer Key' : 'Show Answer Key'}
                        </button>
                        <span className="text-[11px] text-slate-400 font-semibold">{currentPrompt.reference}</span>
                      </div>
                      {showPromptAnswer && (
                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 space-y-1">
                          <div className="text-emerald-200 font-bold leading-relaxed">
                            Answer: {currentPrompt.answer}
                          </div>
                          {currentPrompt.note && (
                            <div className="text-[11px] text-slate-300/90">{currentPrompt.note}</div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 py-2">
                      No verses loaded for {verseScope} division yet.
                    </div>
                  )}
                </div>
              )}

              {/* Primary Scoring Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => recordEvent('correct')}
                  className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Correct (+{questionPoints})
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('error')}
                  className="py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" /> Error (-{Math.round(questionPoints / 2)})
                </button>
                <button
                  type="button"
                  onClick={() => recordEvent('no_jump', { team: null, seat: null, notes: 'No jump / time expired' })}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs inline-flex items-center justify-center gap-1"
                >
                  No Jump
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFoulIsCoach(false);
                    setShowFoulModal(true);
                  }}
                  className="py-3 rounded-xl bg-amber-600/80 hover:bg-amber-600 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1"
                >
                  <AlertOctagon className="w-4 h-4" /> Foul (-5)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContestNote('');
                    setShowContestModal(true);
                  }}
                  className="col-span-2 sm:col-span-1 py-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 font-extrabold text-xs inline-flex items-center justify-center gap-1"
                >
                  <Flag className="w-3.5 h-3.5" /> Contest
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                Active seat: <strong className={selectedTeam === 'red' ? 'text-rose-300' : 'text-sky-300'}>
                  {selectedTeam === 'red' ? match.red_team_name : match.blue_team_name} Seat #{selectedSeat}
                </strong>{' '}
                • Errors on <strong>Interrupted</strong> trigger full-value reread. L1–L4 mastery levels stay manual.
              </div>
            </div>

            {/* Clocks Card */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-col justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const ansSec = rules.answer_timer_sec || 30;
                  setJumpRunning(false);
                  setAnswerClock(ansSec);
                  setAnswerRunning(true);
                  answerStartRef.current = Date.now();
                }}
                className="w-full py-5 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-black text-2xl shadow-lg shadow-amber-500/20 inline-flex items-center justify-center gap-2 transition"
              >
                <Zap className="w-6 h-6 fill-current" /> JUMP!
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <div className={`rounded-xl border p-3 text-center ${answerRunning ? 'bg-indigo-500/15 border-indigo-400' : 'bg-[#0b0f19] border-slate-800'}`}>
                  <div className="text-[10px] font-bold uppercase text-slate-400">30s Answer</div>
                  <div className={`text-2xl font-black tabular-nums mt-0.5 ${answerClock <= 5 ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
                    {answerClock}s
                  </div>
                </div>
                <div className={`rounded-xl border p-3 text-center ${jumpRunning ? 'bg-amber-500/15 border-amber-400' : 'bg-[#0b0f19] border-slate-800'}`}>
                  <div className="text-[10px] font-bold uppercase text-slate-400">5s Jump</div>
                  <div className={`text-2xl font-black tabular-nums mt-0.5 ${jumpClock <= 1 ? 'text-rose-400' : 'text-amber-300'}`}>
                    {jumpClock}s
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setJumpClock(rules.jump_timer_sec || 5);
                    setJumpRunning(true);
                    setAnswerRunning(false);
                  }}
                  className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <Play className="w-3 h-3" /> 5s Clock
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJumpRunning(false);
                    setAnswerRunning(false);
                    setJumpClock(rules.jump_timer_sec || 5);
                    setAnswerClock(rules.answer_timer_sec || 30);
                  }}
                  className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
            </div>
          </div>

          {/* Official BQScore-Grade Scoresheet Grid */}
          <ScoresheetGrid match={match} onPrint={() => window.print()} />

          {/* Collapsible Play-by-Play Log */}
          <div className="print:hidden rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowLog((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-white hover:bg-slate-800/40"
            >
              <span>Match Play-by-Play Log ({match.events?.length || 0})</span>
              {showLog ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>
            {showLog && (
              <div className="border-t border-slate-800 divide-y divide-slate-800/70 max-h-72 overflow-y-auto">
                {(match.events || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No events logged yet.</div>
                ) : (
                  match.events.map((ev) => (
                    <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-slate-500">Q{ev.question_number}</span>
                        {ev.team && (
                          <span className={`font-black uppercase text-[10px] ${ev.team === 'red' ? 'text-rose-300' : 'text-sky-300'}`}>
                            {ev.quizzer_name || ev.team}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-slate-200 uppercase">
                          {ev.result.replace(/_/g, ' ')}
                        </span>
                        {ev.verse_ref && <span className="text-indigo-300 font-semibold">{ev.verse_ref}</span>}
                        {ev.notes && <span className="text-slate-400 truncate max-w-[260px]">{ev.notes}</span>}
                      </div>
                      <span
                        className={`font-black tabular-nums shrink-0 ${
                          ev.points_delta > 0 ? 'text-emerald-400' : ev.points_delta < 0 ? 'text-rose-400' : 'text-slate-500'
                        }`}
                      >
                        {ev.points_delta > 0 ? `+${ev.points_delta}` : ev.points_delta}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Foul Modal (Seat vs Coach Foul) */}
      {showFoulModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 p-5 space-y-4">
            <h3 className="text-base font-black text-white">
              Assess {foulIsCoach ? 'Coach' : 'Seat'} Foul (-5 pts)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFoulIsCoach(false)}
                className={`py-2 rounded-xl text-xs font-bold border ${!foulIsCoach ? 'bg-amber-500 text-slate-950 border-amber-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}
              >
                Active Seat #{selectedSeat}
              </button>
              <button
                type="button"
                onClick={() => setFoulIsCoach(true)}
                className={`py-2 rounded-xl text-xs font-bold border ${foulIsCoach ? 'bg-amber-500 text-slate-950 border-amber-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}
              >
                Coach (No Foul-Out)
              </button>
            </div>
            <select
              value={foulType}
              onChange={(e) => setFoulType(e.target.value)}
              className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white"
            >
              {FOUL_TYPES.map((ft) => (
                <option key={ft} value={ft}>{ft}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFoulModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  recordEvent('foul', {
                    team: selectedTeam,
                    seat: foulIsCoach ? null : selectedSeat,
                    is_coach_foul: foulIsCoach,
                    foul_type: foulType,
                    notes: foulType
                  });
                  setShowFoulModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950"
              >
                Log Foul (-5)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2027 Contest & Point of Order Modal */}
      {showContestModal && match && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 p-5 space-y-4">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Scale className="w-4 h-4 text-indigo-400" />
              2027 Contest / Point of Order ({selectedTeam === 'red' ? match.red_team_name : match.blue_team_name})
            </h3>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Max <strong>2 denied</strong> &amp; <strong>4 withdrawn</strong> contests per match. 3rd &amp; 4th withdrawals count as denied; 5th withdrawal draws an automatic <strong>-5 foul</strong>.
            </p>
            <input
              type="text"
              placeholder="Optional note (e.g., verse wording / pronunciation)"
              value={contestNote}
              onChange={(e) => setContestNote(e.target.value)}
              className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  recordEvent('contest_granted', { team: selectedTeam, seat: null, notes: contestNote || 'Contest Granted' });
                  setShowContestModal(false);
                }}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
              >
                Contest Granted (No Penalty)
              </button>
              <button
                type="button"
                onClick={() => {
                  recordEvent('contest_denied', { team: selectedTeam, seat: null, notes: contestNote || 'Contest Denied' });
                  setShowContestModal(false);
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white"
              >
                Contest Denied (+1 Denied)
              </button>
              <button
                type="button"
                onClick={() => {
                  recordEvent('contest_withdrawn', { team: selectedTeam, seat: null, notes: contestNote || 'Contest Withdrawn' });
                  setShowContestModal(false);
                }}
                className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-extrabold text-slate-950"
              >
                Contest Withdrawn (+1 Withdrawn)
              </button>
              <button
                type="button"
                onClick={() => {
                  recordEvent('point_of_order', { team: selectedTeam, seat: null, notes: contestNote || 'Point of Order' });
                  setShowContestModal(false);
                }}
                className="py-2.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/40 border border-indigo-500/40 text-xs font-bold text-indigo-200"
              >
                Log Point of Order
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowContestModal(false)}
              className="w-full py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Substitution Modal */}
      {subModal && match && (() => {
        const sideList = match.roster?.[subModal.team] || [];
        const activeSlot = sideList.find((s) => s.seat === subModal.activeSeat);
        const benchSlots = sideList.filter((s) => s.seat >= 4);
        const isFreeOutSub = Boolean(activeSlot?.quizzed_out || activeSlot?.errored_out || activeSlot?.fouled_out);
        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 p-5 space-y-4">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-indigo-400" />
                Substitute Seat #{subModal.activeSeat} ({activeSlot?.name})
              </h3>
              <p className="text-xs text-slate-400">
                {isFreeOutSub
                  ? 'Free automatic replacement (no Substitution Timeout used).'
                  : 'Choose a bench sub (#4 or #5) to swap into the active seat.'}
              </p>
              <div className="space-y-2">
                {benchSlots.map((b) => (
                  <div key={b.seat} className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 flex items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-white">{b.name}</div>
                      <div className="text-[10px] text-slate-400">Bench B{b.seat - 3} • {b.correct}✓ {b.errors}✗ {b.fouls}F • {b.points}p</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSubstitute(subModal.team, subModal.activeSeat, b.seat, false)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white"
                      >
                        Free Sub
                      </button>
                      {!isFreeOutSub && (
                        <button
                          type="button"
                          onClick={() => handleSubstitute(subModal.team, subModal.activeSeat, b.seat, true)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[11px] font-bold text-slate-950"
                        >
                          Use Sub TO
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSubModal(null)}
                className="w-full py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {/* Quick Verse & Word Lookup Drawer */}
      <VerseLookupDrawer
        open={lookupOpen}
        onClose={() => setLookupOpen(false)}
        verses={verses}
        concordance={concordance}
        onSelectVerse={(v) => {
          setSelectedSetId('');
          generateRandomPrompt({ forcedVerse: v });
          setShowQuizmaster(true);
        }}
      />

      {/* Saved Matches & MVP Leaderboard Modal */}
      <MatchHistoryPanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        matches={matchesList}
        activeMatchId={match?.id}
        onOpenMatch={handleOpenSavedMatch}
        onDeleteMatch={handleDeleteSavedMatch}
      />
    </div>
  );
}
