const KJV_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon',
  'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians',
  'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians',
  '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
  '1 John', '2 John', '3 John', 'Jude', 'Revelation'
];

const BOOK_ALIASES = new Map([
  ['psalm', 'Psalms'],
  ['psalms', 'Psalms'],
  ['ps', 'Psalms'],
  ['psa', 'Psalms'],
  ['song of songs', 'Song of Solomon'],
  ['song', 'Song of Solomon'],
  ['songs', 'Song of Solomon'],
  ['1 sam', '1 Samuel'],
  ['2 sam', '2 Samuel'],
  ['1 kgs', '1 Kings'],
  ['2 kgs', '2 Kings'],
  ['1 chr', '1 Chronicles'],
  ['2 chr', '2 Chronicles'],
  ['1 cor', '1 Corinthians'],
  ['2 cor', '2 Corinthians'],
  ['1 thess', '1 Thessalonians'],
  ['2 thess', '2 Thessalonians'],
  ['1 tim', '1 Timothy'],
  ['2 tim', '2 Timothy'],
  ['1 pet', '1 Peter'],
  ['2 pet', '2 Peter'],
  ['1 jn', '1 John'],
  ['2 jn', '2 John'],
  ['3 jn', '3 John'],
  ['rev', 'Revelation'],
  ['gen', 'Genesis'],
  ['ex', 'Exodus'],
  ['exod', 'Exodus'],
  ['deut', 'Deuteronomy'],
  ['josh', 'Joshua'],
  ['prov', 'Proverbs'],
  ['eccl', 'Ecclesiastes'],
  ['isa', 'Isaiah'],
  ['jer', 'Jeremiah'],
  ['ezek', 'Ezekiel'],
  ['dan', 'Daniel'],
  ['matt', 'Matthew'],
  ['mk', 'Mark'],
  ['lk', 'Luke'],
  ['jn', 'John'],
  ['rom', 'Romans'],
  ['gal', 'Galatians'],
  ['eph', 'Ephesians'],
  ['phil', 'Philippians'],
  ['col', 'Colossians'],
  ['heb', 'Hebrews'],
  ['jas', 'James']
]);

for (const b of KJV_BOOKS) {
  BOOK_ALIASES.set(b.toLowerCase(), b);
}

const kjvBookCache = new Map();

function normalizeBookName(rawName) {
  const cleaned = String(rawName || '').trim().replace(/\./g, '').replace(/\s+/g, ' ');
  const key = cleaned.toLowerCase();
  if (BOOK_ALIASES.has(key)) return BOOK_ALIASES.get(key);
  const partial = KJV_BOOKS.find((b) => b.toLowerCase() === key || b.toLowerCase().startsWith(key));
  return partial || null;
}

async function fetchKjvBook(bookName) {
  const canonical = normalizeBookName(bookName);
  if (!canonical) {
    throw new Error(`Unknown Bible book: "${bookName}"`);
  }
  if (kjvBookCache.has(canonical)) {
    return kjvBookCache.get(canonical);
  }

  const fileKey = canonical.replace(/\s+/g, '');
  const urls = [
    `https://cdn.jsdelivr.net/gh/aruljohn/Bible-kjv@master/${encodeURIComponent(fileKey)}.json`,
    `https://raw.githubusercontent.com/aruljohn/Bible-kjv/master/${encodeURIComponent(fileKey)}.json`
  ];

  let lastErr = null;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${url}`);
      }
      const data = await res.json();
      const chapterMap = new Map();
      for (const chObj of data.chapters || []) {
        const chNum = Number(chObj.chapter);
        const verseMap = new Map();
        for (const vObj of chObj.verses || []) {
          verseMap.set(Number(vObj.verse), String(vObj.text || '').trim());
        }
        chapterMap.set(chNum, verseMap);
      }
      const parsed = { book: canonical, chapterMap };
      kjvBookCache.set(canonical, parsed);
      return parsed;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to fetch KJV text for ${canonical}: ${lastErr?.message || 'Network error'}`);
}

const ALL_DIVISIONS = ['Beginner', 'Junior', 'Intermediate', 'Experienced'];

function normalizeSubDivName(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'senior') return 'Experienced';
  return ALL_DIVISIONS.find((d) => d.toLowerCase() === s.toLowerCase()) || s;
}

