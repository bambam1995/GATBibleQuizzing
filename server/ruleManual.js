const PDFDocument = require('pdfkit');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  WidthType,
  BorderStyle,
  ShadingType,
  AlignmentType
} = require('docx');
const { POI_SEASONS, POI_GENERAL_RULES, POI_CATEGORIES } = require('./poiData');

const DEFAULT_JUNIOR = {
  id: 'junior',
  name: 'Junior (UPCI)',
  question_count: 15,
  points_correct: 20,
  points_error: -10,
  team_error_threshold: 1,
  foul_penalty: -5,
  foul_threshold: 1,
  quiz_out_correct: 6,
  error_out_errors: 5,
  third_quizzer_bonus: 0,
  fourth_quizzer_bonus: 0,
  fifth_quizzer_bonus: 0,
  answer_timer_sec: 30,
  jump_timer_sec: 5,
  timeouts_per_team: 2,
  timeout_duration_sec: 60
};

const DEFAULT_SENIOR = {
  id: 'senior',
  name: 'Senior (UPCI)',
  question_count: 20,
  points_correct: 20,
  points_error: -10,
  team_error_threshold: 1,
  foul_penalty: -5,
  foul_threshold: 1,
  quiz_out_correct: 8,
  error_out_errors: 5,
  third_quizzer_bonus: 0,
  fourth_quizzer_bonus: 0,
  fifth_quizzer_bonus: 0,
  answer_timer_sec: 30,
  jump_timer_sec: 5,
  timeouts_per_team: 2,
  timeout_duration_sec: 60
};

const DIVISION_META = {
  beginner: {
    key: 'beginner',
    label: 'Beginner Sub-Division (Junior Division — UPCI JBQ)',
    shortLabel: 'Beginner',
    presetId: 'junior',
    trackLabel: 'Junior Division (Children\'s Ministries — Beginner / Junior)',
    ageCutoff: 'Through age 8 (must not yet have reached their 9th birthday as of December 31).',
    materialNote: 'Same rules as Junior Sub-Division with a smaller verse list; Cross-Reference questions are excluded except 2-verse consecutive Cross-Reference Quotations.'
  },
  junior: {
    key: 'junior',
    label: 'Junior Sub-Division (Junior Division — UPCI JBQ)',
    shortLabel: 'Junior',
    presetId: 'junior',
    trackLabel: 'Junior Division (Children\'s Ministries — Beginner / Junior)',
    ageCutoff: 'Through age 11 (must not yet have reached their 12th birthday as of December 31).',
    materialNote: 'Covers all Beginner verses plus the Junior expansion verses for the official UPCI season (2027 V2 rules).'
  },
  intermediate: {
    key: 'intermediate',
    label: 'Intermediate Sub-Division (Senior Division — UPCI SBQ)',
    shortLabel: 'Intermediate',
    presetId: 'senior',
    trackLabel: 'Senior Division (Youth Ministries — Intermediate / Experienced)',
    ageCutoff: 'Ages 12–14 as of December 31, plus rookies ages 15–18 (not registered beyond March 1, or Ignite quizzers with ≤2 tournaments).',
    materialNote: 'Same 2027 UPCI Youth Ministries rules as Experienced with fewer required scripture verses (KJV Apostolic Study Bible).'
  },
  experienced: {
    key: 'experienced',
    label: 'Experienced Sub-Division (Senior Division — UPCI SBQ)',
    shortLabel: 'Experienced',
    presetId: 'senior',
    trackLabel: 'Senior Division (Youth Ministries — Intermediate / Experienced)',
    ageCutoff: 'Single, ages 12–18 as of December 31 (12th birthday on/before Dec 31, not yet 19th birthday as of Dec 31).',
    materialNote: 'Covers the full 2027 UPCI Youth Ministries season scripture material from the KJV Apostolic Study Bible.'
  },
  all: {
    key: 'all',
    label: 'All Divisions — Junior (Beginner / Junior) & Senior (Intermediate / Experienced)',
    shortLabel: 'All Divisions',
    presetId: 'all',
    trackLabel: 'Complete UPCI Reference: Junior (Beg/Jr) & Senior (Int/Exp)',
    ageCutoff: 'Junior Div: Beginner (≤8) & Junior (≤11) as of Dec 31 • Senior Div: Intermediate (12–14 / 15–18 rookies) & Experienced (12–18) as of Dec 31.',
    materialNote: 'Covers both Main Divisions (Junior & Senior) and all 4 Sub-Divisions (Beginner/Junior and Intermediate/Experienced).'
  }
};

function normalizeDivisionKey(raw) {
  const s = String(raw || 'junior').trim().toLowerCase();
  if (s === 'beginner' || s === 'beg') return 'beginner';
  if (s === 'junior' || s === 'jbq') return 'junior';
  if (s === 'intermediate' || s === 'int') return 'intermediate';
  if (s === 'experienced' || s === 'exp' || s === 'senior' || s === 'sbq') return 'experienced';
  if (s === 'all') return 'all';
  return 'junior';
}

function formatTeamBonuses(p) {
  const b3 = Number(p.third_quizzer_bonus) || 0;
  const b4 = Number(p.fourth_quizzer_bonus) || 0;
  const b5 = Number(p.fifth_quizzer_bonus) || 0;
  if (b3 === 0 && b4 === 0 && b5 === 0) return 'None (0 / 0 / 0)';
  return `+${b3} (3rd) / +${b4} (4th) / +${b5} (5th)`;
}

