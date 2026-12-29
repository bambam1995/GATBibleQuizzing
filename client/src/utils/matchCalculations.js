// Pure ES-module 2027 UPCI Tournament Match Calculations
// Used by MockQuizPage, ScoresheetGrid, MatchHistoryPanel, and unit tests.

export function isSeniorMatch(match) {
  const s = String(match?.division || '').toLowerCase();
  return s.includes('senior') || s.includes('intermediate') || s.includes('experienced');
}

export function getOfficialQuestionPoints(qNum, isSenior = false) {
  const q = Math.max(1, Number(qNum) || 1);
  if (isSenior) {
    if (q <= 8) return { points: 10, tierLabel: '10pt', isOvertime: false, isSuddenDeath: false };
    if (q <= 17) return { points: 20, tierLabel: '20pt', isOvertime: false, isSuddenDeath: false };
    if (q <= 20) return { points: 30, tierLabel: '30pt', isOvertime: false, isSuddenDeath: false };
    if (q <= 23) return { points: 20, tierLabel: 'OT 20pt', isOvertime: true, isSuddenDeath: false };
    if (q <= 28) return { points: 20, tierLabel: 'SD 20pt', isOvertime: true, isSuddenDeath: true };
    return { points: 10, tierLabel: 'SD 10pt', isOvertime: true, isSuddenDeath: true };
  }
  if (q <= 6) return { points: 10, tierLabel: '10pt', isOvertime: false, isSuddenDeath: false };
  if (q <= 12) return { points: 20, tierLabel: '20pt', isOvertime: false, isSuddenDeath: false };
  if (q <= 15) return { points: 30, tierLabel: '30pt', isOvertime: false, isSuddenDeath: false };
  if (q <= 18) return { points: 20, tierLabel: 'OT 20pt', isOvertime: true, isSuddenDeath: false };
  return { points: 20, tierLabel: 'SD 20pt', isOvertime: true, isSuddenDeath: true };
}

export function computeMatchLockStatus(match) {
  if (!match) {
    return {
      isLocked: false,
      leadingTeam: 'tie',
      lead: 0,
      questionsRemaining: 0,
      basePointsRemaining: 0,
      maxPossibleSwing: 0,
      inOvertime: false
    };
  }

  const senior = isSeniorMatch(match);
  const regCount = Number(match.rules?.question_count) || (senior ? 20 : 15);
  const curQ = Number(match.current_question) || 1;
  const red = Number(match.red_score) || 0;
  const blue = Number(match.blue_score) || 0;
  const lead = Math.abs(red - blue);
  const leadingTeam = red > blue ? 'red' : blue > red ? 'blue' : 'tie';
  const trailingTeam = leadingTeam === 'red' ? 'blue' : leadingTeam === 'blue' ? 'red' : null;
  const inOvertime = curQ > regCount || Boolean(match.meta?.in_overtime);

  if (match.status === 'completed' || match.meta?.match_decided) {
    return {
      isLocked: leadingTeam !== 'tie',
      decided: true,
      leadingTeam,
      lead,
      questionsRemaining: 0,
      basePointsRemaining: 0,
      maxPossibleSwing: 0,
      inOvertime
    };
  }

  if (inOvertime) {
    return {
      isLocked: false,
      decided: false,
      leadingTeam,
      lead,
      questionsRemaining: 0,
      basePointsRemaining: 0,
      maxPossibleSwing: 0,
      inOvertime: true
    };
  }

  const questionsRemaining = Math.max(0, regCount - curQ + 1);
  let basePointsRemaining = 0;
  for (let q = curQ; q <= regCount; q++) {
    basePointsRemaining += getOfficialQuestionPoints(q, senior).points;
  }

  // Trailing team can also earn +10 Quiz-Out bonuses if eligible quizzers can still reach QO
  let possibleQoBonuses = 0;
  if (trailingTeam && questionsRemaining > 0) {
    const qoLimit = Number(match.rules?.quiz_out_correct) || (senior ? 8 : 6);
    const trailingRoster = match.roster?.[trailingTeam] || [];
    const needs = trailingRoster
      .filter((s) => !s.quizzed_out && !s.errored_out && !s.fouled_out)
      .map((s) => Math.max(1, qoLimit - Number(s.correct || 0)))
      .sort((a, b) => a - b);

    let budget = questionsRemaining;
    for (const n of needs) {
      if (budget >= n) {
        possibleQoBonuses += 10;
        budget -= n;
      }
    }
  }

  const maxPossibleSwing = basePointsRemaining + possibleQoBonuses;
  const isLocked = leadingTeam !== 'tie' && lead > maxPossibleSwing;

  return {
    isLocked,
    decided: false,
    leadingTeam,
    lead,
    questionsRemaining,
    basePointsRemaining,
    maxPossibleSwing,
    inOvertime: false
  };
}

