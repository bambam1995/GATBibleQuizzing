// Pure ES-module UPCI 2027 division rules & question generator engine
// Shared by QuizmasterBuzzerGame, QuotationCompletionGame, AccordingToMatchGame,
// UpciRefereeGame, and the Games Hub "How [Division] Questions Work" guide.

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function cleanToken(raw) {
  return String(raw || '')
    .replace(/[.,;:!?"'()—–[\]-]/g, '')
    .trim()
    .toLowerCase();
}

function formatSpokenRef(verse) {
  if (!verse) return '';
  if (verse.book && verse.chapter && verse.verse) {
    return `${verse.book} chapter ${verse.chapter}, verse ${verse.verse}`;
  }
  return String(verse.reference || '');
}

function formatPairSpokenRef(v1, v2) {
  if (!v1 || !v2) return '';
  if (v1.book && v1.chapter && v1.verse && v2.verse) {
    return `${v1.book} chapter ${v1.chapter}, verses ${v1.verse} and ${v2.verse}`;
  }
  return `${v1.reference} and ${v2.reference}`;
}

export function getDivisionConfig(divisionScope = 'All') {
  const raw = String(divisionScope || 'All').trim().toLowerCase();
  if (raw === 'beginner' || raw === 'beg') {
    return {
      key: 'beginner',
      label: 'Beginner',
      track: 'jbq',
      trackName: 'Junior Division (JBQ)',
      ageLabel: '≤ 8 yrs (Dec 31)',
      matchQuestions: 15,
      quizOutAt: 6,
      errorOutAt: 5,
      tiers: 'Q1–6: 10pt • Q7–12: 20pt • Q13–15: 30pt',
      forfeitLimit: '15 min',
      allowStandaloneCrossRef: false,
      allowConsecutiveCrossRefQuote: true,
      maxMultiPart: 3,
      hasPoi: false,
      defaultQuoteInput: 'phrases',
      allowedQuestionTypes: [
        'Direct',
        'Quotation',
        'Quotation Completion',
        '2/3-Part',
        '2-Verse Cross-Ref Quotation'
      ],
      excludedNote:
        'Standalone Cross-Reference Direct/Multi-Part questions are excluded in Beginner; only 2-verse consecutive Cross-Ref Quotations are used.',
      phrasingExamples: [
        {
          type: 'Direct',
          example: '“Question number 1 is worth 10 points. Question. According to Psalms chapter 23, verse 1, the LORD is my what?”'
        },
        {
          type: 'Quotation Completion',
          example: '“Question number 3 is a Quotation Completion Question worth 10 points. Question. The LORD is my shepherd…”'
        },
        {
          type: 'Two-Part',
          example: '“Question number 8 is a Two-Part Question worth 20 points. Question. …”'
        },
        {
          type: '2-Verse Cross-Ref Quote',
          example: '“Question number 15 is a Cross Reference Quotation Question worth 30 points. Question. Quote Psalms chapter 1, verses 1 and 2.”'
        }
      ]
    };
  }

  if (raw === 'junior' || raw === 'jbq') {
    return {
      key: 'junior',
      label: 'Junior',
      track: 'jbq',
      trackName: 'Junior Division (JBQ)',
      ageLabel: '≤ 11 yrs (Dec 31)',
      matchQuestions: 15,
      quizOutAt: 6,
      errorOutAt: 5,
      tiers: 'Q1–6: 10pt • Q7–12: 20pt • Q13–15: 30pt',
      forfeitLimit: '15 min',
      allowStandaloneCrossRef: true,
      allowConsecutiveCrossRefQuote: true,
      maxMultiPart: 4,
      hasPoi: false,
      defaultQuoteInput: 'phrases',
      allowedQuestionTypes: [
        'Direct',
        'Quotation',
        'Quotation Completion',
        '2/3/4-Part',
        'Cross-Reference',
        '2-Verse Cross-Ref Quotation'
      ],
      excludedNote: '',
      phrasingExamples: [
        {
          type: 'Direct',
          example: '“Question number 1 is worth 10 points. Question. According to Psalms chapter 23, verse 1, what…”'
        },
        {
          type: 'Quotation Completion',
          example: '“Question number 3 is a Quotation Completion Question worth 10 points. Question. Blessed is the man…”'
        },
        {
          type: 'Three/Four-Part',
          example: '“Question number 13 is a Four-Part Question worth 30 points. Question. Who… what… where… when?”'
        },
        {
          type: 'Cross Reference',
          example: '“Question number 14 is a Cross Reference Question worth 30 points. Question. Which verses in Psalms mention…”'
        }
      ]
    };
  }

  if (raw === 'intermediate' || raw === 'int') {
    return {
      key: 'intermediate',
      label: 'Intermediate',
      track: 'sbq',
      trackName: 'Senior Division (SBQ)',
      ageLabel: '12–14 (or 15–18 rookies)',
      matchQuestions: 20,
      quizOutAt: 8,
      errorOutAt: 5,
      tiers: 'Q1–8: 10pt • Q9–17: 20pt • Q18–20: 30pt',
      forfeitLimit: '30 min',
      allowStandaloneCrossRef: true,
      allowConsecutiveCrossRefQuote: true,
      maxMultiPart: 4,
      hasPoi: false,
      defaultQuoteInput: 'typing',
      allowedQuestionTypes: [
        'Direct',
        'Two (or more) Part',
        'Quotation',
        'Quotation Completion',
        'Cross-Reference'
      ],
      excludedNote: '',
      phrasingExamples: [
        {
          type: 'Direct',
          example: '“Question number 1 is worth 10 points. Question. According to Psalms chapter 23, verse 1, the LORD is my what?”'
        },
        {
          type: 'Two (or more) Part',
          example: '“Question number 9 is a Two-Part Question worth 20 points. Question. What… and locate this verse?”'
        },
        {
          type: 'Quotation',
          example: '“Question number 12 is a Quotation Question worth 20 points. Question. Quote the verse of Psalms that…”'
        },
        {
          type: 'Cross Reference',
          example: '“Question number 18 is a Cross Reference Question worth 30 points. Question. …”'
        }
      ]
    };
  }

  const isAll = raw === 'all' || raw === '';
  return {
    key: 'experienced',
    label: isAll ? 'All Divisions' : 'Experienced',
    track: 'sbq',
    trackName: 'Senior Division (SBQ)',
    ageLabel: isAll ? 'All ages (JBQ & SBQ)' : '12–18 yrs (Dec 31)',
    matchQuestions: 20,
    quizOutAt: 8,
    errorOutAt: 5,
    tiers: 'Q1–8: 10pt • Q9–17: 20pt • Q18–20: 30pt',
    forfeitLimit: '30 min',
    allowStandaloneCrossRef: true,
    allowConsecutiveCrossRefQuote: true,
    maxMultiPart: 4,
    hasPoi: true,
    defaultQuoteInput: 'typing',
    allowedQuestionTypes: [
      'Direct',
      'Two (or more) Part',
      'Quotation',
      'Quotation Completion',
      'Cross-Reference',
      'Points of Interpretation (PoI)'
    ],
    excludedNote: '',
    phrasingExamples: [
      {
        type: 'Direct',
        example: '“Question number 1 is worth 10 points. Question. According to Psalms chapter 1, verse 1, who…”'
      },
      {
        type: 'Quotation Completion',
        example: '“Question number 5 is a Quotation Completion Question worth 10 points. Question. The LORD is my shepherd…”'
      },
      {
        type: 'Multi-Part',
        example: '“Question number 14 is a Three-Part Question worth 20 points. Question. …”'
      },
      {
        type: 'Cross Reference & PoI',
        example: '“Question number 19 is a Cross Reference Question worth 30 points. Question. …” (PoI clarifies pronouns, phrases = 2+ words & grammar.)'
      }
    ]
  };
}

export function getQuestionPoints(qNum, track = 'jbq') {
  const n = Number(qNum) || 1;
  if (track === 'sbq') {
    if (n <= 8) return 10;
    if (n <= 17) return 20;
    if (n <= 20) return 30;
    if (n <= 28) return 20;
    return 10;
  }
  if (n <= 6) return 10;
  if (n <= 12) return 20;
  if (n <= 15) return 30;
  return 20;
}

export function formatQuizmasterIntro(qNum, points, officialType = 'Direct') {
  const t = String(officialType || 'Direct').trim();
  const isDirect = !t || t.toLowerCase() === 'direct' || t.toLowerCase() === 'question';
  const introText = isDirect
    ? `Question number ${qNum} is worth ${points} points. Question.`
    : `Question number ${qNum} is a ${t} Question worth ${points} points. Question.`;
  const introWords = introText.split(/\s+/).filter(Boolean);
  return { introText, introWords };
}

export function findConsecutiveVersePairs(verses = []) {
  const sorted = [...verses].sort((a, b) => {
    const ba = String(a.book || '');
    const bb = String(b.book || '');
    if (ba !== bb) return ba.localeCompare(bb);
    if ((a.chapter || 0) !== (b.chapter || 0)) return (a.chapter || 0) - (b.chapter || 0);
    return (a.verse || 0) - (b.verse || 0);
  });

  const allPairs = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const v1 = sorted[i];
    const v2 = sorted[i + 1];
    if (
      v1.book === v2.book &&
      Number(v1.chapter) === Number(v2.chapter) &&
      Number(v2.verse) === Number(v1.verse) + 1
    ) {
      const wc =
        String(v1.text || '').split(/\s+/).filter(Boolean).length +
        String(v2.text || '').split(/\s+/).filter(Boolean).length;
      allPairs.push({ v1, v2, wordCount: wc });
    }
  }

  const shortPairs = allPairs.filter((p) => p.wordCount <= 45);
  return shortPairs.length >= 2 ? shortPairs : allPairs;
}

export function splitVerseIntoClauses(text = '') {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const rawParts = cleaned
    .split(/(?<=[;:,?!.])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Merge tiny fragments (< 3 words) into neighbors for readable clauses
  const merged = [];
  for (const part of rawParts) {
    const wc = part.split(/\s+/).filter(Boolean).length;
    if (merged.length > 0 && (wc < 3 || merged[merged.length - 1].split(/\s+/).filter(Boolean).length < 3)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }

  if (merged.length <= 1) {
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length >= 6) {
      const mid = Math.ceil(words.length / 2);
      return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
  }
  return merged;
}

function buildPhraseChunks(words = [], targetChunkSize = 4) {
  if (words.length <= targetChunkSize) {
    return words.length ? [words.join(' ')] : [];
  }
  const chunks = [];
  let i = 0;
  while (i < words.length) {
    const remaining = words.length - i;
    let size = targetChunkSize;
    if (remaining <= targetChunkSize + 1) {
      size = remaining;
    } else if (remaining === targetChunkSize + 2) {
      size = Math.ceil(remaining / 2);
    }
    chunks.push(words.slice(i, i + size).join(' '));
    i += size;
  }
  return chunks;
}

function shortSnippet(text = '', maxWords = 8) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return `${words.slice(0, maxWords).join(' ')}…`;
}

function pickDistinct(items, count, excludeFn) {
  const pool = shuffle(items.filter((x) => !excludeFn(x)));
  const out = [];
  const seen = new Set();
  for (const it of pool) {
    const k = typeof it === 'string' ? it.toLowerCase() : JSON.stringify(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
    if (out.length >= count) break;
  }
  return out;
}

function normalizeUploadedType(rawType = '') {
  const s = String(rawType || '').toLowerCase();
  if (s.includes('cross') && s.includes('quot')) return 'Cross Reference Quotation';
  if (s.includes('cross')) return 'Cross Reference';
  if (s.includes('completion') || s.includes('finish')) return 'Quotation Completion';
  if (s.includes('quot')) return 'Quotation';
  if (s.includes('four') || s.includes('4')) return 'Four-Part';
  if (s.includes('three') || s.includes('3')) return 'Three-Part';
  if (s.includes('two') || s.includes('2') || s.includes('multi')) return 'Two-Part';
  return 'Direct';
}

function buildUniqueMap(uniqueBeginnings) {
  const map = new Map();
  const list = Array.isArray(uniqueBeginnings?.items)
    ? uniqueBeginnings.items
    : Array.isArray(uniqueBeginnings)
    ? uniqueBeginnings
    : [];
  for (const item of list) {
    if (item?.verse_id != null) {
      map.set(Number(item.verse_id), item);
    }
  }
  return map;
}

export function buildBuzzerQuestionDeck({
  verses = [],
  concordance = null,
  uniqueBeginnings = null,
  divisionScope = 'All',
  count = 10,
  uploadedQuestions = null
}) {
  const config = getDivisionConfig(divisionScope);
  const targetCount = Math.max(1, Number(count) || config.matchQuestions);

  // Uploaded Question Set mode
  if (Array.isArray(uploadedQuestions) && uploadedQuestions.length > 0) {
    const validUploaded = uploadedQuestions.filter((q) => q && q.question && q.answer);
    if (validUploaded.length > 0) {
      const selected = shuffle(validUploaded).slice(0, Math.min(targetCount, validUploaded.length));
      const allAnswers = validUploaded.map((q) => String(q.answer).trim()).filter(Boolean);
      const fallbackTexts = verses.map((v) => shortSnippet(v.text, 10)).filter(Boolean);

      return selected.map((q, idx) => {
        const qNum = idx + 1;
        const points = [10, 20, 30].includes(Number(q.points))
          ? Number(q.points)
          : getQuestionPoints(qNum, config.track);
        const officialType = normalizeUploadedType(q.type);
        const { introText, introWords } = formatQuizmasterIntro(qNum, points, officialType);
        const answer = String(q.answer).trim();

        let decoys = pickDistinct(allAnswers, 3, (a) => cleanToken(a) === cleanToken(answer));
        if (decoys.length < 3) {
          const extra = pickDistinct(
            fallbackTexts,
            3 - decoys.length,
            (a) => cleanToken(a) === cleanToken(answer) || decoys.some((d) => cleanToken(d) === cleanToken(a))
          );
          decoys = [...decoys, ...extra];
        }
        while (decoys.length < 3) {
          decoys.push(`(Option ${decoys.length + 2})`);
        }

        const matchedVerse = q.reference
          ? verses.find((v) => String(v.reference).toLowerCase() === String(q.reference).toLowerCase())
          : null;

        return {
          id: `buz-up-${q.id || idx}-${Date.now()}`,
          qNum,
          points,
          officialType,
          introText,
          introWords,
          bodyText: String(q.question).trim(),
          fullPrompt: `${introText} ${String(q.question).trim()}`,
          options: shuffle([answer, ...decoys]),
          answer,
          verseIds: matchedVerse ? [matchedVerse.id] : [],
          reference: q.reference || matchedVerse?.reference || 'Uploaded Question Set',
          fullVerseText: matchedVerse?.text || '',
          explanation: `Official uploaded answer: "${answer}"`
        };
      });
    }
  }

  if (!Array.isArray(verses) || verses.length === 0) return [];

  const ubMap = buildUniqueMap(uniqueBeginnings);
  const consecutivePairs = findConsecutiveVersePairs(verses);
  const scopedIds = new Set(verses.map((v) => Number(v.id)));
  const oneXByVerse = new Map();
  for (const e of concordance?.oneX || []) {
    const hit = e?.refs?.[0];
    if (hit && scopedIds.has(Number(hit.verse_id)) && !oneXByVerse.has(Number(hit.verse_id))) {
      oneXByVerse.set(Number(hit.verse_id), e);
    }
  }
  const crossRefEntries = [
    ...(concordance?.twoX || []),
    ...(concordance?.threeX || [])
  ].filter(
    (e) =>
      e?.refs?.length >= 2 &&
      e.refs.some((r) => scopedIds.has(Number(r.verse_id)))
  );

  const allowedTypes = ['Direct', 'Quotation Completion', 'Quotation', 'Two-Part'];
  if (config.maxMultiPart >= 3) allowedTypes.push('Three-Part');
  if (config.allowStandaloneCrossRef && crossRefEntries.length > 0 && verses.length >= 4) {
    allowedTypes.push('Cross Reference');
  }
  if (config.allowConsecutiveCrossRefQuote && consecutivePairs.length > 0 && verses.length >= 4) {
    allowedTypes.push('Cross Reference Quotation');
  }

  const deck = [];
  const usedVerseIds = new Set();

  for (let i = 0; i < targetCount; i++) {
    const qNum = i + 1;
    const points = getQuestionPoints(qNum, config.track);
    let pickedType = allowedTypes[i % allowedTypes.length];

    // Prefer fresh verses
    const freshPool = verses.filter((v) => !usedVerseIds.has(v.id));
    const vPool = freshPool.length > 0 ? freshPool : verses;
    const v = vPool[Math.floor(Math.random() * vPool.length)];
    usedVerseIds.add(v.id);

    const words = String(v.text || '').trim().split(/\s+/).filter(Boolean);
    const clauses = splitVerseIntoClauses(v.text);
    const ub = ubMap.get(Number(v.id));

    let card = null;

    if (pickedType === 'Cross Reference' && config.allowStandaloneCrossRef && crossRefEntries.length > 0) {
      const entry = crossRefEntries[Math.floor(Math.random() * crossRefEntries.length)];
      const answerRefs = entry.refs.map((r) => r.reference);
      const answer = answerRefs.slice(0, 2).join(' & ') + (answerRefs.length > 2 ? ` & ${answerRefs[2]}` : '');
      const decoys = [];
      for (let d = 0; d < 3; d++) {
        const pair = pickDistinct(verses, Math.min(entry.refs.length, 3), (x) => answerRefs.includes(x.reference));
        if (pair.length >= 2) {
          const label = pair.map((p) => p.reference).join(' & ');
          if (!decoys.includes(label) && label !== answer) decoys.push(label);
        }
      }
      while (decoys.length < 3) {
        const fb = verses[Math.floor(Math.random() * verses.length)]?.reference || 'Psalms 1:1';
        if (!decoys.includes(fb) && fb !== answer) decoys.push(fb);
      }
      card = {
        officialType: 'Cross Reference',
        bodyText: `In our ${config.label} study, which ${entry.refs.length} verses contain the word "${entry.display}"?`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: entry.refs.map((r) => r.verse_id),
        reference: answer,
        fullVerseText: entry.refs.map((r) => `${r.reference}: ${r.text}`).join(' | '),
        explanation: `"${entry.display}" is a ${entry.count}x word appearing in: ${answerRefs.join(', ')}.`
      };
    } else if (
      pickedType === 'Cross Reference Quotation' &&
      consecutivePairs.length > 0 &&
      verses.length >= 4
    ) {
      const pairObj = consecutivePairs[Math.floor(Math.random() * consecutivePairs.length)];
      const answer = `${shortSnippet(pairObj.v1.text, 5)} / ${shortSnippet(pairObj.v2.text, 5)}`;
      const otherPairs = pickDistinct(
        consecutivePairs,
        3,
        (p) => p.v1.id === pairObj.v1.id
      );
      let decoys = otherPairs.map((p) => `${shortSnippet(p.v1.text, 5)} / ${shortSnippet(p.v2.text, 5)}`);
      if (decoys.length < 3) {
        const extra = pickDistinct(verses, 3 - decoys.length, (x) => x.id === pairObj.v1.id || x.id === pairObj.v2.id);
        decoys = [...decoys, ...extra.map((x) => shortSnippet(x.text, 8))];
      }
      card = {
        officialType: 'Cross Reference Quotation',
        bodyText: `Quote ${formatPairSpokenRef(pairObj.v1, pairObj.v2)}.`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [pairObj.v1.id, pairObj.v2.id],
        reference: `${pairObj.v1.reference}–${pairObj.v2.verse}`,
        fullVerseText: `${pairObj.v1.reference}: ${pairObj.v1.text}  ${pairObj.v2.reference}: ${pairObj.v2.text}`,
        explanation: `2-verse consecutive Cross-Reference Quotations are allowed in ALL 4 UPCI divisions (including Beginner).`
      };
    } else if (pickedType === 'Quotation Completion' && words.length >= 6) {
      const stemLen = Math.min(Math.max(3, Math.floor(words.length * 0.35)), 6);
      const stem = words.slice(0, stemLen).join(' ');
      const remainderWords = words.slice(stemLen);
      const answer = shortSnippet(remainderWords.join(' '), 8);
      const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => {
        const xw = String(x.text || '').split(/\s+/).filter(Boolean);
        const start = Math.min(3, Math.max(0, xw.length - 5));
        return shortSnippet(xw.slice(start).join(' '), 8);
      });
      card = {
        officialType: 'Quotation Completion',
        bodyText: `${stem}…`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: `Finish word-for-word from the next syllable/word or restart at the beginning of ${v.reference}.`
      };
    } else if (pickedType === 'Quotation') {
      const oneX = oneXByVerse.get(Number(v.id));
      const answer = shortSnippet(v.text, 9);
      const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => shortSnippet(x.text, 9));
      const prompt = oneX
        ? `Quote the verse in ${v.book} that contains the word "${oneX.display}".`
        : `Quote ${formatSpokenRef(v)}.`;
      card = {
        officialType: 'Quotation',
        bodyText: prompt,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: ub
          ? `Unique beginning: "${ub.uniqueBeginning}" — must be quoted word-for-word with no extra exposition.`
          : `Quotations must be word-for-word from the KJV Apostolic Study Bible.`
      };
    } else if ((pickedType === 'Two-Part' || pickedType === 'Three-Part') && clauses.length >= 2) {
      const partCount = pickedType === 'Three-Part' && clauses.length >= 3 ? 3 : 2;
      const officialType = partCount === 3 ? 'Three-Part' : 'Two-Part';
      const usedClauses = clauses.slice(0, partCount);
      const answer = usedClauses.map((c, idx) => `(${idx + 1}) ${shortSnippet(c, 5)}`).join('  ');
      const decoys = [];
      const otherVerses = pickDistinct(verses, 6, (x) => x.id === v.id);
      for (let d = 0; d < 3; d++) {
        const poolClauses = [];
        for (let p = 0; p < partCount; p++) {
          const ov = otherVerses[(d + p) % otherVerses.length] || verses[0];
          const oc = splitVerseIntoClauses(ov.text);
          poolClauses.push(oc[p % oc.length] || shortSnippet(ov.text, 5));
        }
        const opt = poolClauses.map((c, idx) => `(${idx + 1}) ${shortSnippet(c, 5)}`).join('  ');
        if (!decoys.includes(opt) && opt !== answer) decoys.push(opt);
      }
      while (decoys.length < 3) {
        decoys.push(`(1) ${shortSnippet(v.text, 4)}  (2) ...`);
      }
      card = {
        officialType,
        bodyText: `According to ${formatSpokenRef(v)}, what are the ${partCount === 3 ? 'three' : 'two'} opening parts of this verse in order?`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: `${officialType} questions count each interrogative/directive and must be answered clearly in order.`
      };
    } else {
      // Direct ("According to...")
      const isQuestionVerse = String(v.text || '').includes('?');
      if (isQuestionVerse) {
        const qMatches = String(v.text).match(/[^.!?;]*\?/g);
        const answer = (qMatches && qMatches[0] ? qMatches[0] : v.text).trim();
        const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => {
          const xm = String(x.text).match(/[^.!?;]*\?/g);
          return (xm && xm[0] ? xm[0] : shortSnippet(x.text, 10)).trim();
        });
        card = {
          officialType: 'Direct',
          bodyText: `According to ${formatSpokenRef(v)}, what question is asked?`,
          options: shuffle([answer, ...decoys]),
          answer,
          verseIds: [v.id],
          reference: v.reference,
          fullVerseText: v.text,
          explanation: `UPCI Rule: Question answers must include the ENTIRE sentence ending at "?" (not just a fragment).`
        };
      } else {
        const half = Math.max(2, Math.min(6, Math.floor(words.length / 2)));
        const stem = words.slice(0, half).join(' ');
        const answer = shortSnippet(words.slice(half).join(' '), 9);
        const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => {
          const xw = String(x.text || '').split(/\s+/).filter(Boolean);
          const xHalf = Math.min(Math.max(1, Math.floor(xw.length / 2)), Math.max(1, xw.length - 3));
          return shortSnippet(xw.slice(xHalf).join(' '), 9);
        });
        card = {
          officialType: 'Direct',
          bodyText: `According to ${formatSpokenRef(v)}, what immediately follows "${stem}"?`,
          options: shuffle([answer, ...decoys]),
          answer,
          verseIds: [v.id],
          reference: v.reference,
          fullVerseText: v.text,
          explanation: `Direct questions are unlabeled after "Question." in official UPCI Quizmaster phrasing.`
        };
      }
    }

    const { introText, introWords } = formatQuizmasterIntro(qNum, points, card.officialType);
    deck.push({
      id: `buz-${i}-${v.id}-${Date.now()}`,
      qNum,
      points,
      introText,
      introWords,
      fullPrompt: `${introText} ${card.bodyText}`,
      ...card
    });
  }

  return deck;
}