function getRuleManualData({ division, presets = [], teamName = 'UPCI Quiz Team', activeSeason = null, coachNotes = '', poiEntries = [] }) {
  const divisionKey = normalizeDivisionKey(division);
  const meta = DIVISION_META[divisionKey];

  const junior = { ...DEFAULT_JUNIOR, ...(presets.find((p) => p.id === 'junior') || {}) };
  const senior = { ...DEFAULT_SENIOR, ...(presets.find((p) => p.id === 'senior') || {}) };
  const activePreset = meta.presetId === 'senior' ? senior : junior;

  const isAll = divisionKey === 'all';
  const isSeniorTrack = meta.presetId === 'senior';
  const isExperiencedOrAll = divisionKey === 'experienced' || divisionKey === 'all';

  const comparisonTable = [
    { metric: 'Regular Questions per Match', junior: `${junior.question_count} Questions (+20pt OT)`, senior: `${senior.question_count} Questions (+20pt / 10pt OT)` },
    { metric: 'Question Point Values', junior: 'Q1–6: 10 pt • Q7–12: 20 pt • Q13–15: 30 pt • OT: 20 pt', senior: 'Q1–8: 10 pt • Q9–17: 20 pt • Q18–20: 30 pt • Q21–28: 20 pt • Q29+: 10 pt' },
    { metric: 'Team Seating at Board', junior: '2–3 active quizzers (2–5 on roster; Captain right)', senior: '2–3 active quizzers (2–5 on roster; Captain right)' },
    { metric: 'Individual Quiz-Out Limit', junior: `${junior.quiz_out_correct} correct (+10 bonus pts)`, senior: `${senior.quiz_out_correct} correct (+10 bonus pts)` },
    { metric: 'Individual Error-Out Limit', junior: `${junior.error_out_errors} individual errors`, senior: `${senior.error_out_errors} individual errors` },
    { metric: 'Team Error Penalty', junior: `-50% of question value (-5/-10/-15) from error #${junior.team_error_threshold}`, senior: `-50% of question value (-5/-10/-15) from error #${senior.team_error_threshold}` },
    { metric: 'Foul Penalty & Threshold', junior: `${junior.foul_penalty} pts every foul (#${junior.foul_threshold}+) • 3 = Foul-Out`, senior: `${senior.foul_penalty} pts every foul (#${senior.foul_threshold}+) • 3 = Foul-Out` },
    { metric: 'Jump & Answer Timers', junior: `${junior.jump_timer_sec}s jump • ${junior.answer_timer_sec}s answer • 60s contest • 10m judge`, senior: `${senior.jump_timer_sec}s jump • ${senior.answer_timer_sec}s answer • 60s contest` },
    { metric: 'Team Timeouts Allowed', junior: `${junior.timeouts_per_team}×${junior.timeout_duration_sec}s + 1×10s Sub TO (+1 OT)`, senior: `${senior.timeouts_per_team}×${senior.timeout_duration_sec}s + 1 Sub TO (+1 OT)` },
    { metric: 'On-Time Reporting Bonus', junior: '+10 pts per team (>15m forfeit)', senior: '+10 pts per team (>30m forfeit)' },
    { metric: 'Multi-Quizzer Score Bonuses', junior: formatTeamBonuses(junior), senior: formatTeamBonuses(senior) }
  ];

  const quickStats = isAll
    ? comparisonTable.map((row) => ({
        label: row.metric,
        value: `Junior: ${row.junior}  |  Senior: ${row.senior}`
      }))
    : [
        { label: 'Division & Branch', value: `${meta.label}` },
        { label: 'Age Cutoff (Dec 31)', value: meta.ageCutoff },
        { label: 'Match Length', value: isSeniorTrack ? `${activePreset.question_count} Questions (OT: Q21–23 20pt, Q24–28 20pt SD, Q29+ 10pt SD)` : `${activePreset.question_count} Questions (OT: 3×20pt, then 1×20pt)` },
        {
          label: 'Question Tiers',
          value: isSeniorTrack
            ? 'Q1–8: 10 pts • Q9–17: 20 pts • Q18–20: 30 pts • Q21–28: 20 pts • Q29+: 10 pts'
            : 'Q1–6: 10 pts • Q7–12: 20 pts • Q13–15: 30 pts • OT: 20 pts'
        },
        {
          label: 'Active Table Seating',
          value: '2–5 registered; 2–3 competing at board (Captain on right)'
        },
        {
          label: 'Quiz-Out Rule',
          value: `${activePreset.quiz_out_correct} correct (+10 Quiz-Out Bonus)`
        },
        { label: 'Error-Out Rule', value: `${activePreset.error_out_errors} errors (quizzer exits table)` },
        {
          label: 'Error Deduction',
          value: `-50% of question value (-5 / -10 / -15 pts) starting error #${activePreset.team_error_threshold}`
        },
        {
          label: 'Foul Penalty & Limit',
          value: `${activePreset.foul_penalty} pts @ foul #${activePreset.foul_threshold} • 3 individual fouls = Foul-Out (Coach unlimited)`
        },
        { label: 'Jump / Answer Clocks', value: `${activePreset.jump_timer_sec}s jump/run-off • ${activePreset.answer_timer_sec}s answer` },
        {
          label: 'Timeouts',
          value: isSeniorTrack
            ? `${activePreset.timeouts_per_team}×${activePreset.timeout_duration_sec}s (+1 OT) + 1 Substitution TO (Coach only)`
            : `${activePreset.timeouts_per_team}×${activePreset.timeout_duration_sec}s (+1 OT) + 1×10s Substitution TO`
        },
        {
          label: 'On-Time Reporting Bonus',
          value: isSeniorTrack
            ? '+10 bonus points when team reports on time (>30m late = forfeit)'
            : '+10 bonus points when team reports on time (>15m late = forfeit)'
        }
      ];

  const sections = [
    {
      id: 'overview',
      title: '1. Division Overview, Eligibility & Team Setup',
      summary: meta.trackLabel,
      bullets: [
        `Eligibility (Dec 31 Cutoff): ${meta.ageCutoff}`,
        `Scripture Material Scope: ${meta.materialNote}`,
        isSeniorTrack
          ? 'Team Roster & Seating (SBQ): 2–5 registered quizzers per team (up to two churches with 1 quizzer each may combine); 2–3 active quizzers sit at the table (if 3+ on team, 3 must sit) with the Captain farthest right. Hold the hand-held buzzer in either hand with a portion of both arms resting on the table from before "Question" through the 5s run-off and rereads.'
          : isAll
          ? 'Team Roster & Seating: Both Junior (JBQ) and Senior (SBQ) teams register 2–5 quizzers (max 2 churches combining 1 quizzer each), seat 2–3 active quizzers at the board with Captain farthest right, and rest both arms on the table holding the buzzer through the 5s run-off and rereads.'
          : 'Team Roster & Seating (JBQ): 2–5 registered quizzers per team (up to two churches with 1 quizzer each may combine); 2–3 active quizzers sit at the board with the Captain on the team\'s right. Quizzers hold the jump switch in either hand with both arms resting on the table from before "Question" through the 5s jump window and rereads.',
        'Team Readiness Milestone: Quizzers should aim for at least 80% of their division material memorized before the first tournament of the season.',
        'Official Translation: All quoting, completion, and reference drills follow the official King James Version (KJV Apostolic Study Bible) text adopted by UPCI Ministries.'
      ]
    },
    {
      id: 'match-structure',
      title: '2. Match Structure, Point Tiers, Rereads & Overtime',
      summary: isAll
        ? `Junior (${junior.question_count}Q) and Senior (${senior.question_count}Q) round progression`
        : `${activePreset.question_count} regular questions with tiered 10 / 20 / 30 point values`,
      bullets: isAll
        ? [
            `Senior Division (Intermediate / Experienced — SBQ): ${senior.question_count}-question regulation round divided into Q1–8 (10 pts), Q9–17 (20 pts), and Q18–20 (30 pts), plus +10 On-Time Reporting Bonus (>30 min late = forfeit).`,
            `Junior Division (Beginner / Junior — JBQ): ${junior.question_count}-question regulation round divided into Q1–6 (10 pts), Q7–12 (20 pts), and Q13–15 (30 pts), plus +10 On-Time Reporting Bonus (>15 min late = forfeit).`,
            'Interrupted Misses & Uninterrupted Rereads: In both Junior and Senior UPCI rules, an incorrectly answered interrupted question is reread uninterrupted to the opposing team for full question value (no half-value rebound). Opposition jumping during a reread draws a foul and closes the question; the originally erring team jumping draws a foul and restarts the reread.',
            'Overtime / Tie-Breaker: Tied Junior matches play 3×20pt OT then 20pt sudden death. Tied Senior matches play Q21–23 (three 20pt questions), then sudden death with one 20pt question at a time for Q24–28, and 10pt sudden-death questions for Q29+ (both award +1 OT timeout; unused carry over).'
          ]
        : isSeniorTrack
        ? [
            `Regulation Round (${activePreset.question_count} Questions): Q1–8 are worth 10 pts, Q9–17 are worth 20 pts, and Q18–20 are worth 30 pts. Teams present when called earn a +10 On-Time Reporting Bonus (>30 min late forfeits).`,
            'Interrupted Misses & Rereads (No Half-Value Rebound): If an interrupted question (or its interrupted completion) is answered incorrectly, the Quizmaster rereads the question uninterrupted to the opposing team for full question points (same applies to Quotation Completions up to the Quizmaster prompt end). Opposing team interrupting the reread draws a foul and closes the question; the originally erring team interrupting draws a foul and restarts the reread.',
            'Overtime & Sudden Death (Part 2.I): Ties after Q20 move to a 3-question OT (Q21–23 at 20 pts each). If still tied, sudden death runs one 20-pt question at a time for Q24–28, then one 10-pt question at a time for Q29+ until broken (+1 extra 60s timeout in OT; unused timeouts carry over).'
          ]
        : [
            `Regulation Round (${activePreset.question_count} Questions): Q1–6 are worth 10 pts, Q7–12 are worth 20 pts, and Q13–15 are worth 30 pts. Teams present at the start earn a +10 On-Time Bonus (>15 min late forfeits).`,
            'Interrupted Misses & Rereads: If an interrupted question is answered incorrectly, the Quizmaster rereads the entire question uninterrupted to the opposing team for full points. An opposing jump during the reread is a foul and closes the question; an originally-erring team jump is a foul and restarts the reread.',
            'Overtime & Sudden Death: Any tie after Q15 moves to a 3-question (20 pt each) overtime. If still tied after overtime, single 20-pt sudden-death questions continue until one team leads.'
          ]
    },
    {
      id: 'question-types',
      title: isSeniorTrack
        ? '3. Question Types, Timers, Pronoun ID & Interpretations'
        : isAll
        ? '3. Question Types, Timers & Official Interpretations'
        : '3. Question Types, Timers & JBQ Interpretations',
      summary: `${activePreset.jump_timer_sec}s jump window and ${activePreset.answer_timer_sec}s answer clock`,
      bullets: isSeniorTrack
        ? [
            '5 Official SBQ Question Types (KJV Apostolic Study Bible): Direct (unlabeled, 1 interrogative/directive), Two (or more) Part (numbered parts must stay in order unless clearly identified or unmistakable), Quotation (word-for-word, no extra exposition), Quotation Completion (continue from next syllable/word or restart verse), and Cross Reference (Direct, Two+ Part, or Quotation).',
            'Cross Reference Distinction: Cross Reference requires searching/crossing multiple verses. Consecutive verses flowing naturally without breaking flow—or questions naming all verse references upfront—are NOT Cross Reference questions.',
            `Jump & Answer Clocks: ${activePreset.jump_timer_sec}s run-off window after the question is finished (timekeeper tie = elapsed); ${activePreset.answer_timer_sec}s to complete the answer once recognized (tie = elapsed). First information given is judged strictly.`,
            'Interruptions & Verse References: Interrupted questions must preserve the essence/required answer. If a verse/chapter ref is not integral and interrupted before mentioned, it is not needed; once part of the ref is read ("According to chap..."), at least that portion must be supplied.',
            'Pronoun Identification & Text Rules: Essential pronouns must be identified within the referenced verse(s) or chapter (never required from outside the chapter). Periods, exclamation points, and question marks (. ! ?) end sentences ("Selah."/"Amen." are statements); introductory speech phrases and "as it is written" are excluded in quotes; "Lord" alone is not a proper name unless "Lord Jesus"; "blood", "flesh", "bones" are not body parts; "saith the Lord" is included; Holy Ghost and personified metaphors (light, sheep, body) may be WHO or WHAT.'
          ]
        : [
            '6 Official JBQ Question Types: Direct, Quotation (exact KJV, no 2-part quotations), Quotation Completion, 2/3/4-Part Questions, Cross-Reference (Junior only), and Cross-Reference Quotation (both Beginner & Junior for 2 consecutive verses).',
            `Match Clocks: ${activePreset.jump_timer_sec}s jump/run-off after reading finishes, ${activePreset.answer_timer_sec}s to complete an answer once recognized, 60s to decide on a contest, 10 min max judge deliberation, and 15 min forfeit limit.`,
            'JBQ Interruption Flips & First-Information Rule: Because the "first information given" rule applies strictly, quizzers interrupting early must supply the correct core question/answer match; "According to" + chapter/verse interruptions still require identifying the proper question focus.',
            'JBQ Text & Grammar Standards: Sentence endings are determined by periods, exclamation points, and question marks (. ! ?). "Lord" alone is not counted as a proper name; "blood," "flesh," and "bones" are not counted as body parts; "saith the Lord" is included; Holy Ghost or personified metaphors (e.g., light, sheep, body) can take WHO or WHAT.'
          ]
    },
    {
      id: 'scoring-outs',
      title: '4. Scoring, Bonuses, Quiz-Outs & Error-Outs',
      summary: isAll
        ? `Junior QO: ${junior.quiz_out_correct} (+10) / EO: ${junior.error_out_errors} • Senior QO: ${senior.quiz_out_correct} (+10) / EO: ${senior.error_out_errors}`
        : `Quiz-Out at ${activePreset.quiz_out_correct} correct (+10) • Error-Out at ${activePreset.error_out_errors} errors`,
      bullets: isAll
        ? [
            `Quiz-Out (${junior.quiz_out_correct} / ${senior.quiz_out_correct} Correct): Junior quizzers quiz out at ${junior.quiz_out_correct} correct answers (+10 bonus pts); Senior quizzers quiz out at ${senior.quiz_out_correct} correct answers (+10 bonus pts). Both award the +10 even on the last question or margin of victory and allow free automatic substitution.`,
            `Error-Out (${junior.error_out_errors} / ${senior.error_out_errors} Errors): A quizzer with ${junior.error_out_errors} individual errors errors out and must leave the active table (free automatic replacement).`,
            `Team Error Penalties (-50%): Both Junior and Senior UPCI rules deduct half of the question\'s point value (-5 / -10 / -15 pts) on every incorrect answer or unauthorized teammate response starting from error #${senior.team_error_threshold}.`,
            'On-Time & Multi-Scorer Rules: Both divisions award +10 On-Time Reporting Bonus and award no multi-quizzer scorer bonuses (0 / 0 / 0).'
          ]
        : isSeniorTrack
        ? [
            `Quiz-Out (${activePreset.quiz_out_correct} Correct + 10 Bonus): Answering ${activePreset.quiz_out_correct} questions correctly awards +10 individual/team bonus points (even on the final question and margin of victory) and removes the quizzer with an automatic replacement without using a timeout.`,
            `Error-Out (${activePreset.error_out_errors} Errors): Accumulating ${activePreset.error_out_errors} individual errors removes the quizzer from the active table for the rest of the quiz (free automatic replacement).`,
            'Team Error Deductions (-50%): Every wrong answer (interrupted or not) and every unauthorized same-team response deducts half of the question\'s point value (-5 on 10pt, -10 on 20pt, -15 on 30pt) starting from error #1.',
            'No Multi-Scorer Team Bonus: Senior scoring adds question points, +10 On-Time Reporting Bonus, and +10 Quiz-Out bonuses (no 3rd/4th/5th scorer bonus).'
          ]
        : [
            `Quiz-Out (${activePreset.quiz_out_correct} Correct + 10 Bonus): Answering ${activePreset.quiz_out_correct} questions correctly quizzes the player out, awards +10 bonus points to the team (even on the last question or margin of victory), and brings in an eligible substitute without costing a substitution timeout.`,
            `Error-Out (${activePreset.error_out_errors} Errors): Accumulating ${activePreset.error_out_errors} individual errors removes the quizzer from the active table for the rest of the quiz.`,
            'Team Error Deductions (-50%): Every wrong answer or unauthorized teammate response deducts half of the question\'s point value (-5 on 10pt, -10 on 20pt, -15 on 30pt) starting from error #1.',
            'No Multi-Scorer Team Bonus: Junior and Beginner scoring adds points for individual correct answers, +10 On-Time opening bonus, and +10 Quiz-Out bonuses (no 3rd/4th/5th scorer bonus).'
          ]
    },
    {
      id: 'fouls',
      title: '5. Fouls & Conduct Penalties',
      summary: `${activePreset.foul_penalty} pts on every foul (#${activePreset.foul_threshold}+) • 3 individual fouls = Foul-Out`,
      bullets: [
        'Buzzer Hold & Table Posture Foul: Quizzers must hold their buzzer (either hand; non-buzzer hand may touch buzzer hand) with a portion of both arms resting on the table and hands above table from before "Question" through the 5s run-off and rereads.',
        'Conferring & Visual Signals: Any talking, mouthing, eye contact, body movement, or hand signals between quizzers or coaches outside timeouts/contests draws a -5 foul (and voids/replaces the question if the answering team got it right).',
        'Improper Buzzer & Electronics Rules: Exaggerated/sudden movements, hitting/dropping the buzzer, or finger tape draw a foul. All Bibles, printed/electronic verse lists, and smart devices (watches, glasses) must be removed—looking at material by any quizzer, sub, or exited quizzer is a foul.',
        'Unauthorized Responses & Foul-Out: Opposing-team unauthorized response draws a -5 foul and rereads solely to the originally identified quizzer (same-team draws -50% error). Every foul deducts -5 pts immediately; 3 individual fouls = Foul-Out (Coach fouls deduct -5 team pts with no foul-out limit).'
      ]
    },
    {
      id: 'timeouts-appeals',
      title: '6. Timeouts, Substitutions & 2027 Contests / Point of Order',
      summary: isAll
        ? `Junior: 2×60s + 1×10s Sub TO • Senior: ${senior.timeouts_per_team}×${senior.timeout_duration_sec}s + 1 Sub TO`
        : isSeniorTrack
        ? `${activePreset.timeouts_per_team}×${activePreset.timeout_duration_sec}s Timeouts (+1 OT) • 1 Sub TO • 2027 Contest Rules`
        : '2×60s Timeouts (+1 OT) • 1×10s Sub TO • 2027 Contest Rules',
      bullets: isSeniorTrack
        ? [
            `Team & Substitution Timeouts: Each team gets ${senior.timeouts_per_team} official ${senior.timeout_duration_sec}s timeouts in Q1–20 (+1 in OT, unused carry over; Coach, Assistant Coach, or Captain may call) plus 1 Substitution Timeout (Head/Assistant Coach ONLY; zero conferring allowed — Captain calling a Sub TO draws a foul). Automatic replacement after 8 correct, 5 errors, or 3 fouls does not use the Sub TO.`,
            'Official Priority Order: Point of Order → Contest → 60-second Timeout → Substitution Timeout (any higher-priority call before a lower-priority timeout starts is heard first).',
            'Contesting (Active Quizzers Only — 2027 Rules): Active table quizzers have 60s from recognition (max 2 standing conferring; coach cannot consult Bible/material/scoresheet while conferring with quizzer). Maximum 2 denied contests and 4 withdrawn contests per quiz — the 3rd and 4th withdrawn contests count as denied, and a 5th withdrawal draws a foul.',
            'Reversed Interruption Replacement & Point of Order: If an interrupted question originally ruled correct is reversed by contest or timeout review, a replacement question of equal value and similar type is read uninterrupted to the team that would have received the reread (+ official 60s TO if reversed during timeout). Only Head or Assistant Coach may call Point of Order (quizzer calling it draws a foul).'
          ]
        : [
            `Team & Substitution Timeouts: Each team gets ${junior.timeouts_per_team} official ${junior.timeout_duration_sec}s timeouts (+1 in overtime, unused carry over) plus one 10-second Substitution Timeout (coach/assistant signals immediately; no conferring). Automatic replacement after 6 correct, 5 errors, or 3 fouls does not use the substitution timeout.`,
            '2027 Contest Limits (2026 GC Rules): Each team is limited to 2 denied contests per quiz and up to 4 withdrawn contests — note that the 3rd and 4th withdrawn contests now count as denied contests, and a 5th withdrawal draws a foul.',
            'Reversed Interruption Replacement (2027 Rule): If an interrupted question originally ruled correct is reversed upon contest or during a timeout review, a replacement question of equal point value and type is read uninterrupted to the team that would have received the reread (+ official 60s timeout if reversed during a timeout).',
            'Point of Order: A coach or captain may respectfully call Point of Order immediately to address procedural or scoring rule issues before play advances.'
          ]
    },
    {
      id: 'chart-work',
      title: '7. Quoting Standards & Study Expectations',
      summary: 'Word-perfect KJV recall, 1x/2x/3x jump words, and Chart Work',
      bullets: [
        '1x / 2x / 3x Jump Words: Quizzers should master words appearing once (1x) in their division material so they can jump immediately on the unique keyword.',
        'Unique Beginnings (A–Z): Practice the shortest unique opening phrase for every verse to distinguish similar openings ("And...", "For...", "Blessed...") at full tournament speed.',
        isSeniorTrack || isAll
          ? 'Senior Chart Work Focus (Intermediate & Experienced): Organize Numbers, People, Places, Lists, Questions (?), Direct Quotes ("said"/"saith"), Pronoun Identifications, and Exclamations / Selah in chapter folders; Intermediate covers a smaller verse scope under identical SBQ rules.'
          : 'Junior & Beginner Study Scope: Organize Numbers, People, Places, Lists, and Unique Beginnings by chapter folder. Note that Beginner follows Junior quiz rules with fewer verses and excludes standalone Cross-Reference questions (retaining 2-verse consecutive Cross-Reference Quotations).'
      ]
    }
  ];

  if (isExperiencedOrAll) {
    const poiBullets = [
      'Official Purpose: The UPCI Points of Interpretation (PoI) are official clarification documents published by UPCI Youth Ministries for Senior Bible Quizzing (SBQ). They establish standardized rules on wording, pronoun antecedents, grammar, and acceptable question/answer scopes for each competition season.',
      ...POI_SEASONS.map((s) => `${s.season} Season ("${s.theme}"): ${s.summary}`),
      ...POI_GENERAL_RULES.map((r) => `${r.title}: ${r.ruling}`)
    ];
    const customPoiEntries = (Array.isArray(poiEntries) ? poiEntries : []).filter(
      (e) => (e.reference && String(e.reference).trim()) || !e.is_default
    );
    const maxExported = 40;
    for (const entry of customPoiEntries.slice(0, maxExported)) {
      const refPart = entry.reference ? `${entry.reference} — ` : '';
      poiBullets.push(`[${entry.season || '2027'}] ${refPart}${entry.title}: ${entry.ruling}`);
    }
    if (customPoiEntries.length > maxExported) {
      poiBullets.push(`...and ${customPoiEntries.length - maxExported} additional verse rulings available inside Sword Drills.`);
    }

    sections.push({
      id: 'points-of-interpretation',
      title: `${sections.length + 1}. Points of Interpretation (PoI) — Experienced Division (UPCI SBQ)`,
      summary: 'Official UPCI Youth Ministries SBQ wording, pronoun antecedent, and grammar rulings',
      bullets: poiBullets
    });
  }

  const trimmedNotes = String(coachNotes || '').trim();
  if (trimmedNotes) {
    sections.push({
      id: 'coach-notes',
      title: `${sections.length + 1}. Team / District Coach Notes`,
      summary: 'Custom guidelines added by your Head Coach',
      bullets: trimmedNotes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    });
  }

  sections.push({
    id: 'authority',
    title: `${sections.length + 1}. Official UPCI Authority Note`,
    summary: 'Rulebook precedence & live team preset sync',
    bullets: [
      'Scoring numbers, timer durations, and thresholds in this manual reflect your team\'s live Coach Preset configuration in Sword Drills.',
      'For official district, regional, and North American Bible Quizzing Finals, the current annual UPCI Children\'s Ministries (JBQ) and Youth Ministries (SBQ) Official Rulebooks and Tournament Directors hold final authority.'
    ]
  });

  const seasonSummary = activeSeason?.theme
    ? `${activeSeason.name || 'Official UPCI Season'} (${activeSeason.theme})`
    : 'Official UPCI Bible Quizzing Rules';

  return {
    divisionKey,
    divisionLabel: meta.label,
    shortLabel: meta.shortLabel,
    trackLabel: meta.trackLabel,
    subtitle: meta.ageCutoff,
    teamName: teamName || 'UPCI Quiz Team',
    seasonSummary,
    generatedDate: new Date().toISOString().slice(0, 10),
    coachNotes: trimmedNotes,
    isAll,
    isSeniorTrack,
    poiSummary: {
      enabled: isExperiencedOrAll,
      seasons: POI_SEASONS,
      generalRules: POI_GENERAL_RULES,
      categories: POI_CATEGORIES
    },
    quickStats,
    comparisonTable,
    sections
  };
}