function verseMatchesDivision(divisionTag, division) {
  const div = String(division || '').trim();
  if (!div || div.toLowerCase() === 'all') return true;

  const normDiv = normalizeSubDivName(div);
  const rawTag = String(divisionTag || 'All').trim();
  if (!rawTag || rawTag === 'All') return true;

  // Explicit multi-division list (e.g. "Junior,Experienced" or "Intermediate,Experienced")
  if (rawTag.includes(',')) {
    const allowed = rawTag.split(',').map((s) => normalizeSubDivName(s).toLowerCase());
    return allowed.includes('all') || allowed.includes(normDiv.toLowerCase());
  }

  // Cumulative UPCI hierarchy for single-division tags
  const idx = ALL_DIVISIONS.indexOf(normDiv);
  const tagNorm = normalizeSubDivName(rawTag);
  const tagIdx = ALL_DIVISIONS.indexOf(tagNorm);
  if (idx !== -1 && tagIdx !== -1) {
    return tagIdx <= idx;
  }
  return tagNorm.toLowerCase() === normDiv.toLowerCase();
}

function computeCountsByDivision(verses) {
  const counts = {};
  for (const d of ALL_DIVISIONS) {
    counts[d] = verses.filter((v) => verseMatchesDivision(v.division_tag, d)).length;
  }
  return counts;
}

function getAllChapterVerses(bookData, chapters) {
  const list = [];
  for (const ch of chapters) {
    const vMap = bookData.chapterMap.get(ch);
    if (!vMap) continue;
    for (const [vNum, text] of vMap.entries()) {
      list.push({ book: bookData.book, chapter: ch, verse: vNum, text });
    }
  }
  return list;
}

function getChapterRanges(bookData, rangeMap) {
  const list = [];
  for (const [chStr, [startV, endV]] of Object.entries(rangeMap)) {
    const ch = Number(chStr);
    const vMap = bookData.chapterMap.get(ch);
    if (!vMap) continue;
    for (let v = startV; v <= endV; v++) {
      if (vMap.has(v)) {
        list.push({ book: bookData.book, chapter: ch, verse: v, text: vMap.get(v) });
      }
    }
  }
  return list;
}

// Verified 2027 UPCI Official Psalms Ranges (FEARLESS Junior/Beginner + Lift Up Senior)
const PSALMS_2027_BEGINNER = {
  3: [1, 4], 5: [1, 12], 8: [1, 9], 14: [1, 7], 18: [30, 50], 19: [1, 14],
  23: [1, 6], 24: [1, 10], 25: [1, 22], 27: [1, 14], 32: [1, 11], 34: [1, 22], 37: [1, 40]
};

const PSALMS_2027_JUNIOR_EXTRA = {
  51: [1, 19], 61: [1, 8], 95: [1, 11], 96: [1, 13], 103: [1, 22], 133: [1, 3], 139: [1, 20]
};

const PSALMS_2027_INTERMEDIATE_CHAPTERS = [
  3, 4, 5, 8, 11, 14, 18, 19, 23, 24, 25, 26, 27, 30, 32,
  34, 37, 40, 51, 52, 55, 56, 57, 61, 63, 95, 96, 101, 103
];

const PSALMS_2027_SENIOR_EXTRA_CHAPTERS = [124, 133, 138, 139, 141, 143, 144, 145];

