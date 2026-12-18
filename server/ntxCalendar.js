const LEGACY_PLACEHOLDER_NAMES = [
  'Season Kickoff Invitational',
  'District Extravaganza',
  'South Central Regional Tournament',
  'UPCI National Bible Quizzing Finals'
];

const NTX_UPCI_2027_TOURNAMENTS = [
  {
    date: '2027-01-22',
    name: 'NTX SBQ Tournament #1 (Jan 22–23)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'Early-Season Psalms Coverage (check NTX SBQ Coordinator)',
    arrival_time: 'All Day (Fri Jan 22 – Sat Jan 23; check coach updates)',
    notes: 'Official North Texas District UPCI Senior Bible Quizzing season opener (Fri Jan 22 – Sat Jan 23, 2027). Source: NTX UPCI District Calendar. NTX SBQ Coordinator: Tim & Marla Jacobs (brotmj@gmail.com).',
    packing_list: '2027 Lift Up Psalms Study Guide / Quiz Cards, Team Shirt, Water Bottle, Highlighter, Jacket'
  },
  {
    date: '2027-01-29',
    name: 'NTX JBQ Kick-Off (Jan 29–30)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Beginner, Junior',
    material_coverage: 'All Season Psalms Material (Kick-Off Coverage — check coach)',
    arrival_time: 'All Day (Fri Jan 29 – Sat Jan 30; check coach updates)',
    notes: 'Official North Texas District UPCI Junior Bible Quizzing Kick-Off (Fri Jan 29 – Sat Jan 30, 2027) for Beginner & Junior divisions. Source: NTX UPCI District Calendar.',
    packing_list: '2027 Psalms Verse Cards, Team Shirt, Water Bottle, Snacks, Jacket'
  },
  {
    date: '2027-02-20',
    name: 'NTX SBQ Tournament #2',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'Mid-Season Psalms Coverage (leading into South Central BQE)',
    arrival_time: 'All Day (Sat Feb 20; check coach updates)',
    notes: 'Official North Texas District UPCI Senior Bible Quizzing Tournament (Sat Feb 20, 2027). Note: Early registration for South Central BQE ends Sun Feb 21, 2027. Source: NTX UPCI District Calendar.',
    packing_list: '2027 Lift Up Study Guide / Cards, Team Shirt, Pens, Lunch Money, Water Bottle'
  },
  {
    date: '2027-02-26',
    name: 'NTX JBQ Tournament #1 (Feb 26–27)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Beginner, Junior',
    material_coverage: 'Mid-Season Psalms Coverage (leading into JBQ Extravaganza)',
    arrival_time: 'All Day (Fri Feb 26 – Sat Feb 27; check coach updates)',
    notes: 'Official North Texas District UPCI Junior Bible Quizzing Tournament (Fri Feb 26 – Sat Feb 27, 2027). Source: NTX UPCI District Calendar.',
    packing_list: '2027 Psalms Study Cards, Team Shirt, Water Bottle, Snacks, Lunch Money'
  },
  {
    date: '2027-03-11',
    name: 'South Central SBQ Extravaganza (Mar 11–13)',
    location: 'The Pentecostals of Alexandria — 2817 Rapides Ave., Alexandria, LA 71301',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'Psalms 3–34 (Intermediate 224 vv.) / Psalms 3–37 (Experienced 264 vv.)',
    arrival_time: 'Thu Mar 11 – Sat Mar 13 (BQE Rally Fri Mar 12 at 7:30 PM)',
    notes: 'UPCI South Central Bible Quiz Extravaganza hosted by Pastor Gentry Mangun at POA (poa.church/visit-poa). Early registration ends Sun Feb 21, 2027; registration closes Wed Mar 3, 2027. Source: NTX UPCI Calendar & seniorbiblequizzing.com.',
    packing_list: 'Overnight Bag, Dress Attire + Team Shirt, Lift Up Study Cards, Printed Unique Words Sheet, Phone Charger, Snacks'
  },
  {
    date: '2027-03-19',
    name: 'South Central JBQ Extravaganza (Mar 19–20)',
    location: 'The Pentecostals of Alexandria — 2817 Rapides Ave., Alexandria, LA 71301',
    divisions: 'Beginner, Junior',
    material_coverage: 'Psalms 3–37 (Extravaganza Coverage — Beginner & Junior)',
    arrival_time: 'All Day (Fri Mar 19 – Sat Mar 20; check coach updates)',
    notes: 'UPCI South Central Junior Bible Quizzing Extravaganza hosted at The Pentecostals of Alexandria (POA), Alexandria, LA. Source: NTX UPCI District Calendar.',
    packing_list: 'Overnight Bag, Team Shirt + Church Attire, 2027 Psalms Study Cards, Water Bottle, Snacks'
  },
  {
    date: '2027-04-03',
    name: 'NTX SBQ Tournament #3',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'Psalms 3–57 (Post-Extravaganza District Coverage)',
    arrival_time: 'All Day (Sat Apr 3; check coach updates)',
    notes: 'Official North Texas District UPCI Senior Bible Quizzing Tournament (Sat Apr 3, 2027). Source: NTX UPCI District Calendar.',
    packing_list: '2027 Lift Up Study Guide / Cards, Team Shirt, Pens, Water Bottle, Snacks'
  },
  {
    date: '2027-04-16',
    name: 'NTX JBQ Retreat (Apr 16–17)',
    location: 'North Texas District UPCI — Location TBD',
    divisions: 'Beginner, Junior',
    material_coverage: 'All Season Psalms Review & Fellowship',
    arrival_time: 'All Day (Fri Apr 16 – Sat Apr 17; check coach updates)',
    notes: 'Official North Texas District UPCI Junior Bible Quizzing Retreat (Fri Apr 16 – Sat Apr 17, 2027). Source: NTX UPCI District Calendar.',
    packing_list: 'Overnight Bag, Bible / Psalms Cards, Casual & Fellowship Clothes, Toiletries, Water Bottle'
  },
  {
    date: '2027-05-07',
    name: 'SBQ Bayou Blast Tournament (May 7–8)',
    location: 'Louisiana District Campgrounds — 5343 Pentecostal Way, Pineville, LA 71360',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'All Season Psalms Material (Late-Season Full Coverage)',
    arrival_time: 'All Day (Fri May 7 – Sat May 8; check coach updates)',
    notes: 'Annual UPCI SBQ Bayou Blast Tournament at Louisiana District UPCI Campgrounds in Pineville, LA. Great tune-up ahead of District Finals! Source: NTX UPCI Calendar & seniorbiblequizzing.com.',
    packing_list: 'Overnight Bag, Team Shirt, Lift Up Study Cards, Printed Chart Work, Water Bottle, Snacks'
  },
  {
    date: '2027-05-14',
    name: 'NTX JBQ Tournament #2 (May 14–15)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Beginner, Junior',
    material_coverage: 'All Season Psalms Material (Pre-Finals Coverage)',
    arrival_time: 'All Day (Fri May 14 – Sat May 15; check coach updates)',
    notes: 'Official North Texas District UPCI Junior Bible Quizzing Tournament (Fri May 14 – Sat May 15, 2027) — final district meet before JBQ District Finals. Source: NTX UPCI District Calendar.',
    packing_list: '2027 Psalms Study Cards, Team Shirt, Water Bottle, Lunch Money, Snacks'
  },
  {
    date: '2027-06-04',
    name: 'NTX SBQ District Finals (Jun 4–5)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'All Season Psalms Material (Intermediate 429 vv. / Experienced 530 vv.)',
    arrival_time: 'All Day (Fri Jun 4 – Sat Jun 5; check coach updates)',
    notes: 'Official North Texas District UPCI Senior Bible Quizzing District Finals (Fri Jun 4 – Sat Jun 5, 2027) — NABQT qualifier! Source: NTX UPCI District Calendar.',
    packing_list: 'Team Uniform / Dress Attire, 2027 Lift Up Full Quote Sheet, Extra Pens, Water Bottle, Snacks'
  },
  {
    date: '2027-06-11',
    name: 'NTX JBQ District Finals (Jun 11–12)',
    location: 'North Texas District UPCI — Host Church TBD',
    divisions: 'Beginner, Junior',
    material_coverage: 'All Season Psalms Material (Beginner & Junior Full Coverage)',
    arrival_time: 'All Day (Fri Jun 11 – Sat Jun 12; check coach updates)',
    notes: 'Official North Texas District UPCI Junior Bible Quizzing District Finals (Fri Jun 11 – Sat Jun 12, 2027) — NAJBQT qualifier! Source: NTX UPCI District Calendar.',
    packing_list: 'Team Uniform / Dress Attire, 2027 Psalms Study Cards, Water Bottle, Snacks, Jacket'
  },
  {
    date: '2027-07-17',
    name: 'UPCI JBQ Nationals — NAJBQT (Jul 17–22)',
    location: 'Chateau on the Lake — Branson, MO',
    divisions: 'Beginner, Junior',
    material_coverage: 'All Season Psalms Material (Full 2027 JBQ Coverage)',
    arrival_time: 'Sat Jul 17 – Thu Jul 22 (Check official NAJBQT itinerary)',
    notes: '2027 North American Junior Bible Quiz Tournament (NAJBQT) in Branson, MO. Source: NTX UPCI District Calendar & najbq.com.',
    packing_list: 'Full Week Luggage, Official Team Uniforms & Church Attire, 2027 Psalms Study Cards, Backup Buzzer Batteries, Snacks'
  },
  {
    date: '2027-07-23',
    name: 'UPCI SBQ Nationals — NABQT (Jul 23–27)',
    location: 'The Galt House Hotel — 140 N Fourth St., Louisville, KY 40202',
    divisions: 'Intermediate, Experienced',
    material_coverage: 'All Season Psalms Material (Intermediate 429 vv. / Experienced 530 vv.)',
    arrival_time: 'Fri Jul 23 (5:00 PM Officials / 7:00 PM General Orientation)',
    notes: '2027 North American Bible Quiz Tournament (NABQT) — expanded to 6 sessions (~1 hr 45 min from NAYC in Indianapolis). Sat–Mon quizzing starts 9:00 AM (8:45 AM Prayer). Finals & Awards Banquet Tue Jul 27 (banquet tickets close Sun Jul 18 midnight CT; $18/night hotel parking). Source: NTX UPCI Calendar & seniorbiblequizzing.com.',
    packing_list: 'Full Week Luggage, Official Team Uniforms & Banquet Attire, 2027 Lift Up Materials, Backup Buzzer Batteries, Phone Charger'
  }
];