function generateRuleManualPdfBuffer(manualData) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'LETTER',
        margin: 46,
        bufferPages: true,
        info: {
          Title: `${manualData.divisionLabel} — Rule Manual`,
          Author: `${manualData.teamName} (Sword Drills)`,
          Subject: manualData.seasonSummary
        }
      });

      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageW = doc.page.width;
      const contentW = pageW - 92;

      // Header Banner
      doc.rect(0, 0, pageW, 104).fill('#1e1b4b');
      doc.fillColor('#a5b4fc').font('Helvetica-Bold').fontSize(9.5).text(
        `${manualData.teamName.toUpperCase()}  •  SWORD DRILLS`,
        46,
        24,
        { width: contentW }
      );
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(19).text(
        `UPCI Rule Manual: ${manualData.divisionLabel}`,
        46,
        40,
        { width: contentW }
      );
      doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5).text(
        `${manualData.seasonSummary}   |   Updated ${manualData.generatedDate}`,
        46,
        74,
        { width: contentW }
      );

      doc.y = 122;

      // Quick Reference Box Title
      doc.fillColor('#1e1b4b').font('Helvetica-Bold').fontSize(12).text('Quick-Reference Match Rules', 46, doc.y);
      doc.moveDown(0.35);

      const ensureSpace = (needed = 75) => {
        if (doc.y + needed > doc.page.height - 60) {
          doc.addPage();
          doc.y = 48;
        }
      };

      if (manualData.isAll) {
        const col1W = 160;
        const col2W = (contentW - col1W) / 2;

        // Table Header
        const headerY = doc.y;
        doc.rect(46, headerY, contentW, 22).fill('#312e81');
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
        doc.text('Rule / Setting', 52, headerY + 6, { width: col1W - 10, lineBreak: false });
        doc.text('Junior (UPCI JBQ)', 46 + col1W + 6, headerY + 6, { width: col2W - 10, lineBreak: false });
        doc.text('Senior (UPCI SBQ)', 46 + col1W + col2W + 6, headerY + 6, { width: col2W - 10, lineBreak: false });
        doc.y = headerY + 22;

        manualData.comparisonTable.forEach((row, idx) => {
          doc.font('Helvetica').fontSize(8.5);
          const h1 = doc.heightOfString(row.metric, { width: col1W - 12 });
          const h2 = doc.heightOfString(row.junior, { width: col2W - 12 });
          const h3 = doc.heightOfString(row.senior, { width: col2W - 12 });
          const rowH = Math.max(h1, h2, h3) + 10;

          ensureSpace(rowH + 8);
          const y = doc.y;
          doc.rect(46, y, contentW, rowH).fill(idx % 2 === 0 ? '#f8fafc' : '#eef2ff');
          doc.rect(46, y, contentW, rowH).strokeColor('#cbd5e1').lineWidth(0.5).stroke();

          doc.fillColor('#0f172a').font('Helvetica-Bold').text(row.metric, 52, y + 5, { width: col1W - 12 });
          doc.fillColor('#1e293b').font('Helvetica').text(row.junior, 46 + col1W + 6, y + 5, { width: col2W - 12 });
          doc.text(row.senior, 46 + col1W + col2W + 6, y + 5, { width: col2W - 12 });
          doc.y = y + rowH;
        });
      } else {
        const col1W = 175;
        const col2W = contentW - col1W;

        const headerY = doc.y;
        doc.rect(46, headerY, contentW, 22).fill('#312e81');
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
        doc.text('Rule / Setting', 52, headerY + 6, { width: col1W - 10, lineBreak: false });
        doc.text(`${manualData.shortLabel} Official Rule`, 46 + col1W + 6, headerY + 6, { width: col2W - 10, lineBreak: false });
        doc.y = headerY + 22;

        manualData.quickStats.forEach((stat, idx) => {
          doc.font('Helvetica').fontSize(8.8);
          const h1 = doc.heightOfString(stat.label, { width: col1W - 12 });
          const h2 = doc.heightOfString(stat.value, { width: col2W - 12 });
          const rowH = Math.max(h1, h2) + 10;

          ensureSpace(rowH + 8);
          const y = doc.y;
          doc.rect(46, y, contentW, rowH).fill(idx % 2 === 0 ? '#f8fafc' : '#eef2ff');
          doc.rect(46, y, contentW, rowH).strokeColor('#cbd5e1').lineWidth(0.5).stroke();

          doc.fillColor('#0f172a').font('Helvetica-Bold').text(stat.label, 52, y + 5, { width: col1W - 12 });
          doc.fillColor('#1e293b').font('Helvetica').text(stat.value, 46 + col1W + 6, y + 5, { width: col2W - 12 });
          doc.y = y + rowH;
        });
      }

      doc.moveDown(1);

      // Detailed Rule Sections
      for (const sec of manualData.sections) {
        ensureSpace(75);
        doc.fillColor('#1e1b4b').font('Helvetica-Bold').fontSize(11.5).text(sec.title, 46, doc.y, { width: contentW });
        if (sec.summary) {
          doc.fillColor('#4f46e5').font('Helvetica-Bold').fontSize(8.8).text(sec.summary, 46, doc.y + 1, { width: contentW });
        }
        doc.moveDown(0.25);

        for (const bullet of sec.bullets) {
          doc.font('Helvetica').fontSize(9.5);
          const bh = doc.heightOfString(`•  ${bullet}`, { width: contentW - 10 });
          ensureSpace(bh + 8);
          doc.fillColor('#1e293b').text(`•  ${bullet}`, 52, doc.y, {
            width: contentW - 10,
            lineGap: 2
          });
          doc.moveDown(0.22);
        }
        doc.moveDown(0.45);
      }

      // Page Footers
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i);
        doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(
          `${manualData.teamName} • ${manualData.shortLabel} UPCI Rule Manual • Page ${i + 1} of ${range.count}`,
          46,
          doc.page.height - 34,
          { width: contentW, align: 'center', lineBreak: false }
        );
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function makeTableCell(text, { bold = false, fill = null, color = '1E293B', widthPct = 50 } = {}) {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 90, bottom: 90, left: 130, right: 130 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: String(text || ''),
            bold,
            color,
            size: 20,
            font: 'Calibri'
          })
        ]
      })
    ]
  });
}

