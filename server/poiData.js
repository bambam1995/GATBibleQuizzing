const { normalizeBookName } = require('./officialMaterial');

const POI_SEASONS = [
  {
    season: '2027',
    theme: 'Lift Up — Study on Psalms',
    status: 'Initial PoI scheduled for late 2026',
    summary:
      'The UPCI Bible Quizzing Resources page hosts the 2027 SBQ Verses 1.0 PDF and promotional brand packages, with the initial 2027 Points of Interpretation scheduled for release in late 2026.',
    links: [
      {
        label: 'UPCI 2027 Resources',
        url: 'https://seniorbiblequizzing.com/resources'
      },
      {
        label: '2027 SBQ Verses 1.0 (PDF)',
        url: 'https://seniorbiblequizzing.com/wp-content/uploads/2026/08/2027-SBQ-Psalms-Verse-Listing-1.0.pdf'
      }
    ]
  },
  {
    season: '2026',
    theme: 'Ready. Always.',
    status: 'Published Reference',
    summary:
      'The full 2026 Points of Interpretation PDF outlines verse-by-verse grammatical rulings (e.g., defining "phrase" as 2+ words, clarifying pronoun references, and establishing pronunciation guides).',
    links: [
      {
        label: 'UPCI SBQ Website',
        url: 'https://seniorbiblequizzing.com'
      }
    ]
  }
];

const POI_CATEGORIES = [
  'General Rule',
  'Phrase / Wording',
  'Pronoun Antecedent',
  'Grammar & Modifier',
  'Pronunciation',
  'Question / Answer Scope',
  'Study Aids'
];

const POI_GENERAL_RULES = [
  {
    category: 'Phrase / Wording',
    title: 'Phrase Definition (2+ Consecutive Words)',
    ruling:
      'A "phrase" requires two or more consecutive words. Single words do not qualify as a phrase in questions or answers.'
  },
  {
    category: 'Pronoun Antecedent',
    title: 'Pronoun Antecedent Identification',
    ruling:
      'Unidentified pronouns in isolated verses (such as "he," "him," "them," or "they") are explicitly assigned in context so quizmasters and judges rule consistently. Essential pronouns must be identified within the referenced verse(s) or chapter.'
  },
  {
    category: 'Grammar & Modifier',
    title: 'Grammar & Modifiers',
    ruling:
      'Clarifies which specific clauses an adverb, adjective, or prepositional phrase modifies within a verse, establishing acceptable question and answer scopes.'
  },
  {
    category: 'Study Aids',
    title: 'Color Codes & Pronunciation Marks',
    ruling:
      'Color codes and pronunciation marks in official verse sheets serve strictly as learning guides rather than binding quiz rules; color-coding discrepancies are not grounds for a contest.'
  }
];

const REF_BOOK_PATTERN =
  '(?:1|2|3|I{1,3})?\\s*(?:' +
  [
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
    'Samuel', 'Kings', 'Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job',
    'Psalms', 'Psalm', 'Psa\\.?', 'Ps\\.?',
    'Proverbs', 'Prov\\.?', 'Ecclesiastes', 'Eccl\\.?', 'Song of Solomon', 'Song of Songs',
    'Isaiah', 'Isa\\.?', 'Jeremiah', 'Jer\\.?', 'Lamentations', 'Ezekiel', 'Ezek\\.?',
    'Daniel', 'Dan\\.?', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah',
    'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
    'Matthew', 'Matt\\.?', 'Mark', 'Mk\\.?', 'Luke', 'Lk\\.?', 'John', 'Jn\\.?',
    'Acts', 'Romans', 'Rom\\.?', 'Corinthians', 'Cor\\.?', 'Galatians', 'Gal\\.?',
    'Ephesians', 'Eph\\.?', 'Philippians', 'Phil\\.?', 'Colossians', 'Col\\.?',
    'Thessalonians', 'Thess\\.?', 'Timothy', 'Tim\\.?', 'Titus', 'Philemon',
    'Hebrews', 'Heb\\.?', 'James', 'Jas\\.?', 'Peter', 'Pet\\.?', 'Jude', 'Revelation', 'Rev\\.?'
  ].join('|') +
  ')';