export function buildScoresheetMatrix(match) {
  if (!match) return { columns: [], cellsByCol: {}, runningScores: {}, colNotes: {} };
  const senior = isSeniorMatch(match);
  const regCount = Number(match.rules?.question_count) || (senior ? 20 : 15);
  const chronological = [...(match.events || [])].reverse();

  let maxQ = Math.max(regCount, Number(match.current_question) || 1);
  for (const e of chronological) {
    if (Number(e.question_number) > maxQ) maxQ = Number(e.question_number);
  }
  if (maxQ > regCount + 1 && match.status !== 'completed') {
    // Keep current OT question visible
    maxQ = Math.max(maxQ, Number(match.current_question) || regCount);
  }

  const columns = [];
  for (let q = 1; q <= maxQ; q++) {
    const info = getOfficialQuestionPoints(q, senior);
    columns.push({ q, ...info });
  }

  const cellsByCol = {}; // cellsByCol[q][`${team}:${quizzerKey}`] = ['+20', 'E', 'F']
  const runningScores = {};
  const colNotes = {};
  let redRun = 0;
  let blueRun = 0;

  // Map on-time / pre-Q1 bonuses accurately
  for (const e of chronological) {
    const q = Math.max(1, Number(e.question_number) || 1);
    if (!cellsByCol[q]) cellsByCol[q] = {};
    if (!colNotes[q]) colNotes[q] = [];

    if (e.team === 'red') redRun += Number(e.points_delta || 0);
    if (e.team === 'blue') blueRun += Number(e.points_delta || 0);
    runningScores[q] = { red: redRun, blue: blueRun };

    if (e.result === 'no_jump' || e.result === 'reread_no_response') {
      colNotes[q].push('NR');
      continue;
    }
    if (e.result === 'on_time') {
      colNotes[q].push(`${e.team === 'red' ? 'R' : 'B'} +10 OT`);
      continue;
    }
    if (e.result === 'substitution') {
      colNotes[q].push(`${e.team === 'red' ? 'R' : 'B'} SUB`);
      continue;
    }
    if (e.result === 'timeout' || e.result === 'sub_timeout') {
      colNotes[q].push(`${e.team === 'red' ? 'R' : 'B'} ${e.result === 'sub_timeout' ? 'STO' : 'TO'}`);
      continue;
    }
    if (e.result === 'contest_denied' || e.result === 'contest_withdrawn' || e.result === 'contest_granted' || e.result === 'point_of_order') {
      const code =
        e.result === 'contest_denied' ? 'CD' :
        e.result === 'contest_withdrawn' ? 'CW' :
        e.result === 'contest_granted' ? 'CG' : 'PO';
      colNotes[q].push(`${e.team === 'red' ? 'R' : 'B'} ${code}`);
      continue;
    }

    if (!e.team) continue;
    const playerKey = `${e.team}:${e.quizzer_id ? `id-${e.quizzer_id}` : (e.quizzer_name || 'team')}`;
    if (!cellsByCol[q][playerKey]) cellsByCol[q][playerKey] = [];

    if (e.result === 'correct' || e.result === 'reread_correct' || e.result === 'bonus_correct') {
      const hasQo = String(e.notes || '').includes('Quiz-Out Bonus');
      const lbl = e.result === 'reread_correct' ? `R+${e.points_delta}` : `+${e.points_delta}`;
      cellsByCol[q][playerKey].push(hasQo ? `${lbl}★` : lbl);
    } else if (e.result === 'error' || e.result === 'reread_error' || e.result === 'bonus_error') {
      cellsByCol[q][playerKey].push(e.points_delta ? `E(${e.points_delta})` : 'E');
    } else if (e.result === 'foul' || e.result === 'reread_opposing_foul' || e.result === 'reread_erring_foul') {
      cellsByCol[q][playerKey].push(`F`);
    }
  }

  return { columns, cellsByCol, runningScores, colNotes };
}

export function computeTournamentLeaderboard(matches = []) {
  const players = new Map();
  const teams = new Map();

  for (const m of matches) {
    const redName = m.red_team_name || 'Red Team';
    const blueName = m.blue_team_name || 'Blue Team';
    const redScore = Number(m.red_score || 0);
    const blueScore = Number(m.blue_score || 0);

    const ensureTeam = (name) => {
      if (!teams.has(name)) {
        teams.set(name, { name, matches: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0 });
      }
      return teams.get(name);
    };

    const tRed = ensureTeam(redName);
    const tBlue = ensureTeam(blueName);
    tRed.matches += 1;
    tBlue.matches += 1;
    tRed.pointsFor += redScore;
    tBlue.pointsFor += blueScore;
    if (redScore > blueScore) { tRed.wins += 1; tBlue.losses += 1; }
    else if (blueScore > redScore) { tBlue.wins += 1; tRed.losses += 1; }
    else { tRed.ties += 1; tBlue.ties += 1; }

    for (const side of ['red', 'blue']) {
      for (const s of m.roster?.[side] || []) {
        const activity = Number(s.correct || 0) + Number(s.errors || 0) + Number(s.fouls || 0);
        if (activity === 0 && !s.quizzer_id) continue;
        const isGeneric = /^(Red|Blue) (Seat|Sub) \d+$/i.test(String(s.name || ''));
        if (isGeneric && activity === 0) continue;

        const key = s.quizzer_id ? `id-${s.quizzer_id}` : `name-${String(s.name || '').toLowerCase()}`;
        if (!players.has(key)) {
          players.set(key, {
            key,
            name: s.name || 'Quizzer',
            teamName: side === 'red' ? redName : blueName,
            matches: 0,
            correct: 0,
            errors: 0,
            fouls: 0,
            quizOuts: 0,
            totalPoints: 0
          });
        }
        const rec = players.get(key);
        rec.matches += 1;
        rec.correct += Number(s.correct || 0);
        rec.errors += Number(s.errors || 0);
        rec.fouls += Number(s.fouls || 0);
        if (s.quizzed_out) rec.quizOuts += 1;
        rec.totalPoints += Number(s.points || 0);
      }
    }
  }

  const rankedPlayers = [...players.values()]
    .map((p) => ({
      ...p,
      avgPoints: p.matches > 0 ? Number((p.totalPoints / p.matches).toFixed(1)) : 0
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || b.correct - a.correct);

  const rankedTeams = [...teams.values()].sort(
    (a, b) => b.wins - a.wins || b.pointsFor - a.pointsFor
  );

  return { rankedPlayers, rankedTeams };
}