function syncNtxUpci2027ForTeam(targetDb, teamId, { replaceLegacy = true } = {}) {
  let removedLegacy = 0;
  let inserted = 0;
  let skipped = 0;

  if (replaceLegacy) {
    const placeholders = LEGACY_PLACEHOLDER_NAMES.map(() => '?').join(',');
    const delRes = targetDb
      .prepare(
        `DELETE FROM tournaments
         WHERE team_id = ?
           AND name IN (${placeholders})
           AND material_coverage LIKE '%Acts%'`
      )
      .run(teamId, ...LEGACY_PLACEHOLDER_NAMES);
    removedLegacy = delRes.changes || 0;
  }

  const existingRows = targetDb
    .prepare('SELECT date, name FROM tournaments WHERE team_id = ?')
    .all(teamId);
  const existingKeys = new Set(existingRows.map((r) => `${r.date}|${r.name}`));

  const insertStmt = targetDb.prepare(`
    INSERT INTO tournaments (team_id, name, date, location, divisions, material_coverage, arrival_time, notes, packing_list)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const t of NTX_UPCI_2027_TOURNAMENTS) {
    const key = `${t.date}|${t.name}`;
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }
    insertStmt.run(
      teamId,
      t.name,
      t.date,
      t.location,
      t.divisions,
      t.material_coverage,
      t.arrival_time,
      t.notes,
      t.packing_list
    );
    existingKeys.add(key);
    inserted += 1;
  }

  return { inserted, skipped, removedLegacy };
}

module.exports = {
  LEGACY_PLACEHOLDER_NAMES,
  NTX_UPCI_2027_TOURNAMENTS,
  syncNtxUpci2027ForTeam
};