export function buildQuotationSprintItems({
  verses = [],
  uniqueBeginnings = null,
  mode = 'mixed',
  divisionScope = 'All',
  count = 10
}) {
  if (!Array.isArray(verses) || verses.length === 0) return [];
  const config = getDivisionConfig(divisionScope);
  const ubMap = buildUniqueMap(uniqueBeginnings);
  const pairs = findConsecutiveVersePairs(verses);
  const targetCount = Math.min(Number(count) || 10, Math.max(1, verses.length));
  const pool = shuffle(verses);
  const items = [];

  for (let i = 0; i < targetCount; i++) {
    const qNum = i + 1;
    const points = getQuestionPoints(qNum, config.track);
    let itemMode = mode;
    if (mode === 'mixed') {
      const roll = i % 3;
      if (roll === 0) itemMode = 'completion';
      else if (roll === 1) itemMode = 'reference';
      else itemMode = pairs.length > 0 ? 'crossref-quote' : 'completion';
    }

    if (itemMode === 'crossref-quote' && pairs.length > 0) {
      const pair = pairs[i % pairs.length];
      const combinedText = `${pair.v1.text.trim()} ${pair.v2.text.trim()}`;
      const targetWords = combinedText.split(/\s+/).filter(Boolean);
      const { introText } = formatQuizmasterIntro(qNum, points, 'Cross Reference Quotation');
      const ub = ubMap.get(Number(pair.v1.id));
      items.push({
        id: `qc-xr-${pair.v1.id}-${pair.v2.id}-${i}`,
        qNum,
        points,
        format: 'crossref-quote',
        officialType: 'Cross Reference Quotation',
        introText,
        promptText: `Quote ${formatPairSpokenRef(pair.v1, pair.v2)}.`,
        reference: `${pair.v1.reference}–${pair.v2.verse}`,
        stemWords: [],
        targetWords,
        chunks: buildPhraseChunks(targetWords, config.track === 'jbq' ? 4 : 5),
        fullText: combinedText,
        verseIds: [pair.v1.id, pair.v2.id],
        uniqueBeginning: ub?.uniqueBeginning || '',
        uniqueWordCount: ub?.wordCount || 0
      });
      continue;
    }

    const v = pool[i % pool.length];
    const allWords = String(v.text || '').trim().split(/\s+/).filter(Boolean);
    const ub = ubMap.get(Number(v.id));

    if (itemMode === 'completion' && allWords.length >= 6) {
      const stemLen = Math.max(3, Math.min(5, Math.floor(allWords.length * 0.4)));
      const stemWords = allWords.slice(0, stemLen);
      const targetWords = allWords.slice(stemLen);
      const { introText } = formatQuizmasterIntro(qNum, points, 'Quotation Completion');
      items.push({
        id: `qc-comp-${v.id}-${i}`,
        qNum,
        points,
        format: 'completion',
        officialType: 'Quotation Completion',
        introText,
        promptText: `${stemWords.join(' ')}…`,
        reference: v.reference,
        stemWords,
        targetWords,
        chunks: buildPhraseChunks(targetWords, config.track === 'jbq' ? 3 : 4),
        fullText: v.text,
        verseIds: [v.id],
        uniqueBeginning: ub?.uniqueBeginning || '',
        uniqueWordCount: ub?.wordCount || 0
      });
    } else {
      const { introText } = formatQuizmasterIntro(qNum, points, 'Quotation');
      items.push({
        id: `qc-ref-${v.id}-${i}`,
        qNum,
        points,
        format: 'reference',
        officialType: 'Quotation',
        introText,
        promptText: `Quote ${formatSpokenRef(v)}.`,
        reference: v.reference,
        stemWords: [],
        targetWords: allWords,
        chunks: buildPhraseChunks(allWords, config.track === 'jbq' ? 3 : 4),
        fullText: v.text,
        verseIds: [v.id],
        uniqueBeginning: ub?.uniqueBeginning || '',
        uniqueWordCount: ub?.wordCount || 0
      });
    }
  }

  return items;
}

