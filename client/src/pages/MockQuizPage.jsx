import React, { useEffect, useState, useRef } from 'react';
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
  Eye,
  EyeOff
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth, MASTERY_META } from '../utils/api';

const QUESTION_TYPES = ['Quote', 'Question', 'According-To', 'Completion', 'Bonus/Rebound'];
const FOUL_TYPES = [
  'Jump Foul / Anticipation',
  'Mouthing / Talking',
  'Out of Seat',
  'Interference'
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
  const quizzers = users.filter((u) => u.role === 'quizzer');

  const [presets, setPresets] = useState([]);
  const [verses, setVerses] = useState([]);
  const [match, setMatch] = useState(null);

  // Uploaded Question Set integration
  const [questionSets, setQuestionSets] = useState([]);
  const [selectedSetId, setSelectedSetId] = useState('');
  const [activeSet, setActiveSet] = useState(null);
  const [setQIdx, setSetQIdx] = useState(0);
  const [showSetAnswer, setShowSetAnswer] = useState(false);

  // Setup controls (UPCI: Junior vs Senior only)
  const [division, setDivision] = useState(() => {
    const hasSenior = activeDivisions?.some((d) => d === 'Experienced' || d === 'Senior' || d === 'Intermediate');
    const hasJunior = activeDivisions?.some((d) => d === 'Junior' || d === 'Beginner');
    return hasSenior && !hasJunior ? 'senior' : 'junior';
  });
  const [redName, setRedName] = useState('Red Team');
  const [blueName, setBlueName] = useState('Blue Team');
  const [verseScope, setVerseScope] = useState('All');

  // Active question & seat selection
  const [selectedVerseId, setSelectedVerseId] = useState('');
  const [questionType, setQuestionType] = useState('Quote');
  const [questionPoints, setQuestionPoints] = useState(20);
  const [selectedTeam, setSelectedTeam] = useState('red');
  const [selectedSeat, setSelectedSeat] = useState(1);

  // Rebound banner state
  const [reboundTeam, setReboundTeam] = useState(null);

  // Timers
  const [jumpClock, setJumpClock] = useState(5);
  const [jumpRunning, setJumpRunning] = useState(false);
  const [answerClock, setAnswerClock] = useState(30);
  const [answerRunning, setAnswerRunning] = useState(false);
  const [timeoutClock, setTimeoutClock] = useState(0);
  const [timeoutTeam, setTimeoutTeam] = useState(null);

  // Foul modal
  const [showFoulModal, setShowFoulModal] = useState(false);
  const [foulType, setFoulType] = useState(FOUL_TYPES[0]);

  const answerStartRef = useRef(null);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/division-presets'),
      apiFetch(`/api/verses?division=${encodeURIComponent(verseScope)}`),
      apiFetch('/api/matches')
    ]).then(([pList, vList, mList]) => {
      setPresets(pList);
      setVerses(vList);
      if (vList.length > 0 && !vList.some((v) => String(v.id) === String(selectedVerseId))) {
        setSelectedVerseId(String(vList[0].id));
      }
      if (mList.length > 0 && !match) {
        apiFetch(`/api/matches/${mList[0].id}`).then((loaded) => {
          setMatch(loaded);
          const isSen = String(loaded?.division || '').toLowerCase().includes('senior');
          setVerseScope(isSen ? 'Experienced' : 'Junior');
        });
      }
    });
  }, [versesVersion, verseScope]);

  // Load uploaded question sets metadata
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

  // Honor Run in Mock Quiz preset from Question Sets page
  useEffect(() => {
    if (mockQuizQuestionSetId) {
      setSelectedSetId(String(mockQuizQuestionSetId));
      clearMockQuizQuestionSetId();
    }
  }, [mockQuizQuestionSetId, clearMockQuizQuestionSetId]);

  // Fetch full parsed questions when a set is chosen
  useEffect(() => {
    if (!selectedSetId) {
      setActiveSet(null);
      setSetQIdx(0);
      setShowSetAnswer(false);
      return;
    }
    apiFetch(`/api/question-sets/${selectedSetId}`)
      .then((full) => {
        setActiveSet(full);
        setSetQIdx(0);
        setShowSetAnswer(false);
      })
      .catch(() => {
        setActiveSet(null);
      });
  }, [selectedSetId]);

  const activeSetQuestions = Array.isArray(activeSet?.questions) ? activeSet.questions : [];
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
  // Junior (15Q): Q1-6=10pt, Q7-12=20pt, Q13-15=30pt, OT 16+=20pt
  // Senior (20Q): Q1-8=10pt, Q9-17=20pt, Q18-20=30pt, OT Q21-28=20pt, Q29+=10pt
  useEffect(() => {
    if (!match) return;
    const isSen = String(match.division || '').toLowerCase().includes('senior');
    const q = Number(match.current_question || 1);
    if (isSen) {
      if (q <= 8) setQuestionPoints(10);
      else if (q <= 17) setQuestionPoints(20);
      else if (q <= 20) setQuestionPoints(30);
      else if (q <= 28) setQuestionPoints(20);
      else setQuestionPoints(10);
    } else {
      if (q <= 6) setQuestionPoints(10);
      else if (q <= 12) setQuestionPoints(20);
      else if (q <= 15) setQuestionPoints(30);
      else setQuestionPoints(20);
    }
  }, [match?.id, match?.current_question, match?.division]);

  // 5-second jump clock countdown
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

  // 30-second answer clock countdown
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

  // 60-second timeout clock countdown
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
      setReboundTeam(null);
      setAnswerClock(created.rules?.answer_timer_sec || 30);
      setJumpClock(created.rules?.jump_timer_sec || 5);
      setVerseScope(String(created.division || '').toLowerCase().includes('senior') ? 'Experienced' : 'Junior');
      addToast({ type: 'success', title: 'New Match Started', body: `${created.division} (${created.rules.question_count} Questions)` });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', body: err.message });
    }
  };

  const handleJumpBuzzer = () => {
    const ansSec = match?.rules?.answer_timer_sec || 30;
    setJumpRunning(false);
    setAnswerClock(ansSec);
    setAnswerRunning(true);
    answerStartRef.current = Date.now();
  };

  const handleStartJumpClock = () => {
    const jSec = match?.rules?.jump_timer_sec || 5;
    setJumpClock(jSec);
    setJumpRunning(true);
    setAnswerRunning(false);
  };

  const pickRandomVerse = () => {
    if (verses.length === 0) return;
    const rnd = verses[Math.floor(Math.random() * verses.length)];
    setSelectedVerseId(String(rnd.id));
  };

  const activeVerse = verses.find((v) => String(v.id) === String(selectedVerseId)) || verses[0];

  const handleAssignSeatQuizzer = async (teamKey, seatNum, quizzerIdStr) => {
    if (!match) return;
    const nextRoster = JSON.parse(JSON.stringify(match.roster));
    const seatObj = nextRoster[teamKey].find((s) => s.seat === seatNum);
    if (!seatObj) return;
    if (!quizzerIdStr) {
      seatObj.quizzer_id = null;
      seatObj.name = `${teamKey === 'red' ? 'Red' : 'Blue'} Seat ${seatNum}`;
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

  const recordEvent = async (result, extra = {}) => {
    if (!match) return;
    setAnswerRunning(false);
    setJumpRunning(false);

    const elapsedSec = answerStartRef.current
      ? Math.max(1, Math.round((Date.now() - answerStartRef.current) / 1000))
      : null;
    answerStartRef.current = null;

    const teamKey = extra.team || selectedTeam;
    const seatNum = extra.seat !== undefined ? extra.seat : selectedSeat;
    const seatObj = (match.roster?.[teamKey] || []).find((s) => s.seat === seatNum);

    try {
      const res = await apiFetch(`/api/matches/${match.id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          team: teamKey,
          seat: seatNum,
          quizzer_id: seatObj?.quizzer_id || null,
          quizzer_name: seatObj?.name || null,
          verse_id: activeVerse?.id || null,
          result,
          foul_type: extra.foul_type || null,
          question_type: reboundTeam ? 'Bonus/Rebound' : questionType,
          question_points: questionPoints,
          response_time_sec: elapsedSec,
          notes: extra.notes || ''
        })
      });

      setMatch(res.match);

      // Handle Rebound prompt
      if (res.triggerRebound) {
        setReboundTeam(res.reboundTeam);
        setSelectedTeam(res.reboundTeam);
      } else if (result !== 'foul' && result !== 'timeout' && result !== 'challenge') {
        setReboundTeam(null);
        if (activeSetQuestions.length > 0) {
          setSetQIdx((i) => (i + 1) % activeSetQuestions.length);
          setShowSetAnswer(false);
        } else {
          // Auto-advance to next verse in list for smooth flow
          const curIdx = verses.findIndex((v) => v.id === activeVerse?.id);
          if (curIdx >= 0 && verses.length > 1) {
            setSelectedVerseId(String(verses[(curIdx + 1) % verses.length].id));
          }
        }
      }

      // Show Mastery Level-Up Toast!
      if (res.masteryChange && res.newLevel > res.prevLevel) {
        addToast({
          type: 'success',
          title: `Bumped ${res.masteryChange.verseRef} to ${MASTERY_META[res.newLevel].label}!`,
          body: `${res.masteryChange.quizzerName} auto-synced from Level ${res.prevLevel} → Level ${res.newLevel}.`,
          duration: 5000
        });
      } else if (res.masteryChange && res.newLevel < res.prevLevel) {
        addToast({
          type: 'warning',
          title: `${res.masteryChange.verseRef} stepped down to Level ${res.newLevel}`,
          body: `Added to Needs Attention for ${res.masteryChange.quizzerName}.`,
          duration: 4000
        });
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Action Failed', body: err.message });
    }
  };

  const handleTimeout = (teamKey) => {
    const left = teamKey === 'red' ? match.red_timeouts_left : match.blue_timeouts_left;
    if (left <= 0) {
      addToast({ type: 'warning', title: 'No Timeouts Left', body: 'This team has used all timeouts.' });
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
      setReboundTeam(null);
      addToast({
        type: 'info',
        title: 'Undid Last Action',
        body: 'Scoreboard and quizzer mastery level reverted cleanly.'
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Undo Failed', body: err.message });
    }
  };

  const rules = match?.rules || {};

  return (
    <div className="space-y-5">
      {/* Match Setup & Division Preset Bar */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.question_count}Q, QO:{p.quiz_out_correct}, EO:{p.error_out_errors})
              </option>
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
            onClick={handleStartNewMatch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> New Match
          </button>
        </div>

        {match && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleUndo}
              disabled={!match.events?.length}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/40 text-amber-300 text-xs font-bold"
            >
              <Undo2 className="w-3.5 h-3.5" /> Undo Last Action
            </button>
            <button
              onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=csv`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              onClick={() => downloadWithAuth(`/api/matches/${match.id}/export?format=json`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> JSON
            </button>
          </div>
        )}
      </div>

      {!match ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center space-y-3">
          <Zap className="w-10 h-10 text-indigo-400 mx-auto" />
          <h3 className="text-lg font-extrabold text-white">Ready for a Mock Quiz Round?</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Select your UPCI division preset above and start a live match. Every Correct and Error automatically syncs to the quizzer's Levels 1–4 mastery!
          </p>
          <button
            onClick={handleStartNewMatch}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white"
          >
            Launch Mock Match
          </button>
        </div>
      ) : (
        <>
          {/* Timeout Active Banner */}
          {timeoutClock > 0 && (
            <div className="rounded-xl bg-amber-500/20 border border-amber-500/50 p-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-200 text-sm font-bold">
                <Timer className="w-4 h-4 animate-spin" />
                Official Timeout ({timeoutTeam}): {timeoutClock}s remaining
              </div>
              <button
                onClick={() => setTimeoutClock(0)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
              >
                End Early
              </button>
            </div>
          )}

          {/* Reread Prompt Banner (Interrupted Miss) */}
          {reboundTeam && (
            <div className="rounded-xl bg-sky-500/20 border border-sky-400/60 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-sky-200">
                ⚡ REREAD OPPORTUNITY (Interrupted Miss) for{' '}
                {reboundTeam === 'red' ? match.red_team_name : match.blue_team_name}!
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => recordEvent('reread_correct', { team: reboundTeam, notes: 'Interrupted Reread Correct' })}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  Reread Correct (+{questionPoints})
                </button>
                <button
                  onClick={() => recordEvent('bonus_error', { team: reboundTeam })}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                >
                  Uninterrupted / No Response (Next Q)
                </button>
              </div>
            </div>
          )}

          {/* DUAL-TEAM LIVE SCOREBOARD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { key: 'red', name: match.red_team_name, score: match.red_score, errors: match.red_errors, fouls: match.red_fouls, timeouts: match.red_timeouts_left, border: 'border-rose-500/40', header: 'from-rose-500/20 to-transparent', text: 'text-rose-300', ring: 'ring-rose-500' },
              { key: 'blue', name: match.blue_team_name, score: match.blue_score, errors: match.blue_errors, fouls: match.blue_fouls, timeouts: match.blue_timeouts_left, border: 'border-sky-500/40', header: 'from-sky-500/20 to-transparent', text: 'text-sky-300', ring: 'ring-sky-500' }
            ].map((t) => (
              <div
                key={t.key}
                className={`rounded-2xl bg-[#111827] border ${t.border} overflow-hidden shadow-lg`}
              >
                <div className={`bg-gradient-to-r ${t.header} px-4 py-3.5 border-b border-slate-800 flex items-center justify-between`}>
                  <div>
                    <div className={`text-sm font-extrabold uppercase tracking-wide ${t.text}`}>
                      {t.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Errors: <strong className="text-slate-200">{t.errors}</strong> (Penalty @{rules.team_error_threshold}) •
                      Fouls: <strong className="text-slate-200">{t.fouls}</strong> (Penalty @{rules.foul_threshold})
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => recordEvent('on_time', { team: t.key, seat: null, notes: 'On-Time Reporting Bonus' })}
                      className="px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-bold text-emerald-300"
                      title="Award +10 On-Time Reporting Bonus"
                    >
                      +10 On-Time
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const isSen = String(match.division || '').toLowerCase().includes('senior');
                        if (!isSen) {
                          setTimeoutTeam(`${t.name} Sub`);
                          setTimeoutClock(10);
                          recordEvent('sub_timeout', { team: t.key, seat: null, notes: '10s Substitution Timeout' });
                        } else {
                          recordEvent('sub_timeout', {
                            team: t.key,
                            seat: null,
                            notes: 'Substitution Timeout (Coach only, no conferring)'
                          });
                        }
                      }}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-amber-300"
                      title="Substitution Timeout (Coach only, no conferring)"
                    >
                      {String(match.division || '').toLowerCase().includes('senior') ? 'Sub TO' : 'Sub 10s'}
                    </button>
                    <button
                      onClick={() => handleTimeout(t.key)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300"
                    >
                      TO ({t.timeouts})
                    </button>
                    <div className="text-3xl sm:text-4xl font-black text-white tabular-nums">
                      {t.score}
                    </div>
                  </div>
                </div>

                {/* Individual Quizzer Seats */}
                <div className="p-3 space-y-2">
                  {(match.roster?.[t.key] || []).map((s) => {
                    const isSelected = selectedTeam === t.key && selectedSeat === s.seat;
                    return (
                      <div
                        key={s.seat}
                        onClick={() => {
                          setSelectedTeam(t.key);
                          setSelectedSeat(s.seat);
                        }}
                        className={`rounded-xl p-2.5 border cursor-pointer transition flex flex-wrap items-center justify-between gap-2 ${
                          isSelected
                            ? `bg-slate-800/90 border-white/40 ring-1 ${t.ring}`
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-slate-800 text-[11px] font-bold text-slate-300 flex items-center justify-center">
                            #{s.seat}
                          </span>
                          <select
                            value={s.quizzer_id || ''}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => handleAssignSeatQuizzer(t.key, s.seat, e.target.value)}
                            className="bg-transparent text-xs font-bold text-white focus:outline-none"
                          >
                            <option value="" className="bg-slate-900">
                              {t.key === 'red' ? 'Red' : 'Blue'} Seat {s.seat} (Guest)
                            </option>
                            {quizzers.map((q) => (
                              <option key={q.id} value={q.id} className="bg-slate-900">
                                {q.name} (Auto-Sync)
                              </option>
                            ))}
                          </select>
                          {s.quizzed_out && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 text-[10px] font-extrabold inline-flex items-center gap-0.5">
                              <Award className="w-3 h-3" /> QUIZ-OUT
                            </span>
                          )}
                          {s.errored_out && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 text-[10px] font-extrabold inline-flex items-center gap-0.5">
                              <ShieldAlert className="w-3 h-3" /> ERR-OUT
                            </span>
                          )}
                          {(s.fouled_out || s.fouls >= 3) && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 text-[10px] font-extrabold inline-flex items-center gap-0.5">
                              <AlertOctagon className="w-3 h-3" /> FOUL-OUT
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 text-[11px] font-bold">
                          <span className="text-emerald-400">{s.correct}✓</span>
                          <span className="text-rose-400">{s.errors}✗</span>
                          <span className="text-amber-400">{s.fouls}F</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* UPCI Official Rules Strip */}
          <div className="rounded-xl bg-[#0f172a] border border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="font-bold text-indigo-300">
              {match.division} Rules Active
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Quiz-Out: <strong className="text-emerald-300">{rules.quiz_out_correct || 6}✓ (+10)</strong></span>
              <span>Error-Out: <strong className="text-rose-300">{rules.error_out_errors || 5}✗</strong></span>
              <span>Error Penalty: <strong className="text-slate-100">-½ pts @{rules.team_error_threshold || 1}</strong></span>
              <span>Foul: <strong className="text-amber-300">{rules.foul_penalty} @{rules.foul_threshold} (3F = Out)</strong></span>
              <span>
                Timeouts:{' '}
                <strong className="text-sky-300">
                  {rules.timeouts_per_team}×{rules.timeout_duration_sec}s +{' '}
                  {String(match.division || '').toLowerCase().includes('senior') ? '1 Sub TO' : '1×10s Sub'}
                </strong>
              </span>
            </div>
          </div>

          {/* QUESTION PROMPT + BUZZER / CLOCKS + SCORING CONTROLS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-extrabold">
                    Question {match.current_question} / {rules.question_count || 20}
                  </span>
                  <div className="inline-flex bg-[#0b0f19] border border-slate-700 rounded-lg p-0.5 gap-0.5">
                    {[10, 20, 30].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setQuestionPoints(pts)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold transition ${
                          questionPoints === pts
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {pts}pt
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {QUESTION_TYPES.map((qt) => (
                    <button
                      key={qt}
                      onClick={() => setQuestionType(qt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        questionType === qt
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      {qt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Loaded Question Set Selector */}
              {questionSets.some((s) => s.question_count > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-300 shrink-0">
                    <ClipboardList className="w-3.5 h-3.5" /> Question Set:
                  </span>
                  <select
                    value={selectedSetId}
                    onChange={(e) => setSelectedSetId(e.target.value)}
                    className="flex-1 min-w-[200px] bg-[#0b0f19] border border-indigo-500/40 rounded-xl px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="">None — Use Bible Verses</option>
                    {questionSets
                      .filter((s) => s.question_count > 0)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.question_count} Q • {s.division})
                        </option>
                      ))}
                  </select>
                  {activeSetQuestions.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSetQIdx((i) => (i - 1 + activeSetQuestions.length) % activeSetQuestions.length);
                          setShowSetAnswer(false);
                        }}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                        title="Previous Question"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetQIdx((i) => (i + 1) % activeSetQuestions.length);
                          setShowSetAnswer(false);
                        }}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                        title="Next Question"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetQIdx(Math.floor(Math.random() * activeSetQuestions.length));
                          setShowSetAnswer(false);
                        }}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                        title="Random Question from Set"
                      >
                        <Shuffle className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Verse Material Scope & Reference Picker (when no Question Set is loaded) */}
              {!activeSetQ && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex bg-[#0b0f19] border border-slate-700 rounded-xl p-0.5 gap-0.5">
                    {[
                      { id: 'Junior', label: 'Junior Mat. (Beg/Jr)' },
                      { id: 'Experienced', label: 'Senior Mat. (Int/Exp)' },
                      { id: 'All', label: 'All' }
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setVerseScope(sc.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                          verseScope === sc.id
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={selectedVerseId}
                    onChange={(e) => setSelectedVerseId(e.target.value)}
                    className="flex-1 min-w-[200px] bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
                  >
                    {verses.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.reference} — {v.text.slice(0, 65)}...
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={pickRandomVerse}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                    title="Random Verse"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                </div>
              )}

              {activeSetQ ? (
                <div className="rounded-xl bg-slate-900/90 border border-indigo-500/40 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="font-bold uppercase tracking-wider text-indigo-300">
                      Set Q{setQIdx + 1}/{activeSetQuestions.length} (#{activeSetQ.number}) • {activeSetQ.type} ({questionPoints} pts)
                    </div>
                    <div className="flex items-center gap-2">
                      {activeSetQ.reference && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold">
                          {activeSetQ.reference}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowSetAnswer((v) => !v)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                      >
                        {showSetAnswer ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {showSetAnswer ? 'Hide Answer' : 'Show Answer'}
                      </button>
                    </div>
                  </div>
                  <p className="text-sm sm:text-base font-bold text-white leading-relaxed">{activeSetQ.question}</p>
                  {showSetAnswer && (
                    <div className="pt-2 border-t border-slate-800 text-xs sm:text-sm text-emerald-200 leading-relaxed">
                      <span className="font-bold text-emerald-400 mr-1.5">Answer:</span>
                      {activeSetQ.answer || 'No separate answer parsed.'}
                    </div>
                  )}
                </div>
              ) : (
                activeVerse && (
                  <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                      {questionType} Prompt ({questionPoints} pts) — {activeVerse.reference}
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">{activeVerse.text}</p>
                  </div>
                )
              )}

              {/* Scoring Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <button
                  onClick={() => recordEvent('correct')}
                  className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20"
                >
                  <CheckCircle2 className="w-4 h-4" /> Correct (+{questionPoints})
                </button>
                <button
                  onClick={() => recordEvent('error')}
                  className="py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-rose-500/20"
                >
                  <XCircle className="w-4 h-4" /> Error (-{Math.round(questionPoints / 2)})
                </button>
                <button
                  onClick={() => setShowFoulModal(true)}
                  className="py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <AlertOctagon className="w-4 h-4" /> Foul ({rules.foul_penalty || -5})
                </button>
                <button
                  onClick={() => recordEvent('challenge', { notes: 'Coach Challenge / Appeal logged' })}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-4 h-4" /> Appeal
                </button>
              </div>
            </div>

            {/* BUZZER & TIMERS CARD */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between gap-4">
              <button
                onClick={handleJumpBuzzer}
                className="w-full py-6 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 active:scale-[0.98] text-slate-950 font-black text-2xl tracking-wider shadow-xl shadow-amber-500/25 flex items-center justify-center gap-2 transition"
              >
                <Zap className="w-7 h-7 fill-current" /> JUMP!
              </button>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className={`rounded-xl p-3 border ${answerRunning ? 'bg-emerald-500/15 border-emerald-500/50' : 'bg-slate-900 border-slate-800'}`}>
                  <div className="text-[10px] font-bold uppercase text-slate-400">30s Answer</div>
                  <div className={`text-3xl font-black tabular-nums mt-1 ${answerClock <= 5 ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
                    {answerClock}s
                  </div>
                </div>

                <div className={`rounded-xl p-3 border ${jumpRunning ? 'bg-amber-500/15 border-amber-500/50' : 'bg-slate-900 border-slate-800'}`}>
                  <div className="text-[10px] font-bold uppercase text-slate-400">5s Jump Clock</div>
                  <div className={`text-3xl font-black tabular-nums mt-1 ${jumpClock === 0 ? 'text-rose-400' : 'text-amber-300'}`}>
                    {jumpClock}s
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleStartJumpClock}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" /> 5s Clock
                </button>
                <button
                  onClick={() => {
                    setAnswerRunning(false);
                    setJumpRunning(false);
                    setAnswerClock(rules.answer_timer_sec || 30);
                    setJumpClock(rules.jump_timer_sec || 5);
                  }}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Clocks
                </button>
              </div>
            </div>
          </div>

          {/* RUNNING PLAY LOG */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Match Play-by-Play Log ({match.events?.length || 0})</h3>
              <span className="text-[11px] text-slate-500">Auto-synced to SQLite quizzer_progress</span>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/80 text-xs">
              {(match.events || []).length === 0 ? (
                <div className="py-6 text-center text-slate-500">
                  No events yet. Select a seat and tap JUMP! or record a score.
                </div>
              ) : (
                match.events.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-slate-500">Q{ev.question_number}</span>
                      <span className={`font-bold uppercase ${ev.team === 'red' ? 'text-rose-400' : 'text-sky-400'}`}>
                        {ev.quizzer_name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-bold uppercase text-[10px]">
                        {ev.result.replace('_', ' ')}
                      </span>
                      {ev.foul_type && <span className="text-amber-300">({ev.foul_type})</span>}
                      {ev.verse_ref && <span className="text-indigo-300">{ev.verse_ref}</span>}
                      {ev.prev_level && ev.new_level && ev.prev_level !== ev.new_level && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          Mastery L{ev.prev_level}→L{ev.new_level}
                        </span>
                      )}
                      {ev.notes && <span className="text-slate-400">{ev.notes}</span>}
                    </div>
                    <div className="font-extrabold tabular-nums">
                      {ev.points_delta > 0 ? (
                        <span className="text-emerald-400">+{ev.points_delta}</span>
                      ) : ev.points_delta < 0 ? (
                        <span className="text-rose-400">{ev.points_delta}</span>
                      ) : (
                        <span className="text-slate-500">0</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* Foul Type Picker Modal */}
      {showFoulModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <AlertOctagon className="w-5 h-5 text-amber-400" /> Record Official Foul
            </h3>
            <p className="text-xs text-slate-400">
              Fouls do not affect memorization mastery levels. Points auto-deduct ({rules.foul_penalty || -5}) on foul threshold ({rules.foul_threshold || 2}).
            </p>
            <div className="space-y-2">
              {FOUL_TYPES.map((ft) => (
                <button
                  key={ft}
                  onClick={() => setFoulType(ft)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold border ${
                    foulType === ft
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  {ft}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowFoulModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowFoulModal(false);
                  recordEvent('foul', { foul_type: foulType });
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
              >
                Confirm Foul
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
