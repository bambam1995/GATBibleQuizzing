import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  Zap,
  Undo2,
  Download,
  Timer,
  RotateCcw,
  Award,
  ShieldAlert,
  AlertOctagon,
  Shuffle,
  Plus,
  ClipboardList,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Printer,
  Trophy,
  Check,
  Search,
  Save,
  Hand
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth, formatVerseRef } from '../utils/api';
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

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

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

  const [verses, setVerses] = useState([]);
  const [concordance, setConcordance] = useState(null);
  const [uniqueBeginnings, setUniqueBeginnings] = useState(null);
  const [matchesList, setMatchesList] = useState([]);
  const [match, setMatch] = useState(null);
  const [currentPrompt, setCurrentPrompt] = useState(null);
  const [showPromptAnswer, setShowPromptAnswer] = useState(true);
  const usedVerseIdsRef = useRef(new Set());

  // Mode toggles
  const [showQuizmaster, setShowQuizmaster] = useState(true);
  const [showLog, setShowLog] = useState(false);
  const [showBenchByTeam, setShowBenchByTeam] = useState({ red: false, blue: false });

  // Drawers / Modals
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupSeed, setLookupSeed] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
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
    return first ? String(first).toLowerCase() : 'beginner';
  });
  const [redName, setRedName] = useState('Red Team');
  const [blueName, setBlueName] = useState('Blue Team');
  const [verseScope, setVerseScope] = useState(() => (activeDivisions || [])[0] || 'Beginner');

  // Active question state + per-seat interruption toggle (`I` button)
  const [questionType, setQuestionType] = useState('Auto');
  const [questionPoints, setQuestionPoints] = useState(10);
  const [interruptedSeat, setInterruptedSeat] = useState(null); // null | { team: 'red'|'blue', seat: number }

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
    }
  }, [verses, concordance, uniqueBeginnings, verseScope, match?.current_question, questionPoints, questionType]);

  useEffect(() => {
    const scopeParam = encodeURIComponent(verseScope);
    Promise.all([
      apiFetch(`/api/verses?division=${scopeParam}`),
      apiFetch(`/api/concordance?division=${scopeParam}`).catch(() => null),
      apiFetch(`/api/unique-beginnings?division=${scopeParam}`).catch(() => null),
      refreshMatchesList()
    ]).then(([vList, conc, ub, mList]) => {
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
        setShuffledSetQuestions(Array.isArray(full?.questions) ? shuffleArray(full.questions) : []);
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

  // Auto-default UPCI point tier & fresh randomized prompt whenever question advances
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
        if (prev <= 1) { setJumpRunning(false); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [jumpRunning]);

  useEffect(() => {
    if (!answerRunning) return;
    const id = setInterval(() => {
      setAnswerClock((prev) => {
        if (prev <= 1) { setAnswerRunning(false); return 0; }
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
      setInterruptedSeat(null);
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
      setInterruptedSeat(null);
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
        title: 'Match Saved & Completed!',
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
        body: useSubTimeout ? 'Used Substitution Timeout (no conferring).' : 'Free substitution recorded.'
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

    const teamKey = extra.team !== undefined ? extra.team : null;
    const seatNum = extra.seat !== undefined ? extra.seat : null;
    const isCoachFoul = Boolean(extra.is_coach_foul);
    const seatObj = !isCoachFoul && teamKey && seatNum ? (match.roster?.[teamKey] || []).find((s) => s.seat === seatNum) : null;

    try {
      const res = await apiFetch(`/api/matches/${match.id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          team: teamKey,
          seat: isCoachFoul ? null : seatNum,
          quizzer_id: isCoachFoul ? null : (seatObj?.quizzer_id || null),
          quizzer_name: isCoachFoul ? null : (seatObj?.name || null),
          verse_id: currentPrompt?.verseId || null,
          result,
          foul_type: extra.foul_type || null,
          question_type: result.startsWith('reread')
            ? 'Reread'
            : activeSetQ?.type || currentPrompt?.officialType || questionType,
          question_points: extra.question_points || questionPoints,
          response_time_sec: elapsedSec,
          interrupted: Boolean(extra.interrupted),
          is_coach_foul: isCoachFoul,
          notes: extra.notes || ''
        })
      });

      setMatch(res.match);
      refreshMatchesList();

      if (res.autoFoul) {
        addToast({ type: 'warning', title: '5th Withdrawn Contest = -5 Foul!', body: 'Automatic foul penalty applied per 2027 UPCI rules.' });
      } else if (result === 'contest_denied') {
        addToast({ type: 'warning', title: 'Contest Denied (D)', body: `${teamKey === 'red' ? match.red_team_name : match.blue_team_name} logged denied contest.` });
      } else if (result === 'contest_withdrawn') {
        addToast({ type: 'info', title: 'Contest Withdrawn (W)', body: '3rd & 4th withdrawals count as denied; 5th draws -5 foul.' });
      } else if (result === 'contest_granted') {
        addToast({ type: 'success', title: 'Contest Granted (G)', body: 'Ruling reversed — no penalty.' });
      }

      if (['correct', 'error', 'reread_correct', 'reread_error', 'reread_no_response', 'reread_opposing_foul', 'no_jump'].includes(result)) {
        setInterruptedSeat(null);
      }

      if (
        activeSetQuestions.length > 0 &&
        ['correct', 'reread_correct', 'reread_error', 'reread_no_response', 'reread_opposing_foul', 'no_jump'].includes(result)
      ) {
        setSetQIdx((i) => (i + 1) % activeSetQuestions.length);
        setShowSetAnswer(false);
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Action Failed', body: err.message });
    }
  };

  const handleSeatAction = (teamKey, seatNum, action) => {
    const isRereadForTeam = pendingRereadTeam === teamKey;
    const isRereadForOther = pendingRereadTeam && pendingRereadTeam !== teamKey;
    const isInt = interruptedSeat?.team === teamKey && interruptedSeat?.seat === seatNum;

    if (action === 'I') {
      setInterruptedSeat((prev) =>
        prev?.team === teamKey && prev?.seat === seatNum ? null : { team: teamKey, seat: seatNum }
      );
      return;
    }

    if (action === 'C') {
      if (isRereadForTeam) {
        recordEvent('reread_correct', { team: teamKey, seat: seatNum, question_points: rereadPts, notes: 'Reread Correct' });
      } else {
        recordEvent('correct', { team: teamKey, seat: seatNum, interrupted: isInt, question_points: questionPoints, notes: isInt ? 'Interrupted Correct' : '' });
      }
      return;
    }

    if (action === 'E') {
      if (isRereadForTeam) {
        recordEvent('reread_error', { team: teamKey, seat: seatNum, question_points: rereadPts, notes: 'Reread Error' });
      } else {
        recordEvent('error', { team: teamKey, seat: seatNum, interrupted: isInt, question_points: questionPoints, notes: isInt ? 'Interrupted Error' : '' });
      }
      return;
    }

    if (action === 'F') {
      if (isRereadForTeam) {
        recordEvent('reread_opposing_foul', { team: teamKey, seat: seatNum, notes: 'Opposing team jumped during reread' });
      } else if (isRereadForOther) {
        recordEvent('reread_erring_foul', { team: teamKey, seat: seatNum, notes: 'Erring team jumped during reread' });
      } else {
        recordEvent('foul', { team: teamKey, seat: seatNum, is_coach_foul: false, foul_type: 'Individual Seat Foul', notes: 'Seat Foul (-5)' });
      }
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
    recordEvent('timeout', { team: teamKey, seat: null, notes: `${dur}s Timeout` });
  };

  const handleUndo = async () => {
    if (!match) return;
    try {
      const res = await apiFetch(`/api/matches/${match.id}/undo`, { method: 'POST' });
      setMatch(res.match);
      setInterruptedSeat(null);
      await refreshMatchesList();
      addToast({ type: 'info', title: 'Undid Last Action', body: 'Scoreboard, roster, contests, and question restored.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Undo Failed', body: err.message });
    }
  };

  const handleStartClocks = (mode) => {
    if (mode === 'answer') {
      setJumpRunning(false);
      setAnswerClock(rules.answer_timer_sec || 30);
      setAnswerRunning(true);
      answerStartRef.current = Date.now();
    } else if (mode === 'jump') {
      setAnswerRunning(false);
      setJumpClock(rules.jump_timer_sec || 5);
      setJumpRunning(true);
    } else {
      setJumpRunning(false);
      setAnswerRunning(false);
      setJumpClock(rules.jump_timer_sec || 5);
      setAnswerClock(rules.answer_timer_sec || 30);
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
  const senior = match ? isSeniorMatch(match) : false;

  const teamOutNeedsSub = (side) =>
    (match?.roster?.[side] || []).some(
      (s) => s.seat <= 3 && (s.quizzed_out || s.errored_out || s.fouled_out)
    ) && (match?.roster?.[side] || []).some((s) => s.seat >= 4 && !s.quizzed_out && !s.errored_out && !s.fouled_out);

  return (
    <div className="space-y-3">
      {/* Match Setup & Mode Bar */}
      <div className="print:hidden rounded-2xl bg-[#111827] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="bg-[#0b0f19] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white"
          >
            {SUB_DIVISIONS.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
          <input
            value={redName}
            onChange={(e) => setRedName(e.target.value)}
            className="w-24 sm:w-28 bg-[#0b0f19] border border-rose-500/40 rounded-xl px-2.5 py-1.5 text-xs text-rose-200 font-semibold"
            placeholder="Red Team"
          />
          <input
            value={blueName}
            onChange={(e) => setBlueName(e.target.value)}
            className="w-24 sm:w-28 bg-[#0b0f19] border border-sky-500/40 rounded-xl px-2.5 py-1.5 text-xs text-sky-200 font-semibold"
            placeholder="Blue Team"
          />
          <button
            type="button"
            onClick={handleStartNewMatch}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> New
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {match && (
            <button
              type="button"
              onClick={() => setShowQuizmaster((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border ${
                showQuizmaster
                  ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              {showQuizmaster ? 'QM On' : 'QM Off'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300"
          >
            <History className="w-3.5 h-3.5" /> ({matchesList.length})
          </button>
          {match && (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Print Official Scoresheet"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=csv`)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold"
              >
                <Download className="w-3 h-3" /> CSV
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=json`)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold"
              >
                <Download className="w-3 h-3" /> JSON
              </button>
            </>
          )}
        </div>
      </div>

      {!match ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center space-y-3">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h3 className="text-lg font-extrabold text-white">Tournament Scoresheet Ready</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Select your UPCI division above and start a match with 1-tap <strong>I / C / E / F</strong> scoring, 5-quizzer rosters, 2027 contests, and randomized official tournament prompts.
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
          {/* BQScore Compact Action Ribbon */}
          <div className="print:hidden rounded-2xl bg-[#0f172a] border border-slate-700/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Q# + Point Tiers + Lock Badge */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1.5 rounded-xl bg-indigo-600/30 border border-indigo-400/50 text-white text-sm font-black tabular-nums">
                {qInfo.isOvertime ? `OT${match.current_question}` : `Q${match.current_question}`}
                <span className="text-[10px] font-semibold text-indigo-200 ml-1">
                  /{rules.question_count || (senior ? 20 : 15)}
                </span>
              </span>
              {[10, 20, 30].map((pts) => (
                <button
                  key={pts}
                  type="button"
                  onClick={() => setQuestionPoints(pts)}
                  className={`px-2 py-1.5 rounded-lg text-xs font-black border transition ${
                    questionPoints === pts
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {pts}
                </button>
              ))}
              {lockStatus.isLocked && (
                <span className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-black inline-flex items-center gap-1">
                  <Trophy className="w-3 h-3" /> LOCKED
                </span>
              )}
              {!qInfo.isOvertime && !lockStatus.isLocked && match.status !== 'completed' && (
                <span className="hidden xl:inline text-[11px] text-slate-400 font-semibold ml-1">
                  {lockStatus.questionsRemaining}Q left • {lockStatus.basePointsRemaining}p
                </span>
              )}
            </div>

            {/* Clocks + Reset + NR */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleStartClocks('answer')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-black border inline-flex items-center gap-1 tabular-nums transition ${
                  answerRunning
                    ? answerClock <= 5
                      ? 'bg-rose-600 border-rose-300 text-white animate-pulse'
                      : 'bg-amber-500 border-amber-300 text-slate-950'
                    : 'bg-slate-900 hover:bg-amber-500/20 border-amber-500/40 text-amber-300'
                }`}
                title="Start 30s Answer Clock (JUMP)"
              >
                <Zap className="w-3.5 h-3.5 fill-current" /> {answerClock}s
              </button>
              <button
                type="button"
                onClick={() => handleStartClocks('jump')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-black border tabular-nums transition ${
                  jumpRunning
                    ? 'bg-sky-500 border-sky-300 text-slate-950'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-sky-300'
                }`}
                title="Start 5s Jump Clock"
              >
                {jumpClock}s
              </button>
              <button
                type="button"
                onClick={() => handleStartClocks('reset')}
                className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                title="Reset Clocks"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  recordEvent(pendingRereadTeam ? 'reread_no_response' : 'no_jump', {
                    team: pendingRereadTeam || null,
                    seat: null,
                    notes: pendingRereadTeam ? 'Reread no response' : 'No response / No jump'
                  })
                }
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-black text-white"
                title="No Response / No Jump (advance to next question)"
              >
                NR
              </button>
            </div>

            {/* Search + Undo + Save/Finish */}
            <div className="flex items-center gap-1.5 flex-1 sm:flex-none justify-end min-w-[180px]">
              <button
                type="button"
                onClick={() => {
                  setLookupSeed('');
                  setLookupOpen(true);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0b0f19] hover:border-indigo-400 border border-slate-700 text-xs text-slate-400 hover:text-white flex-1 sm:w-36"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Search</span>
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!match.events?.length}
                className="p-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/40 text-amber-300"
                title="Undo Last Action"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleCompleteMatch}
                disabled={match.status === 'completed'}
                className="p-1.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 disabled:opacity-40 border border-emerald-500/45 text-emerald-200"
                title={match.status === 'completed' ? 'Match Completed' : 'Save & Finish Match'}
              >
                {match.status === 'completed' ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Active Timeout Banner */}
          {timeoutClock > 0 && (
            <div className="print:hidden rounded-xl bg-amber-500/20 border border-amber-500/50 px-3.5 py-2 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-bold text-amber-200">
                <Timer className="w-4 h-4 animate-spin" />
                Timeout ({timeoutTeam}): {timeoutClock}s
              </span>
              <button
                type="button"
                onClick={() => setTimeoutClock(0)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px]"
              >
                End
              </button>
            </div>
          )}

          {/* Active Reread Alert Banner */}
          {pendingRereadTeam && (
            <div className="print:hidden rounded-xl bg-sky-500/15 border border-sky-400/60 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black text-sky-200">
                ⚡ REREAD ({rereadPts} pts) → Tap C / E / F on{' '}
                {pendingRereadTeam === 'red' ? match.red_team_name : match.blue_team_name} (or NR to skip)
              </span>
              <span className="text-[11px] text-sky-300/90">Uninterrupted full-value reread</span>
            </div>
          )}

          {/* BQSCORE SIDE-BY-SIDE INLINE SCORING PANELS (Red | Blue) */}
          <div className="print:hidden grid grid-cols-1 lg:grid-cols-2 gap-3">
            {[
              {
                key: 'red',
                prefix: 'R',
                name: match.red_team_name,
                score: match.red_score,
                errors: match.red_errors,
                fouls: match.red_fouls,
                timeouts: match.red_timeouts_left,
                subTo: meta.red_sub_to_left ?? 1,
                onTime: meta.red_on_time,
                denied: meta.red_denied_contests || 0,
                withdrawn: meta.red_withdrawn_contests || 0,
                panelCls: 'bg-rose-950/35 border-rose-500/45',
                headerCls: 'border-rose-500/30',
                titleCls: 'text-rose-200',
                seatBadgeCls: 'bg-rose-500/25 border-rose-400/40 text-rose-100'
              },
              {
                key: 'blue',
                prefix: 'B',
                name: match.blue_team_name,
                score: match.blue_score,
                errors: match.blue_errors,
                fouls: match.blue_fouls,
                timeouts: match.blue_timeouts_left,
                subTo: meta.blue_sub_to_left ?? 1,
                onTime: meta.blue_on_time,
                denied: meta.blue_denied_contests || 0,
                withdrawn: meta.blue_withdrawn_contests || 0,
                panelCls: 'bg-sky-950/35 border-sky-500/45',
                headerCls: 'border-sky-500/30',
                titleCls: 'text-sky-200',
                seatBadgeCls: 'bg-sky-500/25 border-sky-400/40 text-sky-100'
              }
            ].map((t) => {
              const sideSlots = match.roster?.[t.key] || [];
              const activeSeats = sideSlots.filter((s) => s.seat <= 3);
              const benchSeats = sideSlots.filter((s) => s.seat >= 4);
              const needsSub = teamOutNeedsSub(t.key);

              return (
                <div key={t.key} className={`rounded-2xl border ${t.panelCls} overflow-hidden shadow-xl`}>
                  {/* Team Header */}
                  <div className={`px-3 py-2 border-b ${t.headerCls} flex items-center justify-between gap-2`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-black uppercase tracking-wide truncate ${t.titleCls}`}>
                          {t.name}
                        </span>
                        <button
                          type="button"
                          disabled={t.onTime}
                          onClick={() => recordEvent('on_time', { team: t.key, seat: null, notes: 'On-Time Reporting Bonus' })}
                          className="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-45 border border-emerald-500/35 text-[10px] font-bold text-emerald-200 shrink-0"
                        >
                          {t.onTime ? '+10 ✓' : '+10 OT'}
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-300/80 font-semibold mt-0.5">
                        E:{t.errors} • F:{t.fouls} • D:{t.denied}/2 • W:{t.withdrawn}/4
                      </div>
                    </div>
                    <div className="text-3xl sm:text-4xl font-black text-white tabular-nums leading-none">
                      {t.score}
                    </div>
                  </div>

                  {needsSub && (
                    <div className="bg-amber-500/20 border-b border-amber-500/40 px-3 py-1 text-[10px] font-bold text-amber-200">
                      ⚠️ Seat Out — tap <strong>✋</strong> below for a free sub!
                    </div>
                  )}

                  {/* 3 Inline Scoring Rows: [Quizzer ▾] [R1/B1] [I] [C] [E] [F] */}
                  <div className="p-2.5 space-y-2">
                    {activeSeats.map((s) => {
                      const isInt = interruptedSeat?.team === t.key && interruptedSeat?.seat === s.seat;
                      const isOut = s.quizzed_out || s.errored_out || s.fouled_out;
                      return (
                        <div
                          key={s.seat}
                          className={`grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto_auto] items-center gap-1.5 rounded-xl p-1.5 border ${
                            isInt
                              ? 'bg-amber-500/15 border-amber-400/60'
                              : isOut
                              ? 'bg-slate-950/60 border-amber-500/30'
                              : 'bg-[#0b0f19]/75 border-slate-800'
                          }`}
                        >
                          {/* Quizzer Dropdown + mini stats */}
                          <div className="min-w-0 pr-1">
                            <div className="flex items-center gap-1">
                              <select
                                value={s.quizzer_id || ''}
                                onChange={(e) => handleAssignSeatQuizzer(t.key, s.seat, e.target.value)}
                                className="w-full min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400"
                              >
                                <option value="" className="bg-slate-900">
                                  Q{s.seat} ({s.name.split(' ')[0]})
                                </option>
                                {quizzers.map((q) => (
                                  <option key={q.id} value={q.id} className="bg-slate-900">
                                    {q.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex items-center gap-1.5 px-1 mt-0.5 text-[10px] font-bold">
                              {s.is_captain && <span className="text-amber-300">C</span>}
                              <span className="text-emerald-400">{s.correct}✓</span>
                              <span className="text-rose-400">{s.errors}✗</span>
                              <span className="text-amber-400">{s.fouls}F</span>
                              <span className="text-slate-300 tabular-nums">{s.points}p</span>
                              {s.quizzed_out && <span className="text-emerald-300">QO</span>}
                              {s.errored_out && <span className="text-rose-300">EO</span>}
                              {s.fouled_out && <span className="text-amber-300">FO</span>}
                            </div>
                          </div>

                          {/* Seat Tag (R1/R2/R3 or B1/B2/B3) */}
                          <span
                            className={`h-9 min-w-[34px] px-1.5 rounded-lg border flex items-center justify-center text-xs font-black ${t.seatBadgeCls}`}
                            title={s.is_captain ? `Seat #${s.seat} (Captain)` : `Seat #${s.seat}`}
                          >
                            {t.prefix}{s.seat}
                          </span>

                          {/* I = Interruption */}
                          <button
                            type="button"
                            onClick={() => handleSeatAction(t.key, s.seat, 'I')}
                            className={`h-9 w-9 sm:w-10 rounded-lg border text-xs font-black transition active:scale-95 ${
                              isInt
                                ? 'bg-amber-400 border-amber-200 text-slate-950 ring-2 ring-amber-300/60'
                                : 'bg-slate-800 hover:bg-amber-500/25 border-slate-600 text-amber-200'
                            }`}
                            title="Interruption (toggle before tapping C or E)"
                          >
                            I
                          </button>

                          {/* C = Correct */}
                          <button
                            type="button"
                            onClick={() => handleSeatAction(t.key, s.seat, 'C')}
                            className="h-9 w-9 sm:w-10 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 active:scale-95 border border-emerald-400/60 text-white text-xs font-black transition"
                            title={`Correct (+${pendingRereadTeam === t.key ? rereadPts : questionPoints})`}
                          >
                            C
                          </button>

                          {/* E = Error */}
                          <button
                            type="button"
                            onClick={() => handleSeatAction(t.key, s.seat, 'E')}
                            className="h-9 w-9 sm:w-10 rounded-lg bg-rose-600/85 hover:bg-rose-500 active:scale-95 border border-rose-400/60 text-white text-xs font-black transition"
                            title={`Error (-${Math.round((pendingRereadTeam === t.key ? rereadPts : questionPoints) / 2)})`}
                          >
                            E
                          </button>

                          {/* F = Individual Foul */}
                          <button
                            type="button"
                            onClick={() => handleSeatAction(t.key, s.seat, 'F')}
                            className="h-9 w-9 sm:w-10 rounded-lg bg-amber-600/80 hover:bg-amber-500 active:scale-95 border border-amber-400/60 text-white text-xs font-black transition"
                            title="Individual Seat Foul (-5)"
                          >
                            F
                          </button>
                        </div>
                      );
                    })}

                    {/* BQScore Team Footer Row: [T/O] [✋] [W] [D] [G] [F] */}
                    <div className="grid grid-cols-6 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleTimeout(t.key)}
                        className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-black text-slate-100 flex flex-col items-center justify-center leading-none"
                        title={`Official 60s Timeout (${t.timeouts} left)`}
                      >
                        <span>T/O</span>
                        <span className="text-[9px] text-sky-300 font-bold">{t.timeouts}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSubModal({ team: t.key, activeSeat: 1 })}
                        className={`h-9 rounded-lg border text-[11px] font-black flex flex-col items-center justify-center leading-none ${
                          needsSub
                            ? 'bg-amber-500/30 border-amber-400 text-amber-100 animate-pulse'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-100'
                        }`}
                        title={`Substitution (Sub TO left: ${t.subTo})`}
                      >
                        <Hand className="w-3.5 h-3.5" />
                        <span className="text-[9px] text-amber-300 font-bold">{t.subTo}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => recordEvent('contest_withdrawn', { team: t.key, seat: null, notes: 'Contest Withdrawn' })}
                        className={`h-9 rounded-lg border text-[11px] font-black flex flex-col items-center justify-center leading-none ${
                          t.withdrawn >= 3
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-100'
                        }`}
                        title="Contest Withdrawn (3rd & 4th count as Denied; 5th = -5 Foul)"
                      >
                        <span>W</span>
                        <span className="text-[9px] text-slate-400 font-bold">{t.withdrawn}/4</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => recordEvent('contest_denied', { team: t.key, seat: null, notes: 'Contest Denied' })}
                        className={`h-9 rounded-lg border text-[11px] font-black flex flex-col items-center justify-center leading-none ${
                          t.denied >= 2
                            ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-rose-200'
                        }`}
                        title="Contest Denied (Max 2 per match)"
                      >
                        <span>D</span>
                        <span className="text-[9px] text-slate-400 font-bold">{t.denied}/2</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => recordEvent('contest_granted', { team: t.key, seat: null, notes: 'Contest Granted' })}
                        className="h-9 rounded-lg bg-slate-800 hover:bg-emerald-600/30 border border-slate-600 text-[11px] font-black text-emerald-300 flex items-center justify-center"
                        title="Contest Granted / Reversed (No Penalty)"
                      >
                        G
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          recordEvent('foul', {
                            team: t.key,
                            seat: null,
                            is_coach_foul: true,
                            foul_type: 'Coach / Team Foul',
                            notes: 'Coach Foul (-5)'
                          })
                        }
                        className="h-9 rounded-lg bg-slate-800 hover:bg-amber-600/35 border border-slate-600 text-[11px] font-black text-amber-300 flex flex-col items-center justify-center leading-none"
                        title="Coach / Team Foul (-5, no seat foul-out)"
                      >
                        <span>F</span>
                        <span className="text-[8px] text-amber-400/90 font-bold">COACH</span>
                      </button>
                    </div>

                    {/* Collapsible Bench Roster (#4 & #5) */}
                    <button
                      type="button"
                      onClick={() => setShowBenchByTeam((p) => ({ ...p, [t.key]: !p[t.key] }))}
                      className="w-full flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-white pt-0.5 px-1"
                    >
                      <span>Bench Subs (#4 &amp; #5)</span>
                      {showBenchByTeam[t.key] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    {showBenchByTeam[t.key] && (
                      <div className="space-y-1">
                        {benchSeats.map((b) => (
                          <div key={b.seat} className="rounded-lg px-2 py-1.5 bg-[#0b0f19]/80 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10px] font-mono text-slate-500">B{b.seat - 3}</span>
                              <select
                                value={b.quizzer_id || ''}
                                onChange={(e) => handleAssignSeatQuizzer(t.key, b.seat, e.target.value)}
                                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none truncate"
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
                            <span className="text-[10px] text-slate-400 font-bold shrink-0">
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

          {/* Quick Key Legend */}
          <div className="print:hidden text-[11px] text-slate-400 px-1 flex flex-wrap gap-x-3 gap-y-1">
            <span><strong className="text-amber-300">I</strong> = Interruption</span>
            <span><strong className="text-emerald-300">C</strong> = Correct</span>
            <span><strong className="text-rose-300">E</strong> = Error</span>
            <span><strong className="text-amber-300">F</strong> = Foul</span>
            <span><strong className="text-slate-200">NR</strong> = No Response</span>
            <span><strong className="text-sky-300">T/O</strong> = Timeout</span>
            <span><strong className="text-slate-200">✋</strong> = Sub</span>
            <span><strong className="text-slate-200">W / D / G</strong> = Contest Withdrawn / Denied / Granted</span>
          </div>

          {/* Collapsible Randomized Official Quizmaster Prompt Panel */}
          {showQuizmaster && (
            <div className="print:hidden rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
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
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-300 max-w-[180px]"
                    >
                      <option value="">Official Pool…</option>
                      {questionSets.map((qs) => (
                        <option key={qs.id} value={qs.id}>
                          Set: {qs.title} ({qs.question_count}Q)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={questionType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setQuestionType(nextType);
                      if (!selectedSetId && verses.length > 0) {
                        generateRandomPrompt({ preferredType: nextType });
                      }
                    }}
                    className="bg-[#0b0f19] border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-indigo-200"
                  >
                    {QUESTION_TYPES.filter((qt) => !(verseScope === 'Beginner' && qt === 'Cross Reference')).map((qt) => (
                      <option key={qt} value={qt}>
                        {qt === 'Auto' ? 'Random Official Mix' : qt}
                      </option>
                    ))}
                  </select>

                  {activeSetQ ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShuffledSetQuestions((prev) => shuffleArray(prev));
                          setSetQIdx(0);
                          setShowSetAnswer(false);
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 inline-flex items-center gap-1"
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
                      <span className="text-[11px] font-bold text-slate-300">{setQIdx + 1}/{activeSetQuestions.length}</span>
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
                      className="px-2.5 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-[11px] font-extrabold text-indigo-200 inline-flex items-center gap-1"
                    >
                      <Shuffle className="w-3 h-3" /> New Random Q
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5">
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
                      {activeSetQ.reference && <span className="text-[11px] text-slate-400">{activeSetQ.reference}</span>}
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
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPromptAnswer((v) => !v)}
                        className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1"
                      >
                        {showPromptAnswer ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {showPromptAnswer ? 'Hide Answer Key' : 'Show Answer Key'}
                      </button>
                      <span className="text-[11px] text-slate-400 font-semibold">{formatVerseRef(currentPrompt.reference, currentPrompt.verseNumber)}</span>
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
                  <div className="text-xs text-slate-500">No verses loaded for {verseScope}.</div>
                )}
              </div>
            </div>
          )}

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
              <div className="border-t border-slate-800 divide-y divide-slate-800/70 max-h-64 overflow-y-auto">
                {(match.events || []).length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">No events logged yet.</div>
                ) : (
                  match.events.map((ev) => (
                    <div key={ev.id} className="px-4 py-2 flex items-center justify-between gap-3 text-xs">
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
                      <span className={`font-black tabular-nums shrink-0 ${ev.points_delta > 0 ? 'text-emerald-400' : ev.points_delta < 0 ? 'text-rose-400' : 'text-slate-500'}`}>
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

      {/* Quick Substitution Modal (opened by ✋ button) */}
      {subModal && match && (() => {
        const sideList = match.roster?.[subModal.team] || [];
        const activeSlots = sideList.filter((s) => s.seat <= 3);
        const benchSlots = sideList.filter((s) => s.seat >= 4);
        const chosenActive = activeSlots.find((s) => s.seat === subModal.activeSeat) || activeSlots[0];
        const isFreeOutSub = Boolean(chosenActive?.quizzed_out || chosenActive?.errored_out || chosenActive?.fouled_out);
        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 p-5 space-y-4">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Hand className="w-4 h-4 text-amber-400" />
                Substitute — {subModal.team === 'red' ? match.red_team_name : match.blue_team_name}
              </h3>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Seat Going Out</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {activeSlots.map((a) => (
                    <button
                      key={a.seat}
                      type="button"
                      onClick={() => setSubModal({ ...subModal, activeSeat: a.seat })}
                      className={`p-2 rounded-xl border text-left text-[11px] font-bold ${
                        subModal.activeSeat === a.seat
                          ? 'bg-indigo-600/30 border-indigo-400 text-white'
                          : 'bg-[#0b0f19] border-slate-800 text-slate-300'
                      }`}
                    >
                      <div>#{a.seat} {a.is_captain ? '(C)' : ''}</div>
                      <div className="truncate font-normal text-[10px] opacity-80">{a.name}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Bench Player Coming In</div>
                {benchSlots.map((b) => (
                  <div key={b.seat} className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 flex items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-white">{b.name}</div>
                      <div className="text-[10px] text-slate-400">B{b.seat - 3} • {b.correct}✓ {b.errors}✗ {b.fouls}F • {b.points}p</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSubstitute(subModal.team, chosenActive.seat, b.seat, false)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white"
                      >
                        Free Sub
                      </button>
                      {!isFreeOutSub && (
                        <button
                          type="button"
                          onClick={() => handleSubstitute(subModal.team, chosenActive.seat, b.seat, true)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[11px] font-bold text-slate-950"
                        >
                          Sub TO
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
        initialQuery={lookupSeed}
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
