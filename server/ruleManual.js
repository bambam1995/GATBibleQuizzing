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

const DEFAULT_JUNIOR = {
  id: 'junior',
  name: 'Junior (UPCI)',
  question_count: 20,
  points_correct: 20,
  points_error: -10,
  team_error_threshold: 3,
  foul_penalty: -5,
  foul_threshold: 2,
  quiz_out_correct: 4,
  error_out_errors: 3,
  third_quizzer_bonus: 10,
  fourth_quizzer_bonus: 10,
  fifth_quizzer_bonus: 10,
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
  team_error_threshold: 2,
  foul_penalty: -5,
  foul_threshold: 1,
  quiz_out_correct: 8,
  error_out_errors: 5,
  third_quizzer_bonus: 10,
  fourth_quizzer_bonus: 10,
  fifth_quizzer_bonus: 10,
  answer_timer_sec: 30,
  jump_timer_sec: 5,
  timeouts_per_team: 3,
  timeout_duration_sec: 30
};

const DIVISION_META = {
  beginner: {
    key: 'beginner',
    label: 'Beginner Sub-Division (Junior Division — UPCI JBQ)',
    shortLabel: 'Beginner',
    presetId: 'junior',
    trackLabel: 'Junior Division (Children\'s Ministries — Beginner / Junior)',
    ageCutoff: 'Age 8 or younger as of January 1 of the quiz year.',
    materialNote: 'Covers the Beginner subset of the official UPCI season scripture portion (cumulative foundation verses).'
  },
  junior: {
    key: 'junior',
    label: 'Junior Sub-Division (Junior Division — UPCI JBQ)',
    shortLabel: 'Junior',
    presetId: 'junior',
    trackLabel: 'Junior Division (Children\'s Ministries — Beginner / Junior)',
    ageCutoff: 'Ages 9–11 (11 or younger as of January 1 of the quiz year).',
    materialNote: 'Covers all Beginner verses plus the Junior expansion verses for the official UPCI season.'
  },
  intermediate: {
    key: 'intermediate',
    label: 'Intermediate Sub-Division (Senior Division — UPCI SBQ)',
    shortLabel: 'Intermediate',
    presetId: 'senior',
    trackLabel: 'Senior Division (Youth Ministries — Intermediate / Experienced)',
    ageCutoff: 'Ages 12–14 as of January 1, or ages 15–18 in their first year of Senior Bible Quizzing.',
    materialNote: 'Covers all Beginner & Junior verses plus Intermediate passages for the official UPCI season.'
  },
  experienced: {
    key: 'experienced',
    label: 'Experienced Sub-Division (Senior Division — UPCI SBQ)',
    shortLabel: 'Experienced',
    presetId: 'senior',
    trackLabel: 'Senior Division (Youth Ministries — Intermediate / Experienced)',
    ageCutoff: 'Ages 12–18 as of January 1 of the quiz year (Experienced sub-division).',
    materialNote: 'Covers the full official UPCI season scripture material (Beginner + Junior + Intermediate + Experienced).'
  },
  all: {
    key: 'all',
    label: 'All Divisions — Junior (Beginner / Junior) & Senior (Intermediate / Experienced)',
    shortLabel: 'All Divisions',
    presetId: 'all',
    trackLabel: 'Complete UPCI Reference: Junior (Beg/Jr) & Senior (Int/Exp)',
    ageCutoff: 'Junior Division: Beginner (≤8), Junior (9–11) • Senior Division: Intermediate (12–14 / 1st-yr), Experienced (12–18) on Jan 1.',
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
  return `+${p.third_quizzer_bonus} (3rd) / +${p.fourth_quizzer_bonus} (4th) / +${p.fifth_quizzer_bonus} (5th)`;
}

function getRuleManualData({ division, presets = [], teamName = 'UPCI Quiz Team', activeSeason = null, coachNotes = '' }) {
  const divisionKey = normalizeDivisionKey(division);
  const meta = DIVISION_META[divisionKey];

  const junior = { ...DEFAULT_JUNIOR, ...(presets.find((p) => p.id === 'junior') || {}) };
  const senior = { ...DEFAULT_SENIOR, ...(presets.find((p) => p.id === 'senior') || {}) };
  const activePreset = meta.presetId === 'senior' ? senior : junior;

  const isAll = divisionKey === 'all';
  const isSeniorTrack = meta.presetId === 'senior';

  const comparisonTable = [
    { metric: 'Regular Questions per Match', junior: `${junior.question_count} Questions`, senior: `${senior.question_count} Questions` },
    { metric: 'Question Point Values', junior: `10 / 20 / 30 pt (Default ${junior.points_correct} pt)`, senior: 'Q1–8: 10 pt • Q9–17: 20 pt • Q18–20: 30 pt' },
    { metric: 'Individual Quiz-Out Limit', junior: `${junior.quiz_out_correct} correct answers`, senior: `${senior.quiz_out_correct} correct answers (+10 bonus pts)` },
    { metric: 'Individual Error-Out Limit', junior: `${junior.error_out_errors} individual errors`, senior: `${senior.error_out_errors} individual errors` },
    { metric: 'Team Error Penalty', junior: `${junior.points_error} pts starting on team error #${junior.team_error_threshold}`, senior: `${senior.points_error} pts starting on team error #${junior.team_error_threshold}` },
    { metric: 'Foul Penalty & Threshold', junior: `${junior.foul_penalty} pts starting on foul #${junior.foul_threshold} (3 fouls = Foul Out)`, senior: `${senior.foul_penalty} pts starting on foul #${senior.foul_threshold} (3 fouls = Foul Out)` },
    { metric: 'Jump & Answer Timers', junior: `${junior.jump_timer_sec}s jump • ${junior.answer_timer_sec}s answer`, senior: `${senior.jump_timer_sec}s jump • ${senior.answer_timer_sec}s answer` },
    { metric: 'Team Timeouts Allowed', junior: `${junior.timeouts_per_team} timeouts (${junior.timeout_duration_sec}s each)`, senior: `${senior.timeouts_per_team} timeouts (${senior.timeout_duration_sec}s each)` },
    { metric: 'Multi-Quizzer Score Bonuses', junior: formatTeamBonuses(junior), senior: formatTeamBonuses(senior) }
  ];

  const quickStats = isAll
    ? comparisonTable.map((row) => ({
        label: row.metric,
        value: `Junior: ${row.junior}  |  Senior: ${row.senior}`
      }))
    : [
        { label: 'Division & Branch', value: `${meta.label}` },
        { label: 'Age Cutoff (Jan 1)', value: meta.ageCutoff },
        { label: 'Match Length', value: `${activePreset.question_count} Questions` },
        {
          label: 'Point Values',
          value: isSeniorTrack
            ? 'Tiered: Q1–8 = 10 pts • Q9–17 = 20 pts • Q18–20 = 30 pts'
            : `10 / 20 / 30 pt selectable (Preset base: +${activePreset.points_correct} pts)`
        },
        {
          label: 'Quiz-Out Rule',
          value: isSeniorTrack
            ? `${activePreset.quiz_out_correct} correct (+10 Quiz-Out Bonus)`
            : `${activePreset.quiz_out_correct} correct answers`
        },
        { label: 'Error-Out Rule', value: `${activePreset.error_out_errors} errors (quizzer leaves table)` },
        {
          label: 'Team Error Penalty',
          value: `${activePreset.points_error} pts starting at team error #${activePreset.team_error_threshold}`
        },
        {
          label: 'Foul Penalty & Limit',
          value: `${activePreset.foul_penalty} pts @ team/quizzer foul #${activePreset.foul_threshold} • 3 individual fouls = Foul-Out`
        },
        { label: 'Jump / Answer Clocks', value: `${activePreset.jump_timer_sec}s to jump • ${activePreset.answer_timer_sec}s to complete answer` },
        { label: 'Timeouts', value: `${activePreset.timeouts_per_team} per team (${activePreset.timeout_duration_sec}s each)` },
        { label: '3rd / 4th / 5th Quizzer Bonuses', value: formatTeamBonuses(activePreset) }
      ];

  const sections = [
    {
      id: 'overview',
      title: '1. Division Overview & Eligibility',
      summary: meta.trackLabel,
      bullets: [
        `Eligibility: ${meta.ageCutoff}`,
        `Scripture Material Scope: ${meta.materialNote}`,
        'Team Readiness Milestone: Quizzers should aim for at least 80% of their division material memorized before the first tournament of the season.',
        'Official Translation: All quoting, completion, and reference drills follow the exact King James Version (KJV) text adopted by UPCI Bible Quizzing.'
      ]
    },
    {
      id: 'match-structure',
      title: '2. Match Structure & Question Point Tiers',
      summary: isAll
        ? `Junior (${junior.question_count}Q) and Senior (${senior.question_count}Q) round progression`
        : `${activePreset.question_count} regular questions with tiered 10 / 20 / 30 point values`,
      bullets: isAll
        ? [
            `Senior Division (Intermediate / Experienced — SBQ): Standard ${senior.question_count}-question round divided into Q1–8 (10 pts each), Q9–17 (20 pts each), and Q18–20 (30 pts each).`,
            `Junior Division (Beginner / Junior — JBQ): ${junior.question_count}-question round supporting 10-, 20-, and 30-point tiered questions (coach/tournament preset default +${junior.points_correct} pts).`,
            'Bonus / Rebound Questions: When a team commits an error on a regular question, the opposing team receives a bonus/rebound opportunity worth half the regular point value without risking an error deduction.',
            'Overtime / Tie-Breaker: If teams are tied at the end of regulation questions, additional tie-breaker questions are asked until one team leads.'
          ]
        : isSeniorTrack
        ? [
            `Regulation Round: Consists of ${activePreset.question_count} questions split into three value tiers — Questions 1–8 (10 pts), Questions 9–17 (20 pts), and Questions 18–20 (30 pts).`,
            'Bonus / Rebound Opportunity: After a regular question error, the opposing team gets an opportunity to answer for half of the question\'s point value (5, 10, or 15 pts) with no team error penalty on a miss.',
            'Tie-Breaker Play: Ties at the end of Question 20 are broken by sudden-death / overtime questions following standard Senior jumping and scoring rules.'
          ]
        : [
            `Regulation Round: Consists of ${activePreset.question_count} questions with 10-, 20-, and 30-point tiers (preset base +${activePreset.points_correct} pts).`,
            'Bonus / Rebound Opportunity: If a quizzer misses a regular question, the opposing team receives a bonus chance worth half the question\'s value (+5 / +10 / +15 pts) with no negative penalty for missing.',
            'Tie-Breaker Play: Any tie after the final regulation question is resolved with overtime questions until a winner is determined.'
          ]
    },
    {
      id: 'question-types',
      title: '3. Question Types, Jumping & Interruptions',
      summary: `${activePreset.jump_timer_sec}s jump window and ${activePreset.answer_timer_sec}s answer clock`,
      bullets: [
        'Direct Questions: Standard WH-questions answered directly from the scripture material.',
        'Quotations & Completions: Must be quoted word-perfect from the KJV text without adding, omitting, or transposing words; Completions require seamlessly picking up where the Quizmaster stopped.',
        'According-To & Reference Questions: Identify exact facts tied to a stated chapter/verse reference or pinpoint the chapter/verse where an event or phrase occurs.',
        `Jump & Answer Timers: Once the Quizmaster finishes reading the question, quizzers have ${activePreset.jump_timer_sec} seconds to jump. Once recognized, the quizzer has ${activePreset.answer_timer_sec} seconds to begin and complete the answer.`,
        'Interruptions: When a quizzer jumps before the Quizmaster finishes reading ("Interruption"), the quizzer must accurately complete the remainder of the question if required and give the correct answer without external help.'
      ]
    },
    {
      id: 'scoring-outs',
      title: '4. Scoring, Bonuses, Quiz-Outs & Error-Outs',
      summary: isAll
        ? `Junior QO: ${junior.quiz_out_correct} / EO: ${junior.error_out_errors} • Senior QO: ${senior.quiz_out_correct} (+10) / EO: ${senior.error_out_errors}`
        : `Quiz-Out at ${activePreset.quiz_out_correct} correct • Error-Out at ${activePreset.error_out_errors} errors`,
      bullets: isAll
        ? [
            `Senior Quiz-Out: A quizzer who answers ${senior.quiz_out_correct} regular questions correctly quizzes out, leaves the table, and earns a +10 point Quiz-Out Bonus for their team.`,
            `Junior Quiz-Out: A quizzer who answers ${junior.quiz_out_correct} regular questions correctly quizzes out and exits the active table for a substitute.`,
            `Error-Out: Junior quizzers error out on their ${junior.error_out_errors}rd individual error; Senior quizzers error out on their ${senior.error_out_errors}th individual error and must leave the table.`,
            `Team Error Penalties: Junior deducts ${junior.points_error} pts beginning on team error #${junior.team_error_threshold}; Senior deducts ${senior.points_error} pts beginning on team error #${senior.team_error_threshold}.`,
            `Multi-Quizzer Team Bonuses: Additional points are awarded when a team\'s 3rd (+${junior.third_quizzer_bonus}/${senior.third_quizzer_bonus}), 4th (+${junior.fourth_quizzer_bonus}/${senior.fourth_quizzer_bonus}), and 5th (+${junior.fifth_quizzer_bonus}/${senior.fifth_quizzer_bonus}) distinct quizzers score correctly.`
          ]
        : [
            isSeniorTrack
              ? `Quiz-Out (${activePreset.quiz_out_correct} Correct): Answering ${activePreset.quiz_out_correct} questions correctly completes the quizzer\'s match and awards a +10 Quiz-Out Bonus to the team.`
              : `Quiz-Out (${activePreset.quiz_out_correct} Correct): Answering ${activePreset.quiz_out_correct} questions correctly quizzes the player out with no further active jumps in that match.`,
            `Error-Out (${activePreset.error_out_errors} Errors): Accumulating ${activePreset.error_out_errors} individual errors removes the quizzer from the active bench/table for the remainder of the match.`,
            `Team Error Deductions: Errors deduct ${activePreset.points_error} points from the team score starting on team error #${activePreset.team_error_threshold}.`,
            `Multi-Quizzer Team Bonuses: Scoring with multiple active quizzers awards ${formatTeamBonuses(activePreset)}.`
          ]
    },
    {
      id: 'fouls',
      title: '5. Fouls & Conduct Penalties',
      summary: isAll
        ? `Junior: ${junior.foul_penalty} @ foul #${junior.foul_threshold} • Senior: ${senior.foul_penalty} @ foul #${senior.foul_threshold} • 3 fouls = Foul-Out`
        : `${activePreset.foul_penalty} pts @ foul #${activePreset.foul_threshold} • 3 individual fouls = Foul-Out`,
      bullets: [
        'Jump Foul / Anticipation: Jumping before the Quizmaster signals/begins or triggering the pad prematurely without proper start.',
        'Talking / Mouthing / Helping: Any mouthing of words, whispering, hand signals, or coaching toward an active teammate while the question/answer is live.',
        'Out of Seat / Seat Contact: Leaving the pad/seat prematurely, touching the pad illegally, or standing before proper recognition.',
        'Interference & Improper Timeouts: Calling an invalid timeout, contesting out of order, or disrupting the quiz room.',
        isAll
          ? `Foul Point Deduction & Foul-Out: Junior deducts ${junior.foul_penalty} pts starting on foul #${junior.foul_threshold}; Senior deducts ${senior.foul_penalty} pts starting on foul #${senior.foul_threshold} (every foul). In ALL divisions, 3 individual fouls result in an automatic Foul-Out from the match.`
          : `Foul Point Deduction & Foul-Out: ${activePreset.foul_penalty} points are deducted starting on foul #${activePreset.foul_threshold}. Any quizzer reaching 3 individual fouls fouls out of the match and must be substituted.`
      ]
    },
    {
      id: 'timeouts-appeals',
      title: '6. Timeouts, Substitutions & Coach Appeals',
      summary: isAll
        ? `Junior: ${junior.timeouts_per_team}×${junior.timeout_duration_sec}s • Senior: ${senior.timeouts_per_team}×${senior.timeout_duration_sec}s`
        : `${activePreset.timeouts_per_team} timeouts (${activePreset.timeout_duration_sec}s each)`,
      bullets: [
        isAll
          ? `Timeouts Allowed: Junior teams receive ${junior.timeouts_per_team} timeouts (${junior.timeout_duration_sec}s each); Senior teams receive ${senior.timeouts_per_team} timeouts (${senior.timeout_duration_sec}s each) per regulation match.`
          : `Timeouts Allowed: Each team receives ${activePreset.timeouts_per_team} official timeouts per match lasting ${activePreset.timeout_duration_sec} seconds each.`,
        'Substitutions: Coaches may substitute eligible bench quizzers during timeouts or immediately following a quiz-out, error-out, or foul-out.',
        'Challenges & Appeals: Only the Head Coach or Captain (per tournament protocol) may respectfully raise an appeal/challenge immediately after a ruling and before the next question is read. Once the next question begins or a timeout is called, prior rulings stand.'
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
          ? 'Senior Chart Work Focus: Track Numbers, People, Places, Lists, Questions (?), Direct Quotes ("said"/"saith"), and Exclamations / Selah in chapter folders.'
          : 'Junior Chart Work Focus: Focus on Numbers, People, Places, Lists, and Unique Beginnings organized by chapter folder.'
      ]
    }
  ];

  const trimmedNotes = String(coachNotes || '').trim();
  if (trimmedNotes) {
    sections.push({
      id: 'coach-notes',
      title: '8. Team / District Coach Notes',
      summary: 'Custom guidelines added by your Head Coach',
      bullets: trimmedNotes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    });
  }

  sections.push({
    id: 'authority',
    title: trimmedNotes ? '9. Official UPCI Authority Note' : '8. Official UPCI Authority Note',
    summary: 'Rulebook precedence & live team preset sync',
    bullets: [
      'Scoring numbers, timer durations, and thresholds in this manual reflect your team\'s live Coach Preset configuration in QuizOut Hub.',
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
          Author: `${manualData.teamName} (QuizOut Hub)`,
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
        `${manualData.teamName.toUpperCase()}  •  QUIZOUT HUB`,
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
          text: `${manualData.teamName.toUpperCase()}  •  QUIZOUT HUB`,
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
          text: `${manualData.teamName} • Generated by QuizOut Hub`,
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
    creator: 'QuizOut Hub',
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