async function generateRuleManualDocxBuffer(manualData) {
  const borderStyle = { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' };
  const tableBorders = {
    top: borderStyle,
    bottom: borderStyle,
    left: borderStyle,
    right: borderStyle,
    insideHorizontal: borderStyle,
    insideVertical: borderStyle
  };

  let quickTable;
  if (manualData.isAll) {
    quickTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeTableCell('Rule / Setting', { bold: true, fill: '1E1B4B', color: 'FFFFFF', widthPct: 30 }),
            makeTableCell('Junior (UPCI JBQ)', { bold: true, fill: '1E1B4B', color: 'FFFFFF', widthPct: 35 }),
            makeTableCell('Senior (UPCI SBQ)', { bold: true, fill: '1E1B4B', color: 'FFFFFF', widthPct: 35 })
          ]
        }),
        ...manualData.comparisonTable.map((r, idx) =>
          new TableRow({
            children: [
              makeTableCell(r.metric, { bold: true, fill: idx % 2 === 0 ? 'F8FAFC' : 'EEF2FF', widthPct: 30 }),
              makeTableCell(r.junior, { fill: idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC', widthPct: 35 }),
              makeTableCell(r.senior, { fill: idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC', widthPct: 35 })
            ]
          })
        )
      ]
    });
  } else {
    quickTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeTableCell('Rule / Setting', { bold: true, fill: '1E1B4B', color: 'FFFFFF', widthPct: 35 }),
            makeTableCell(`${manualData.shortLabel} Official Rule`, { bold: true, fill: '1E1B4B', color: 'FFFFFF', widthPct: 65 })
          ]
        }),
        ...manualData.quickStats.map((stat, idx) =>
          new TableRow({
            children: [
              makeTableCell(stat.label, { bold: true, fill: idx % 2 === 0 ? 'F8FAFC' : 'EEF2FF', widthPct: 35 }),
              makeTableCell(stat.value, { fill: idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC', widthPct: 65 })
            ]
          })
        )
      ]
    });
  }

  const children = [
    new Paragraph({
      children: [
        new TextRun({
          text: `${manualData.teamName.toUpperCase()}  •  SWORD DRILLS`,
          bold: true,
          color: '4F46E5',
          size: 18,
          font: 'Calibri'
        })
      ],
      spacing: { after: 60 }
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [
        new TextRun({
          text: `UPCI Rule Manual: ${manualData.divisionLabel}`,
          bold: true,
          color: '1E1B4B',
          size: 38,
          font: 'Calibri'
        })
      ],
      spacing: { after: 80 }
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${manualData.seasonSummary}  |  Generated ${manualData.generatedDate}`,
          italics: true,
          color: '475569',
          size: 20,
          font: 'Calibri'
        })
      ],
      spacing: { after: 220 }
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [
        new TextRun({
          text: 'Quick-Reference Match Rules',
          bold: true,
          color: '1E1B4B',
          size: 26,
          font: 'Calibri'
        })
      ],
      spacing: { before: 80, after: 120 }
    }),
    quickTable
  ];

  for (const sec of manualData.sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [
          new TextRun({
            text: sec.title,
            bold: true,
            color: '1E1B4B',
            size: 25,
            font: 'Calibri'
          })
        ],
        spacing: { before: 260, after: 60 }
      })
    );

    if (sec.summary) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: sec.summary,
              bold: true,
              color: '4F46E5',
              size: 20,
              font: 'Calibri'
            })
          ],
          spacing: { after: 90 }
        })
      );
    }

    for (const bullet of sec.bullets) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: [
            new TextRun({
              text: bullet,
              color: '1E293B',
              size: 21,
              font: 'Calibri'
            })
          ],
          spacing: { after: 70 }
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: `${manualData.teamName} • Generated by Sword Drills`,
          italics: true,
          color: '64748B',
          size: 18,
          font: 'Calibri'
        })
      ],
      spacing: { before: 320 }
    })
  );

  const doc = new Document({
    creator: 'Sword Drills',
    title: `${manualData.divisionLabel} — Rule Manual`,
    sections: [{ children }]
  });

  return Packer.toBuffer(doc);
}

module.exports = {
  normalizeDivisionKey,
  getRuleManualData,
  generateRuleManualPdfBuffer,
  generateRuleManualDocxBuffer
};