export function buildAccordingToDeck({
  verses = [],
  quickRef = null,
  divisionScope = 'All',
  mode = 'mixed',
  count = 10
}) {
  if (!Array.isArray(verses) || verses.length === 0) return [];
  const config = getDivisionConfig(divisionScope);
  const scopedIds = new Set(verses.map((v) => Number(v.id)));
  const targetCount = Math.max(1, Number(count) || 10);

  // Build Chart Work pool from quickRef filtered to scoped verses (fallback to all quickRef)
  const chartCategories = [
    { key: 'questions', label: 'Question (?)', badge: 'Chart Work • Question (?)' },
    { key: 'numbers', label: 'Number', badge: 'Chart Work • Number' },
    { key: 'people', label: 'Person / Name', badge: 'Chart Work • People' },
    { key: 'places', label: 'Place', badge: 'Chart Work • Places' },
    { key: 'quotes', label: 'Direct Speech', badge: 'Chart Work • Direct Speech' },
    { key: 'exclamations', label: 'Exclamation / Selah', badge: 'Chart Work • Selah / !' },
    { key: 'lists', label: 'List', badge: 'Chart Work • Lists' }
  ];

  const chartPool = [];
  if (quickRef) {
    for (const cat of chartCategories) {
      const rows = Array.isArray(quickRef[cat.key]) ? quickRef[cat.key] : [];
      const filtered = rows.filter((r) => scopedIds.has(Number(r.verse_id)));
      const useRows = filtered.length > 0 ? filtered : [];
      for (const r of useRows) {
        chartPool.push({ ...r, catKey: cat.key, badge: cat.badge });
      }
    }
  }

  const multiVerses = verses.filter((v) => splitVerseIntoClauses(v.text).length >= 2);
  const deck = [];
  const shuffledVerses = shuffle(verses);

  for (let i = 0; i < targetCount; i++) {
    const qNum = i + 1;
    const points = getQuestionPoints(qNum, config.track);
    let qMode = mode;
    if (mode === 'mixed') {
      const cycle = ['direct', 'multipart'];
      if (chartPool.length > 0) cycle.push('chartwork');
      qMode = cycle[i % cycle.length];
    }

    if (qMode === 'multipart' && multiVerses.length > 0 && verses.length >= 4) {
      const v = multiVerses[i % multiVerses.length];
      const clauses = splitVerseIntoClauses(v.text);
      const maxParts = Math.min(config.maxMultiPart, clauses.length >= 3 ? 3 : 2);
      const numParts = maxParts >= 3 && i % 2 === 1 && clauses.length >= 3 ? 3 : 2;
      const includeLocate = config.track === 'sbq' && i % 3 === 2 && numParts === 2;

      const rightParts = includeLocate
        ? [v.reference, shortSnippet(clauses[0], 6)]
        : clauses.slice(0, numParts).map((c) => shortSnippet(c, 6));
      const officialType = numParts === 3 ? 'Three-Part' : 'Two-Part';
      const { introText } = formatQuizmasterIntro(qNum, points, officialType);

      const decoyParts = [];
      const otherVerses = pickDistinct(verses, 5, (x) => x.id === v.id);
      for (const ov of otherVerses) {
        if (includeLocate && decoyParts.length < 1) {
          decoyParts.push(ov.reference);
        }
        const oc = splitVerseIntoClauses(ov.text);
        const pick = shortSnippet(oc[0] || ov.text, 6);
        if (!rightParts.includes(pick) && !decoyParts.includes(pick)) {
          decoyParts.push(pick);
        }
        if (decoyParts.length >= 3) break;
      }

      const options = shuffle([...rightParts, ...decoyParts.slice(0, Math.min(3, Math.max(2, 6 - rightParts.length)))]);
      deck.push({
        id: `acc-mp-${v.id}-${i}`,
        qNum,
        points,
        kind: 'multipart',
        officialType,
        badge: includeLocate ? `${officialType} • Locate + Phrase` : `${officialType} Question`,
        introText,
        prompt: includeLocate
          ? `Select in order: (1) Which verse contains "${shortSnippet(clauses[1] || clauses[0], 6)}", and (2) what phrase opens it?`
          : `According to ${formatSpokenRef(v)}, tap the ${numParts} parts of this verse in order:`,
        options,
        answerSet: rightParts,
        ordered: true,
        neededCount: rightParts.length,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: `UPCI Rule: Multi-part answers must stay in order unless clearly identified: ${rightParts.map((p, idx) => `(${idx + 1}) ${p}`).join(' • ')}`
      });
      continue;
    }

    if (qMode === 'chartwork' && chartPool.length > 0 && verses.length >= 4) {
      const hit = chartPool[Math.floor(Math.random() * chartPool.length)];
      const { introText } = formatQuizmasterIntro(qNum, points, 'Direct');

      if (hit.catKey === 'questions') {
        const answer = hit.item;
        const decoys = pickDistinct(verses, 3, (x) => x.id === hit.verse_id).map((x) => {
          const xm = String(x.text || '').match(/[^.!?;]*\?/g);
          return (xm && xm[0] ? xm[0] : shortSnippet(x.text, 10)).trim();
        });
        deck.push({
          id: `acc-cw-q-${hit.verse_id}-${i}`,
          qNum,
          points,
          kind: 'single',
          officialType: 'Direct',
          badge: hit.badge,
          introText,
          prompt: `According to ${hit.book} chapter ${hit.chapter}, verse ${hit.verse}, what question is found?`,
          options: shuffle([answer, ...decoys]),
          answer,
          verseIds: [hit.verse_id],
          reference: hit.reference,
          fullVerseText: hit.snippet,
          explanation: 'UPCI Official Rule: Question answers MUST include the entire sentence up to "?" (not just a fragment).'
        });
      } else {
        const answer = hit.reference;
        const decoys = pickDistinct(verses, 3, (x) => x.id === hit.verse_id).map((x) => x.reference);
        const promptByCat = {
          numbers: `Which verse contains the number "${hit.item}"?`,
          people: `Which verse mentions "${hit.item}"?`,
          places: `Which verse names the place "${hit.item}"?`,
          quotes: `Which verse includes direct speech (${hit.item.replace('Direct Speech: ', '')})?`,
          exclamations: `Which verse contains ${hit.item}?`,
          lists: `Which verse contains a multi-item list?`
        };
        deck.push({
          id: `acc-cw-${hit.catKey}-${hit.verse_id}-${i}`,
          qNum,
          points,
          kind: 'single',
          officialType: 'Direct',
          badge: hit.badge,
          introText,
          prompt: promptByCat[hit.catKey] || `Which verse matches "${hit.item}"?`,
          options: shuffle([answer, ...decoys]),
          answer,
          verseIds: [hit.verse_id],
          reference: hit.reference,
          fullVerseText: hit.snippet,
          explanation: `Chart Work spot: ${hit.reference} — ${hit.item}.`
        });
      }
      continue;
    }

    // Direct ("According to...") fallback / default
    const v = shuffledVerses[i % shuffledVerses.length];
    const words = String(v.text || '').trim().split(/\s+/).filter(Boolean);
    const { introText } = formatQuizmasterIntro(qNum, points, 'Direct');
    const isLocate = config.track === 'sbq' && i % 3 === 1 && verses.length >= 4;

    if (isLocate) {
      const answer = v.reference;
      const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => x.reference);
      deck.push({
        id: `acc-loc-${v.id}-${i}`,
        qNum,
        points,
        kind: 'single',
        officialType: 'Direct',
        badge: 'Direct • Locate Verse',
        introText,
        prompt: `Locate the verse that reads: "${shortSnippet(v.text, 10)}"`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: `Reference questions require exact book, chapter, and verse (${v.reference}).`
      });
    } else {
      const splitAt = Math.max(2, Math.min(6, Math.floor(words.length / 2)));
      const stem = words.slice(0, splitAt).join(' ');
      const answer = shortSnippet(words.slice(splitAt).join(' '), 9);
      const decoys = pickDistinct(verses, 3, (x) => x.id === v.id).map((x) => {
        const xw = String(x.text || '').split(/\s+/).filter(Boolean);
        const s = Math.min(Math.max(1, Math.floor(xw.length / 2)), Math.max(1, xw.length - 3));
        return shortSnippet(xw.slice(s).join(' '), 9);
      });
      deck.push({
        id: `acc-dir-${v.id}-${i}`,
        qNum,
        points,
        kind: 'single',
        officialType: 'Direct',
        badge: 'Direct • According To',
        introText,
        prompt: `According to ${formatSpokenRef(v)}, what completes "${stem}…"?`,
        options: shuffle([answer, ...decoys]),
        answer,
        verseIds: [v.id],
        reference: v.reference,
        fullVerseText: v.text,
        explanation: `Direct questions begin unlabeled after "Question." and restrict the answer to ${v.reference}.`
      });
    }
  }

  return deck;
}