const FULL_REF_EXACT_RX = new RegExp(
  `^(${REF_BOOK_PATTERN})\\s+(\\d{1,3})\\s*:\\s*(\\d{1,3}(?:\\s*[–—-]\\s*\\d{1,3})?)$`,
  'i'
);

const LINE_START_REF_RX = new RegExp(
  `^(${REF_BOOK_PATTERN}\\s+\\d{1,3}\\s*:\\s*\\d{1,3}(?:\\s*[–—-]\\s*\\d{1,3})?)\\b[\\s.:–—-]*([\\s\\S]*)$`,
  'i'
);

function normalizePoiReference(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const match = cleaned.match(FULL_REF_EXACT_RX);
  if (!match) return cleaned;

  const rawBook = match[1].trim().replace(/\s+/g, ' ');
  const chapter = Number(match[2]);
  const versePart = match[3].replace(/\s+/g, '').replace(/[–—]/g, '-');

  const romanMap = { I: '1', II: '2', III: '3' };
  const normalizedNumBook = rawBook.replace(/^(III|II|I)\s+/i, (_, r) => `${romanMap[r.toUpperCase()]} `);
  const canonicalBook = normalizeBookName(normalizedNumBook) || normalizedNumBook;

  return `${canonicalBook} ${chapter}:${versePart}`;
}

function classifyPoiCategory(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(pronoun|antecedent|refers?\s+to|referent|he|him|his|they|them|their|she|her|who)\b/i.test(s) && /\b(pronoun|antecedent|refer|who)\b/i.test(s)) {
    return 'Pronoun Antecedent';
  }
  if (/\b(pronounc|syllable|accent|phonetic)\b/i.test(s)) {
    return 'Pronunciation';
  }
  if (/\b(color[\s-]?cod|study aid|learning guide|highlight)\b/i.test(s)) {
    return 'Study Aids';
  }
  if (/\b(phrase|consecutive words|wording|quotation|quote)\b/i.test(s)) {
    return 'Phrase / Wording';
  }
  if (/\b(modif|clause|adverb|adjective|preposition|verb|subject|object|body part|grammar|grammatical|singular|plural)\b/i.test(s)) {
    return 'Grammar & Modifier';
  }
  return 'Question / Answer Scope';
}

function parsePoiEntriesFromText(text, season = '2027') {
  const rawLines = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const blocks = [];
  let current = null;

  for (const rawLine of rawLines) {
    const line = rawLine
      .replace(/^[\u2022\u25CF\u25E6\-\*•]+\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) continue;

    const match = line.match(LINE_START_REF_RX);
    if (match) {
      if (current) blocks.push(current);
      const reference = normalizePoiReference(match[1]);
      const remainder = String(match[2] || '').replace(/^[:.\-–—\s]+/, '').trim();
      current = {
        reference,
        lines: remainder ? [remainder] : []
      };
    } else if (current) {
      if (current.lines.join(' ').length < 600) {
        current.lines.push(line);
      }
    }
  }
  if (current) blocks.push(current);

  const seen = new Set();
  const entries = [];
  const normSeason = String(season || '2027').trim() || '2027';

  for (const block of blocks) {
    const ruling = block.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (ruling.length < 10) continue;
    const dedupKey = `${block.reference.toLowerCase()}|${ruling.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const category = classifyPoiCategory(ruling);
    const title = `${block.reference} — ${category}`;
    entries.push({
      season: normSeason,
      division: 'Experienced',
      category,
      reference: block.reference,
      title,
      ruling
    });

    if (entries.length >= 250) break;
  }

  return entries;
}

module.exports = {
  POI_SEASONS,
  POI_GENERAL_RULES,
  POI_CATEGORIES,
  normalizePoiReference,
  classifyPoiCategory,
  parsePoiEntriesFromText
};