const OFFICIAL_SEASONS = [
  {
    id: 'upci-2027-all',
    name: '2027 Official UPCI — Selected Psalms (FEARLESS + Lift Up)',
    year: 2027,
    theme: 'FEARLESS (Beg/Jr) & Lift Up (Int/Exp)',
    book: 'Psalms',
    recommended: true,
    summary: 'Complete 2027 UPCI curriculum across all 4 sub-divisions (Beginner 192, Junior 288, Intermediate 429, Experienced 530).',
    expectedCounts: { Beginner: 192, Junior: 288, Intermediate: 429, Experienced: 530 },
    async build() {
      const psalms = await fetchKjvBook('Psalms');
      const begSet = new Set(getChapterRanges(psalms, PSALMS_2027_BEGINNER).map((v) => `${v.chapter}:${v.verse}`));
      const jrSet = new Set([
        ...begSet,
        ...getChapterRanges(psalms, PSALMS_2027_JUNIOR_EXTRA).map((v) => `${v.chapter}:${v.verse}`)
      ]);
      const intSet = new Set(
        getAllChapterVerses(psalms, PSALMS_2027_INTERMEDIATE_CHAPTERS).map((v) => `${v.chapter}:${v.verse}`)
      );
      const srChapters = [...PSALMS_2027_INTERMEDIATE_CHAPTERS, ...PSALMS_2027_SENIOR_EXTRA_CHAPTERS].sort((a, b) => a - b);
      const allSrVerses = getAllChapterVerses(psalms, srChapters);

      return allSrVerses.map((v) => {
        const key = `${v.chapter}:${v.verse}`;
        const divs = [];
        if (begSet.has(key)) divs.push('Beginner');
        if (jrSet.has(key)) divs.push('Junior');
        if (intSet.has(key)) divs.push('Intermediate');
        divs.push('Experienced');
        const division_tag = divs.length === 4 ? 'All' : divs.join(',');
        return { ...v, division_tag };
      });
    }
  },
  {
    id: 'upci-2027-junior',
    name: '2027 Official UPCI Junior/Beginner — FEARLESS (Selected Psalms)',
    year: 2027,
    theme: 'FEARLESS (Children’s Ministries)',
    book: 'Psalms',
    recommended: false,
    summary: '20 chapters of Selected Psalms: Beginner 192 verses (Psalms 3–37) and Junior 288 verses (Psalms 3–139).',
    expectedCounts: { Beginner: 192, Junior: 288, Intermediate: 288, Experienced: 288 },
    async build() {
      const psalms = await fetchKjvBook('Psalms');
      const beg = getChapterRanges(psalms, PSALMS_2027_BEGINNER).map((v) => ({ ...v, division_tag: 'All' }));
      const jr = getChapterRanges(psalms, PSALMS_2027_JUNIOR_EXTRA).map((v) => ({ ...v, division_tag: 'Junior' }));
      return [...beg, ...jr].sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
    }
  },
  {
    id: 'upci-2027-senior',
    name: '2027 Official UPCI Senior — Lift Up (Selected Psalms)',
    year: 2027,
    theme: 'Lift Up (Youth Ministries)',
    book: 'Psalms',
    recommended: false,
    summary: 'Senior Division (Lift Up): Intermediate (29 Psalms, 429 verses) and Experienced (37 Psalms, 530 verses).',
    expectedCounts: { Beginner: 0, Junior: 0, Intermediate: 429, Experienced: 530 },
    async build() {
      const psalms = await fetchKjvBook('Psalms');
      const intVerses = getAllChapterVerses(psalms, PSALMS_2027_INTERMEDIATE_CHAPTERS).map((v) => ({
        ...v,
        division_tag: 'Intermediate,Experienced'
      }));
      const srExtra = getAllChapterVerses(psalms, PSALMS_2027_SENIOR_EXTRA_CHAPTERS).map((v) => ({
        ...v,
        division_tag: 'Experienced'
      }));
      return [...intVerses, ...srExtra].sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
    }
  },
  {
    id: 'upci-2025-john',
    name: '2025 UPCI Season — Gospel of John (Grace & Truth)',
    year: 2025,
    theme: 'Grace & Truth (John Chapters 1–12)',
    book: 'John',
    recommended: false,
    summary: 'Gospel of John Chapters 1–12 with cumulative sub-division tags (Ch 1–4 All, 5–6 Junior, 7–10 Intermediate, 11–12 Experienced).',
    expectedCounts: null,
    async build() {
      const john = await fetchKjvBook('John');
      const list = [];
      for (let ch = 1; ch <= 12; ch++) {
        const tag = ch <= 4 ? 'All' : ch <= 6 ? 'Junior' : ch <= 10 ? 'Intermediate' : 'Experienced';
        for (const v of getAllChapterVerses(john, [ch])) {
          list.push({ ...v, division_tag: tag });
        }
      }
      return list;
    }
  },
  {
    id: 'upci-2024-acts',
    name: '2024 UPCI Season — Book of Acts (Chapters 1–14)',
    year: 2024,
    theme: 'Book of Acts',
    book: 'Acts',
    recommended: false,
    summary: 'Book of Acts Chapters 1–14 with cumulative sub-division tags (Ch 1–4 All, 5–7 Junior, 8–11 Intermediate, 12–14 Experienced).',
    expectedCounts: null,
    async build() {
      const acts = await fetchKjvBook('Acts');
      const list = [];
      for (let ch = 1; ch <= 14; ch++) {
        const tag = ch <= 4 ? 'All' : ch <= 7 ? 'Junior' : ch <= 11 ? 'Intermediate' : 'Experienced';
        for (const v of getAllChapterVerses(acts, [ch])) {
          list.push({ ...v, division_tag: tag });
        }
      }
      return list;
    }
  }
];

function getOfficialSeasonsSummary() {
  return OFFICIAL_SEASONS.map(({ id, name, year, theme, book, recommended, summary, expectedCounts }) => ({
    id,
    name,
    year,
    theme,
    book,
    recommended,
    summary,
    expectedCounts
  }));
}

async function pullOfficialSeason(seasonId) {
  const season = OFFICIAL_SEASONS.find((s) => s.id === seasonId);
  if (!season) {
    throw new Error(`Unknown official season preset: "${seasonId}"`);
  }
  const verses = await season.build();
  const countsByDivision = computeCountsByDivision(verses);
  return {
    season: {
      id: season.id,
      name: season.name,
      year: season.year,
      theme: season.theme,
      book: season.book
    },
    verses,
    countsByDivision
  };
}