const REFEREE_QUESTION_BANK = [
  // Shared Intro, Fouls & Clocks
  {
    id: 'ref-intro-foul',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Fouls',
    scenario: 'The Quizmaster says: "Question number 4 is a Quotation Question worth..." and a quizzer hits their buzzer right then. What is the call?',
    options: [
      '-5 Jump Foul (cannot interrupt introductory remarks)',
      'Legal interruption — let the quizzer answer',
      '-10 Error penalty only',
      'Warning with zero point penalty'
    ],
    answer: '-5 Jump Foul (cannot interrupt introductory remarks)',
    ruling: 'Quizzers may NEVER buzz until the Quizmaster finishes the entire intro through the word "Question." Buzzing early is a -5 Foul.',
    citation: '2027 UPCI Official Rules • Intro & Fouls'
  },
  {
    id: 'ref-jump-clock',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Timers',
    scenario: 'After the Quizmaster finishes reading a question, how many seconds do teams have to buzz in before time expires?',
    options: ['5 seconds', '10 seconds', '15 seconds', '30 seconds'],
    answer: '5 seconds',
    ruling: 'Teams have a 5-second jump/run-off clock after the question ends. Once recognized, the quizzer gets 30 seconds to complete their answer.',
    citation: '2027 UPCI Official Rules • Match Clocks'
  },
  {
    id: 'ref-answer-clock',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Timers',
    scenario: 'Once a quizzer is recognized after buzzing in, how many seconds do they have to finish answering?',
    options: ['30 seconds', '15 seconds', '20 seconds', '60 seconds'],
    answer: '30 seconds',
    ruling: 'Every division uses a 30-second answer clock (ties on the clock count as elapsed).',
    citation: '2027 UPCI Official Rules • Match Clocks'
  },
  {
    id: 'ref-error-penalty',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Scoring & Outs',
    scenario: 'A quizzer misses a 30-point question on the team\'s very first error of the match. How many points are deducted?',
    options: ['-15 points (50% of question value)', '-10 points flat', '-30 points (full value)', '0 points (grace error)'],
    answer: '-15 points (50% of question value)',
    ruling: 'In both 2027 JBQ and SBQ rules, every error deducts 50% of the question\'s point value (-5 / -10 / -15) starting from error #1.',
    citation: '2027 UPCI Official Rules • Scoring'
  },
  {
    id: 'ref-error-out',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Scoring & Outs',
    scenario: 'How many individual errors cause a quizzer to Error Out and leave the active table?',
    options: ['5 individual errors', '3 individual errors', '4 individual errors', '6 individual errors'],
    answer: '5 individual errors',
    ruling: '5 individual errors = Error-Out. An eligible substitute replaces them automatically without costing a substitution timeout.',
    citation: '2027 UPCI Official Rules • Outs'
  },
  {
    id: 'ref-foul-out',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Fouls',
    scenario: 'Every individual foul deducts -5 points. How many individual fouls cause a quizzer to Foul Out?',
    options: ['3 individual fouls', '2 individual fouls', '5 individual fouls', '4 individual fouls'],
    answer: '3 individual fouls',
    ruling: '3 individual fouls = Foul-Out (automatic substitution). Coach fouls deduct -5 team points each, with no foul-out limit.',
    citation: '2027 UPCI Official Rules • Fouls'
  },
  {
    id: 'ref-reread-full',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Interruptions & Rereads',
    scenario: 'Team A interrupts a 20-point question and answers incorrectly. What happens next for Team B?',
    options: [
      'Reread uninterrupted to Team B for full 20 points',
      'Reread to Team B for half value (10 points)',
      'Question is thrown out and replaced',
      'Team A gets a second chance to finish'
    ],
    answer: 'Reread uninterrupted to Team B for full 20 points',
    ruling: 'There is NO half-value rebound in UPCI quizzing. An incorrectly answered interrupted question is reread uninterrupted to the opposing team for full points.',
    citation: '2027 UPCI Official Rules • Rereads'
  },
  {
    id: 'ref-reread-opposing-jump',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Interruptions & Rereads',
    scenario: 'During the uninterrupted reread to Team B, a quizzer on Team B buzzes in BEFORE the Quizmaster finishes reading. What happens?',
    options: [
      '-5 Foul on Team B and the question is closed',
      'Team B gets to answer normally',
      'Restart the reread from the beginning',
      '-10 Error on Team B and return to Team A'
    ],
    answer: '-5 Foul on Team B and the question is closed',
    ruling: 'An opposing-team jump during an uninterrupted reread draws a -5 foul and closes the question. (If the originally erring team jumps, it is a foul and restarts the reread.)',
    citation: '2027 UPCI Official Rules • Rereads'
  },
  {
    id: 'ref-contest-limits',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Timeouts & Contests',
    scenario: 'Under 2027 UPCI contest rules, what happens when a team withdraws its 3rd contest in a single match?',
    options: [
      'It counts as a denied contest (3rd & 4th withdrawn count as denied)',
      'Nothing — withdrawals are unlimited',
      'Automatic -10 penalty',
      'Immediate forfeiture of the match'
    ],
    answer: 'It counts as a denied contest (3rd & 4th withdrawn count as denied)',
    ruling: 'Teams are allowed 2 denied contests and 4 withdrawn contests. The 3rd and 4th withdrawn contests count as denied; a 5th withdrawal draws a foul.',
    citation: '2027 UPCI Official Rules • Contests'
  },
  {
    id: 'ref-full-question-rule',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'A verse reads: "For if a man know not how to rule his own house, how shall he take care of the church of God?" What must be answered for "What question is found?"',
    options: [
      'The entire sentence from "For" through "God?"',
      'Only "how shall he take care of the church of God?"',
      'Just the last 4 words',
      'The verse reference only'
    ],
    answer: 'The entire sentence from "For" through "God?"',
    ruling: 'Only periods, exclamation points, and question marks (. ! ?) end a sentence. Answers to "What question is found?" must include the entire sentence.',
    citation: '2027 UPCI PoI • Punctuation'
  },
  {
    id: 'ref-lord-proper-name',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'Under UPCI rules, is the title "Lord" by itself counted as a proper name?',
    options: [
      'No — only when used in conjunction with "Jesus" ("Lord Jesus")',
      'Yes — always counted as a proper name',
      'Only in the Old Testament',
      'Only when capitalized as LORD'
    ],
    answer: 'No — only when used in conjunction with "Jesus" ("Lord Jesus")',
    ruling: 'The title "Lord" by itself is NOT counted as a proper name unless used with the name Jesus.',
    citation: '2027 UPCI PoI • Names & Terms'
  },
  {
    id: 'ref-body-parts',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'Are "blood," "flesh," and "bones" counted as parts of the body in UPCI Bible Quizzing?',
    options: [
      'No — none of those three count as body parts',
      'Yes — all three count as body parts',
      'Only bones count',
      'Only blood counts'
    ],
    answer: 'No — none of those three count as body parts',
    ruling: 'For consistent judging, "blood," "flesh," and "bones" are NOT counted as body parts.',
    citation: '2027 UPCI PoI • Terms'
  },
  {
    id: 'ref-holy-ghost-who-what',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'For Bible Quizzing questions, how may the Holy Ghost (and personified metaphors like "light" or "sheep") be categorized?',
    options: [
      'Either a WHO or a WHAT',
      'Strictly a WHAT only',
      'Strictly a WHO only',
      'Strictly a WHERE'
    ],
    answer: 'Either a WHO or a WHAT',
    ruling: 'Both the Holy Ghost and personified metaphors (light, sheep, body) may be defined as either a WHO or a WHAT.',
    citation: '2027 UPCI PoI • Who vs What'
  },
  {
    id: 'ref-saith-the-lord',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'When a verse says "Not by might... saith the Lord," should "saith the Lord" be included in what the Lord said?',
    options: [
      'Yes — "saith the Lord" is included',
      'No — always omit "saith the Lord"',
      'Only in Senior division',
      'Only on 30-point questions'
    ],
    answer: 'Yes — "saith the Lord" is included',
    ruling: 'The words "saith the Lord" are included as part of what the Lord said in verses containing that phrase.',
    citation: '2027 UPCI PoI • Quotations'
  },
  {
    id: 'ref-buzzer-posture',
    tracks: ['beginner', 'junior', 'intermediate', 'experienced'],
    category: 'Fouls',
    scenario: 'Before "Question" is called, where must a quizzer\'s arms and hands be positioned?',
    options: [
      'Holding buzzer with a portion of both arms resting on the table',
      'Hands resting in their lap',
      'One arm raised above their head',
      'Any comfortable posture is allowed'
    ],
    answer: 'Holding buzzer with a portion of both arms resting on the table',
    ruling: 'Quizzers must hold the buzzer in either hand with a portion of both arms on the table from before "Question" through the 5s clock and rereads.',
    citation: '2027 UPCI Official Rules • Table Posture'
  },

  // JBQ (Beginner & Junior) specific
  {
    id: 'ref-jbq-tiers',
    tracks: ['beginner', 'junior'],
    category: 'Scoring & Outs',
    scenario: 'In a 15-question Junior Division (Beginner/Junior) match, what are the point tiers?',
    options: [
      'Q1–6: 10pt • Q7–12: 20pt • Q13–15: 30pt',
      'Q1–8: 10pt • Q9–17: 20pt • Q18–20: 30pt',
      'Q1–5: 10pt • Q6–10: 20pt • Q11–15: 30pt',
      'Every question is worth 20 points'
    ],
    answer: 'Q1–6: 10pt • Q7–12: 20pt • Q13–15: 30pt',
    ruling: 'Junior (JBQ) matches have 15 regular questions: Q1–6 are 10 pts, Q7–12 are 20 pts, and Q13–15 are 30 pts (plus +10 On-Time bonus).',
    citation: '2027 UPCI JBQ Manual • Match Tiers'
  },
  {
    id: 'ref-jbq-quizout',
    tracks: ['beginner', 'junior'],
    category: 'Scoring & Outs',
    scenario: 'How many correct answers quiz out a Beginner or Junior quizzer, and what bonus do they earn?',
    options: [
      '6 correct answers (+10 bonus points)',
      '8 correct answers (+10 bonus points)',
      '5 correct answers (+20 bonus points)',
      '4 correct answers (no bonus)'
    ],
    answer: '6 correct answers (+10 bonus points)',
    ruling: 'JBQ quizzers quiz out at 6 correct answers with a +10 bonus (even on the last question of the match!).',
    citation: '2027 UPCI JBQ Manual • Quiz-Out'
  },
  {
    id: 'ref-beg-crossref',
    tracks: ['beginner', 'junior'],
    category: 'Question Types',
    scenario: 'Which type of Cross-Reference question IS allowed in the Beginner sub-division?',
    options: [
      '2-verse consecutive Cross-Reference Quotation ONLY',
      '3-verse Direct Cross-Reference questions',
      'Four-Part Cross-Reference questions',
      'No Cross-Reference questions of any kind'
    ],
    answer: '2-verse consecutive Cross-Reference Quotation ONLY',
    ruling: 'Beginner excludes standalone Cross-Reference Direct/Multi-Part questions, but keeps 2-verse consecutive Cross-Reference Quotations.',
    citation: '2027 UPCI JBQ Manual • Beginner Scope'
  },
  {
    id: 'ref-jbq-overtime',
    tracks: ['beginner', 'junior'],
    category: 'Scoring & Outs',
    scenario: 'If a Beginner or Junior match is tied after Question 15, how is overtime played?',
    options: [
      '3 questions at 20 pts each, then single 20-pt sudden-death questions',
      '1 sudden-death 10-pt question',
      '5 questions at 10 pts each',
      'Match ends in a tie'
    ],
    answer: '3 questions at 20 pts each, then single 20-pt sudden-death questions',
    ruling: 'JBQ overtime plays three 20-pt questions, followed by one 20-pt sudden-death question at a time until broken (+1 OT timeout).',
    citation: '2027 UPCI JBQ Manual • Overtime'
  },
  {
    id: 'ref-jbq-forfeit',
    tracks: ['beginner', 'junior'],
    category: 'Timers',
    scenario: 'In Junior Division (Beginner/Junior), how late can a team arrive before forfeiting?',
    options: ['More than 15 minutes late', 'More than 5 minutes late', 'More than 30 minutes late', 'More than 60 minutes late'],
    answer: 'More than 15 minutes late',
    ruling: 'JBQ teams earn +10 bonus for reporting on time and forfeit if more than 15 minutes late (SBQ forfeit limit is 30 minutes).',
    citation: '2027 UPCI JBQ Manual • Reporting'
  },

  // SBQ (Intermediate & Experienced) specific
  {
    id: 'ref-sbq-tiers',
    tracks: ['intermediate', 'experienced'],
    category: 'Scoring & Outs',
    scenario: 'In a 20-question Senior Division (Intermediate/Experienced) match, what are the point tiers?',
    options: [
      'Q1–8: 10pt • Q9–17: 20pt • Q18–20: 30pt',
      'Q1–6: 10pt • Q7–12: 20pt • Q13–15: 30pt',
      'Q1–10: 10pt • Q11–20: 20pt',
      'Q1–5: 10pt • Q6–15: 20pt • Q16–20: 30pt'
    ],
    answer: 'Q1–8: 10pt • Q9–17: 20pt • Q18–20: 30pt',
    ruling: 'Senior (SBQ) matches have 20 regular questions: Q1–8 are 10 pts, Q9–17 are 20 pts, and Q18–20 are 30 pts (+10 On-Time bonus).',
    citation: '2027 UPCI SBQ Manual • Match Tiers'
  },
  {
    id: 'ref-sbq-quizout',
    tracks: ['intermediate', 'experienced'],
    category: 'Scoring & Outs',
    scenario: 'How many correct answers quiz out an Intermediate or Experienced quizzer?',
    options: [
      '8 correct answers (+10 bonus points)',
      '6 correct answers (+10 bonus points)',
      '10 correct answers (+20 bonus points)',
      '7 correct answers (no bonus)'
    ],
    answer: '8 correct answers (+10 bonus points)',
    ruling: 'SBQ quizzers quiz out at 8 correct answers and earn a +10 bonus (even on Q20 or the winning margin).',
    citation: '2027 UPCI SBQ Manual • Quiz-Out'
  },
  {
    id: 'ref-sbq-sub-to',
    tracks: ['intermediate', 'experienced'],
    category: 'Timeouts & Contests',
    scenario: 'In Senior Division (SBQ), what happens if the Team Captain tries to call a Substitution Timeout?',
    options: [
      'Foul — only the Head or Assistant Coach may call a Sub TO',
      'Allowed — Captain may call any timeout',
      'Counts as a 60-second timeout instead',
      'Allowed only in overtime'
    ],
    answer: 'Foul — only the Head or Assistant Coach may call a Sub TO',
    ruling: 'In SBQ, Coach, Assistant Coach, or Captain may call a 60s TO, but ONLY the Head/Assistant Coach may call a Sub TO (with zero conferring).',
    citation: '2027 UPCI SBQ Manual • Timeouts'
  },
  {
    id: 'ref-sbq-overtime',
    tracks: ['intermediate', 'experienced'],
    category: 'Scoring & Outs',
    scenario: 'If a Senior Division (SBQ) match stays tied through Q23 (3-question OT), what are Q24–28 and Q29+ worth?',
    options: [
      'Q24–28: 20-pt sudden death • Q29+: 10-pt sudden death',
      'All remaining OT questions are 30 points',
      'Q24+: 20-pt questions in pairs',
      'Flip a coin after Q25'
    ],
    answer: 'Q24–28: 20-pt sudden death • Q29+: 10-pt sudden death',
    ruling: 'SBQ Overtime: Q21–23 are three 20-pt questions; Q24–28 are 20-pt sudden death; Q29+ drop to 10-pt sudden death (+1 OT timeout).',
    citation: '2027 UPCI SBQ Manual • Part 2.I Overtime'
  },
  {
    id: 'ref-sbq-phrase-def',
    tracks: ['intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'According to UPCI Points of Interpretation (PoI), how many words are required to qualify as a "phrase"?',
    options: [
      'Two or more consecutive words',
      'One single unique word',
      'At least five words',
      'An entire clause between commas'
    ],
    answer: 'Two or more consecutive words',
    ruling: 'Official PoI defines a "phrase" strictly as two or more consecutive words. Single words do not qualify.',
    citation: 'UPCI SBQ PoI • Phrase Definition'
  },
  {
    id: 'ref-sbq-pronouns',
    tracks: ['intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'When answering a question involving an unidentified pronoun (like "he" or "them"), where must its identity come from?',
    options: [
      'Within the referenced verse(s) or chapter (never outside the chapter)',
      'Any other book in the Bible',
      'A commentary note only',
      'Quizzers never have to identify pronouns'
    ],
    answer: 'Within the referenced verse(s) or chapter (never outside the chapter)',
    ruling: 'Essential pronouns must be identified within the referenced verse(s) or chapter — never required from outside the chapter.',
    citation: 'UPCI SBQ PoI • Pronoun Antecedents'
  },
  {
    id: 'ref-sbq-color-codes',
    tracks: ['intermediate', 'experienced'],
    category: 'Points of Interpretation',
    scenario: 'If a printed verse sheet has a color-coding discrepancy, can a team file an official contest over it?',
    options: [
      'No — color codes and pronunciation marks are study aids, not binding rules',
      'Yes — automatic replay of the match',
      'Yes — worth 10 bonus points',
      'Only during District Finals'
    ],
    answer: 'No — color codes and pronunciation marks are study aids, not binding rules',
    ruling: 'Color codes and pronunciation marks serve strictly as learning guides and are not binding quiz rules or contestable.',
    citation: 'UPCI SBQ PoI • Study Aids'
  },
  {
    id: 'ref-sbq-priority-order',
    tracks: ['intermediate', 'experienced'],
    category: 'Timeouts & Contests',
    scenario: 'Which shows the official UPCI SBQ priority order when multiple requests happen at once?',
    options: [
      'Point of Order → Contest → 60s Timeout → Substitution Timeout',
      'Substitution TO → 60s TO → Contest → Point of Order',
      'Contest → Substitution TO → Point of Order → 60s TO',
      'Whichever request is yelled loudest'
    ],
    answer: 'Point of Order → Contest → 60s Timeout → Substitution Timeout',
    ruling: 'Any higher-priority request called before a lower-priority timeout begins must be heard first. (Only Head/Asst Coach calls Point of Order.)',
    citation: '2027 UPCI SBQ Manual • Priority Order'
  }
];

export function buildRefereeDeck({
  divisionScope = 'All',
  poiEntries = [],
  count = 10
}) {
  const config = getDivisionConfig(divisionScope);
  const raw = String(divisionScope || 'All').trim().toLowerCase();
  const isAll = raw === 'all' || raw === '';

  const baseQuestions = REFEREE_QUESTION_BANK.filter(
    (q) => isAll || q.tracks.includes(config.key)
  );

  // Merge up to 3 live team PoI entries for Experienced / All
  const dynamicPoi = [];
  if (config.hasPoi && Array.isArray(poiEntries)) {
    const usable = poiEntries.filter(
      (e) => e && e.reference && String(e.reference).trim() && e.ruling && String(e.ruling).trim().length >= 16
    );
    const otherRulings = usable.map((e) => shortSnippet(e.ruling, 14));
    for (const entry of shuffle(usable).slice(0, 3)) {
      const answer = shortSnippet(entry.ruling, 14);
      const decoys = pickDistinct(
        [
          ...otherRulings,
          'This phrase is excluded from quizzing and cannot be asked.',
          'Only the word "Lord" counts as the antecedent in this verse.',
          'Color-coding on the verse sheet makes this clause non-contestable.'
        ],
        3,
        (x) => cleanToken(x) === cleanToken(answer)
      );
      dynamicPoi.push({
        id: `ref-poi-${entry.id}`,
        category: 'Points of Interpretation',
        scenario: `Team PoI Ruling (${entry.season || '2027'}): What is the official ruling for ${entry.reference} — ${entry.category || 'Interpretation'}?`,
        options: shuffle([answer, ...decoys]),
        answer,
        ruling: entry.ruling,
        citation: `Team PoI • ${entry.reference}`
      });
    }
  }

  const combined = shuffle([...dynamicPoi, ...baseQuestions]).map((q) => ({
    ...q,
    options: shuffle(q.options)
  }));

  if (count === 'all') return combined;
  return combined.slice(0, Math.min(Number(count) || 10, combined.length));
}

export function buildTournamentQuestionCard({
  verses = [],
  concordance = null,
  uniqueBeginnings = null,
  divisionScope = 'All',
  qNum = 1,
  points = null,
  preferredType = 'Auto',
  excludeVerseIds = [],
  forcedVerse = null
}) {
  if (!forcedVerse && (!Array.isArray(verses) || verses.length === 0)) return null;
  const config = getDivisionConfig(divisionScope);
  const qNumber = Math.max(1, Number(qNum) || 1);
  const qPoints = [10, 20, 30].includes(Number(points))
    ? Number(points)
    : getQuestionPoints(qNumber, config.track);

  const ubMap = buildUniqueMap(uniqueBeginnings);
  const excludedSet = new Set((excludeVerseIds || []).map(Number));
  const pool = forcedVerse
    ? [forcedVerse]
    : verses.filter((v) => !excludedSet.has(Number(v.id)));
  const activePool = pool.length > 0 ? pool : verses;
  const v = forcedVerse || activePool[Math.floor(Math.random() * activePool.length)];
  const words = String(v.text || '').trim().split(/\s+/).filter(Boolean);
  const clauses = splitVerseIntoClauses(v.text);
  const ub = ubMap.get(Number(v.id));

  const scopedIds = new Set(verses.map((x) => Number(x.id)));
  const consecutivePairs = findConsecutiveVersePairs(verses);
  const crossRefEntries = [
    ...(concordance?.twoX || []),
    ...(concordance?.threeX || [])
  ].filter(
    (e) =>
      e?.refs?.length >= 2 &&
      e.refs.some((r) => scopedIds.has(Number(r.verse_id)))
  );

  // Determine allowed official UPCI question types for this division
  const allowed = ['Direct', 'Quotation', 'Quotation Completion'];
  if (clauses.length >= 2) allowed.push('Two-Part');
  if (config.maxMultiPart >= 3 && clauses.length >= 3) allowed.push('Three-Part');
  if (config.allowStandaloneCrossRef && crossRefEntries.length > 0 && !forcedVerse) {
    allowed.push('Cross Reference');
  }
  if (config.allowConsecutiveCrossRefQuote && consecutivePairs.length > 0 && !forcedVerse) {
    allowed.push('Cross Reference Quotation');
  }

  let officialType = preferredType && preferredType !== 'Auto' ? preferredType : null;
  if (officialType === 'Cross Reference' && !config.allowStandaloneCrossRef) {
    officialType = null;
  }
  if (!officialType || (officialType === 'Cross Reference' && crossRefEntries.length === 0)) {
    officialType = allowed[Math.floor(Math.random() * allowed.length)];
  }
  if (officialType === 'Cross Reference Quotation' && consecutivePairs.length === 0) {
    officialType = 'Quotation';
  }
  if (officialType === 'Two-Part' && clauses.length < 2) officialType = 'Direct';
  if (officialType === 'Three-Part' && clauses.length < 3) officialType = clauses.length >= 2 ? 'Two-Part' : 'Direct';

  let bodyText = '';
  let answer = '';
  let reference = v.reference || `${v.book} ${v.chapter}:${v.verse}`;
  let fullVerseText = v.text;
  let verseIds = [v.id];
  let note = '';

  if (officialType === 'Cross Reference' && crossRefEntries.length > 0) {
    const entry = crossRefEntries[Math.floor(Math.random() * crossRefEntries.length)];
    const refs = entry.refs.map((r) => r.reference);
    bodyText = `In our ${config.label} study, how many verses contain the word "${entry.display}" and what are they?`;
    answer = `(${entry.refs.length}) ${refs.join('; ')}`;
    reference = refs.join(', ');
    fullVerseText = entry.refs.map((r) => `${r.reference}: ${r.text}`).join('  |  ');
    verseIds = entry.refs.map((r) => r.verse_id);
    note = `${entry.count}x word across ${entry.refs.length} verse(s).`;
  } else if (officialType === 'Cross Reference Quotation' && consecutivePairs.length > 0) {
    const pair = consecutivePairs[Math.floor(Math.random() * consecutivePairs.length)];
    bodyText = `Quote ${formatPairSpokenRef(pair.v1, pair.v2)}.`;
    answer = `${pair.v1.text.trim()} ${pair.v2.text.trim()}`;
    reference = `${pair.v1.reference}–${pair.v2.verse}`;
    fullVerseText = `${pair.v1.reference}: ${pair.v1.text}  ${pair.v2.reference}: ${pair.v2.text}`;
    verseIds = [pair.v1.id, pair.v2.id];
    note = '2-verse consecutive Cross-Ref Quotation (allowed in all 4 UPCI divisions).';
  } else if (officialType === 'Quotation Completion' && words.length >= 5) {
    const stemLen = Math.max(3, Math.min(6, Math.floor(words.length * 0.35)));
    const stem = words.slice(0, stemLen).join(' ');
    bodyText = `${stem}…`;
    answer = words.slice(stemLen).join(' ');
    note = 'Quizzer continues word-for-word from the next syllable/word or restarts the verse.';
  } else if (officialType === 'Quotation') {
    const oneXEntry = (concordance?.oneX || []).find((e) => Number(e?.refs?.[0]?.verse_id) === Number(v.id));
    if (oneXEntry && Math.random() < 0.5) {
      bodyText = `Quote the verse in ${v.book} that contains the word "${oneXEntry.display}".`;
      note = `1x unique jump word: "${oneXEntry.display}"`;
    } else {
      bodyText = `Quote ${formatSpokenRef(v)}.`;
    }
    answer = v.text;
    if (ub) note = note ? `${note} • Unique beginning: "${ub.uniqueBeginning}"` : `Unique beginning: "${ub.uniqueBeginning}"`;
  } else if (officialType === 'Two-Part' || officialType === 'Three-Part') {
    const partCount = officialType === 'Three-Part' ? 3 : 2;
    const usedClauses = clauses.slice(0, partCount);
    bodyText = `According to ${formatSpokenRef(v)}, give the first ${partCount === 3 ? 'three' : 'two'} phrases of this verse in order.`;
    answer = usedClauses.map((c, idx) => `(${idx + 1}) ${c}`).join('  ');
    note = `Numbered multi-part question — keep answers in order unless clearly labeled.`;
  } else {
    officialType = 'Direct';
    if (String(v.text || '').includes('?')) {
      const qMatches = String(v.text).match(/[^.!?;]*\?/g);
      bodyText = `According to ${formatSpokenRef(v)}, what question is asked?`;
      answer = (qMatches && qMatches[0] ? qMatches[0] : v.text).trim();
      note = 'UPCI Rule: Answer MUST include the entire sentence through "?"';
    } else {
      const splitAt = Math.max(2, Math.min(6, Math.floor(words.length / 2)));
      const stem = words.slice(0, splitAt).join(' ');
      bodyText = `According to ${formatSpokenRef(v)}, what immediately follows "${stem}"?`;
      answer = words.slice(splitAt).join(' ');
      note = 'Direct questions are unlabeled after "Question." in official UPCI phrasing.';
    }
  }

  const { introText } = formatQuizmasterIntro(qNumber, qPoints, officialType);

  return {
    id: `tqc-${qNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    qNum: qNumber,
    points: qPoints,
    officialType,
    introText,
    bodyText,
    answer,
    reference,
    verseNumber: v.verse_number || null,
    fullVerseText,
    verseIds,
    verseId: v.id,
    uniqueBeginning: ub?.uniqueBeginning || '',
    note
  };
}