function parseReferenceList(referencesText) {
  const tokens = String(referencesText || '')
    .split(/[\n;,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('Enter at least one Bible reference (for example: "Psalms 23" or "Acts 2:38-39").');
  }

  const parsed = [];
  let lastBook = null;
  let lastChapter = null;

  for (const rawToken of tokens) {
    const token = rawToken.replace(/[–—]/g, '-').trim();

    // Case 1: Full reference with book name, e.g. "1 Corinthians 13:1-13" or "Psalms 23" or "John 3:16"
    const fullMatch = token.match(/^((?:[1-3]\s+)?[A-Za-z][A-Za-z\s.]+?)\s+(\d+)(?::(\d+)(?:-(\d+))?)?$/);
    if (fullMatch) {
      const book = normalizeBookName(fullMatch[1]);
      if (!book) throw new Error(`Could not recognize Bible book in "${rawToken}".`);
      const chapter = Number(fullMatch[2]);
      const startVerse = fullMatch[3] ? Number(fullMatch[3]) : null;
      const endVerse = fullMatch[4] ? Number(fullMatch[4]) : startVerse;
      lastBook = book;
      lastChapter = chapter;
      parsed.push({ book, chapter, startVerse, endVerse, raw: rawToken });
      continue;
    }

    // Case 2: Chapter:verse without book (inherits previous book), e.g. "5:1-12"
    const chVerseMatch = token.match(/^(\d+):(\d+)(?:-(\d+))?$/);
    if (chVerseMatch && lastBook) {
      const chapter = Number(chVerseMatch[1]);
      const startVerse = Number(chVerseMatch[2]);
      const endVerse = chVerseMatch[3] ? Number(chVerseMatch[3]) : startVerse;
      lastChapter = chapter;
      parsed.push({ book: lastBook, chapter, startVerse, endVerse, raw: rawToken });
      continue;
    }

    // Case 3: Bare verse or range without chapter (inherits previous book & chapter), e.g. "38-39"
    const bareVerseMatch = token.match(/^(\d+)(?:-(\d+))?$/);
    if (bareVerseMatch && lastBook && lastChapter) {
      const startVerse = Number(bareVerseMatch[1]);
      const endVerse = bareVerseMatch[2] ? Number(bareVerseMatch[2]) : startVerse;
      parsed.push({ book: lastBook, chapter: lastChapter, startVerse, endVerse, raw: rawToken });
      continue;
    }

    throw new Error(`Could not parse reference "${rawToken}". Try formats like "Psalms 23", "Acts 2:38-39", or "1 Corinthians 13:1-13".`);
  }

  return parsed;
}

async function pullCustomKjvReferences(referencesText, divisionTag = 'All') {
  const parsedRefs = parseReferenceList(referencesText);
  const uniqueBooks = [...new Set(parsedRefs.map((r) => r.book))];
  const bookMap = new Map();
  for (const b of uniqueBooks) {
    bookMap.set(b, await fetchKjvBook(b));
  }

  const dedup = new Map();
  for (const ref of parsedRefs) {
    const bookData = bookMap.get(ref.book);
    const chMap = bookData.chapterMap.get(ref.chapter);
    if (!chMap) {
      throw new Error(`${ref.book} chapter ${ref.chapter} was not found.`);
    }
    if (ref.startVerse == null) {
      for (const [vNum, text] of chMap.entries()) {
        dedup.set(`${ref.book}|${ref.chapter}|${vNum}`, {
          book: ref.book,
          chapter: ref.chapter,
          verse: vNum,
          text,
          division_tag: divisionTag || 'All'
        });
      }
    } else {
      const lo = Math.min(ref.startVerse, ref.endVerse);
      const hi = Math.max(ref.startVerse, ref.endVerse);
      for (let v = lo; v <= hi; v++) {
        if (!chMap.has(v)) {
          throw new Error(`${ref.book} ${ref.chapter}:${v} was not found.`);
        }
        dedup.set(`${ref.book}|${ref.chapter}|${v}`, {
          book: ref.book,
          chapter: ref.chapter,
          verse: v,
          text: chMap.get(v),
          division_tag: divisionTag || 'All'
        });
      }
    }
  }

  return {
    verses: [...dedup.values()],
    parsedReferences: parsedRefs.map((r) => r.raw)
  };
}

module.exports = {
  OFFICIAL_SEASONS,
  getOfficialSeasonsSummary,
  pullOfficialSeason,
  pullCustomKjvReferences,
  verseMatchesDivision,
  computeCountsByDivision,
  fetchKjvBook,
  normalizeBookName
};
