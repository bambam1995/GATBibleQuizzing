// Computes unique/rare words (1x, 2x, 3x occurrences across a division's material),
// cross-reference concordance, and Quick Reference data (numbers, people, places, lists).

const STOP_WORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'that', 'he', 'was', 'for', 'it', 'with',
  'as', 'his', 'on', 'be', 'at', 'by', 'i', 'this', 'had', 'not', 'are',
  'but', 'from', 'or', 'have', 'an', 'they', 'which', 'one', 'you', 'were',
  'her', 'all', 'she', 'there', 'would', 'their', 'we', 'him', 'been', 'has',
  'when', 'who', 'will', 'more', 'no', 'if', 'out', 'so', 'said', 'what',
  'up', 'its', 'about', 'into', 'than', 'them', 'can', 'only', 'other', 'new',
  'some', 'could', 'time', 'these', 'may', 'then', 'do', 'unto', 'ye', 'thou',
  'thee', 'thy', 'shall', 'shalt', 'upon', 'also', 'is', 'a', 'my', 'me', 'us', 'our'
]);

const KNOWN_PEOPLE = [
  'Jesus', 'Christ', 'Peter', 'John', 'Paul', 'Barnabas', 'Stephen', 'Philip',
  'Saul', 'Ananias', 'Sapphira', 'Gamaliel', 'Cornelius', 'James', 'Herod',
  'Silas', 'Timothy', 'Luke', 'Theophilus', 'Matthias', 'Judas', 'Joseph',
  'David', 'Joel', 'Moses', 'Aaron', 'Abraham', 'Isaac', 'Jacob', 'Israel',
  'God', 'Lord', 'LORD', 'Holy Ghost', 'Spirit', 'Father', 'Son',
  'Apostles', 'Pharisees', 'Sadducees', 'King', 'Shepherd'
];

const KNOWN_PLACES = [
  'Jerusalem', 'Judaea', 'Judea', 'Samaria', 'Galilee', 'Damascus', 'Antioch',
  'Nazareth', 'Bethlehem', 'Egypt', 'Rome', 'Ephesus', 'Corinth', 'Philippi',
  'Caesarea', 'Joppa', 'Gaza', 'Cyprus', 'Tarsus', 'Mount Olivet', 'Olivet',
  'Temple', 'Heaven', 'Earth', 'Upper Room', 'Solomon\'s Porch', 'Beautiful Gate',
  'Zion', 'Hermon', 'Sanctuary', 'Tabernacle', 'Wilderness', 'Pit', 'Rock'
];

const NUMBER_WORDS = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirty|forty|fifty|hundred|thousand|ten thousands|three thousand|five thousand|first|second|third|seventh|ninth|twelfth|fortieth|\d+)\b/gi;

function cleanToken(raw) {
  return String(raw || '')
    .replace(/[.,;:!?"()—–-]/g, '')
    .replace(/^'+|'+$/g, '')
    .trim();
}

function tokenize(text) {
  return String(text || '')
    .replace(/[.,;:!?"()—–-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, '').trim())
    .filter(Boolean);
}

function computeUniqueWordsMap(verses) {
  const counts = new Map();
  for (const v of verses) {
    const words = tokenize(v.text);
    for (const raw of words) {
      const lower = raw.toLowerCase();
      if (lower.length < 3 || STOP_WORDS.has(lower)) continue;
      counts.set(lower, (counts.get(lower) || 0) + 1);
    }
  }

  const result = new Map();
  for (const v of verses) {
    const words = tokenize(v.text);
    const uniques = [];
    const seen = new Set();
    for (const raw of words) {
      const lower = raw.toLowerCase();
      if (counts.get(lower) === 1 && !seen.has(lower)) {
        seen.add(lower);
        uniques.push(raw);
      }
    }
    result.set(v.id, uniques);
  }
  return result;
}

function buildWordConcordance(verses) {
  const stats = new Map();

  for (let vi = 0; vi < verses.length; vi++) {
    const v = verses[vi];
    const verseNum = Number(v.verse_number) || (vi + 1);
    const ref = v.reference || `${v.book} ${v.chapter}:${v.verse}`;
    const words = tokenize(v.text);
    for (const raw of words) {
      const lower = raw.toLowerCase();
      if (lower.length < 2) continue;

      let entry = stats.get(lower);
      if (!entry) {
        entry = {
          word: lower,
          display: raw,
          count: 0,
          verseHits: new Map()
        };
        stats.set(lower, entry);
      }
      entry.count += 1;

      let hit = entry.verseHits.get(v.id);
      if (!hit) {
        hit = {
          verse_id: v.id,
          verse_number: verseNum,
          reference: ref,
          book: v.book,
          chapter: v.chapter,
          verse: v.verse,
          text: v.text,
          occurrencesInVerse: 0
        };
        entry.verseHits.set(v.id, hit);
      }
      hit.occurrencesInVerse += 1;
    }
  }

  const oneX = [];
  const twoX = [];
  const threeX = [];
  const byVerse = {};

  const ensureVerseBucket = (vid) => {
    if (!byVerse[vid]) byVerse[vid] = { oneX: [], twoX: [], threeX: [] };
    return byVerse[vid];
  };

  for (const entry of stats.values()) {
    if (entry.count < 1 || entry.count > 3) continue;
    const refs = [...entry.verseHits.values()];
    const item = {
      word: entry.word,
      display: entry.display,
      count: entry.count,
      verseCount: refs.length,
      refs
    };
    const bucketKey = entry.count === 1 ? 'oneX' : entry.count === 2 ? 'twoX' : 'threeX';
    if (entry.count === 1) oneX.push(item);
    else if (entry.count === 2) twoX.push(item);
    else threeX.push(item);

    for (const hit of refs) {
      ensureVerseBucket(hit.verse_id)[bucketKey].push(entry.word);
    }
  }

  const byAlpha = (a, b) => a.word.localeCompare(b.word);
  oneX.sort(byAlpha);
  twoX.sort(byAlpha);
  threeX.sort(byAlpha);

  return {
    totalVerses: verses.length,
    counts: {
      oneX: oneX.length,
      twoX: twoX.length,
      threeX: threeX.length
    },
    oneX,
    twoX,
    threeX,
    byVerse
  };
}

function extractQuickReference(verses) {
  const numbers = [];
  const people = [];
  const places = [];
  const lists = [];
  const questions = [];
  const quotes = [];
  const exclamations = [];

  for (let vi = 0; vi < verses.length; vi++) {
    const v = verses[vi];
    const verseNum = Number(v.verse_number) || (vi + 1);
    const ref = `${v.book} ${v.chapter}:${v.verse}`;
    const text = v.text || '';
    const baseMeta = {
      reference: ref,
      verse_number: verseNum,
      book: v.book,
      chapter: v.chapter,
      verse: v.verse,
      verse_id: v.id,
      snippet: text
    };

    // Numbers
    const numMatches = [...new Set((text.match(NUMBER_WORDS) || []).map((m) => m.trim()))];
    for (const num of numMatches) {
      numbers.push({ item: num, ...baseMeta });
    }

    // People
    for (const person of KNOWN_PEOPLE) {
      const rx = new RegExp(`\\b${person.replace(/'/g, "\\'")}\\b`, 'g');
      if (rx.test(text)) {
        people.push({ item: person, ...baseMeta });
      }
    }

    // Places
    for (const place of KNOWN_PLACES) {
      const rx = new RegExp(`\\b${place.replace(/'/g, "\\'")}\\b`, 'gi');
      if (rx.test(text)) {
        places.push({ item: place, ...baseMeta });
      }
    }

    // Lists (verses with 2+ commas or semicolons indicating enumerations)
    const commaCount = (text.match(/[,;]/g) || []).length;
    if (commaCount >= 2 && /\band\b/i.test(text)) {
      lists.push({
        item: `List (${commaCount + 1} clauses)`,
        ...baseMeta
      });
    }

    // Senior Chart Work: Questions (?)
    if (text.includes('?')) {
      const qClauses = (text.match(/[^.!?;]*\?/g) || []).map((s) => s.trim()).filter(Boolean);
      const label = qClauses.length > 0 ? qClauses.join(' / ') : 'Question (?)';
      questions.push({ item: label, ...baseMeta });
    }

    // Senior Chart Work: Direct Quotes / Speech cues
    const speechMatches = text.match(/\b(said|say|saith|speak|speaketh|spake|cried|answered|called|saying)\b/gi);
    if (speechMatches && speechMatches.length > 0) {
      const cues = [...new Set(speechMatches.map((m) => m.toLowerCase()))];
      quotes.push({ item: `Direct Speech: "${cues.join(', ')}"`, ...baseMeta });
    }

    // Senior Chart Work: Exclamations (!) & Selah
    const hasBang = text.includes('!');
    const hasSelah = /\bSelah\b/i.test(text);
    if (hasBang || hasSelah) {
      const label = hasBang && hasSelah ? 'Exclamation (!) & Selah' : hasSelah ? 'Selah' : 'Exclamation (!)';
      exclamations.push({ item: label, ...baseMeta });
    }
  }

  return { numbers, people, places, lists, questions, quotes, exclamations };
}

function buildUniqueBeginnings(verses) {
  const prepared = verses.map((v) => {
    const rawWords = String(v.text || '').trim().split(/\s+/).filter(Boolean);
    const normWords = rawWords.map((w) => cleanToken(w).toLowerCase()).map((w, idx) => w || `_${idx}`);
    return { v, rawWords, normWords };
  });

  // Dynamically determine shortest unique prefix length k for every verse
  const maxWords = prepared.reduce((max, item) => Math.max(max, item.normWords.length), 0);
  const resolvedLen = new Array(prepared.length).fill(0);
  let unresolved = prepared.map((_, idx) => idx);

  for (let k = 1; k <= maxWords && unresolved.length > 0; k++) {
    const counts = new Map();
    for (const idx of unresolved) {
      const len = Math.min(k, prepared[idx].normWords.length);
      const key = prepared[idx].normWords.slice(0, len).join(' ');
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const nextUnresolved = [];
    for (const idx of unresolved) {
      const len = Math.min(k, prepared[idx].normWords.length);
      const key = prepared[idx].normWords.slice(0, len).join(' ');
      if (counts.get(key) === 1 || k >= prepared[idx].normWords.length) {
        resolvedLen[idx] = len;
      } else {
        nextUnresolved.push(idx);
      }
    }
    unresolved = nextUnresolved;
  }

  const items = prepared.map((entry, idx) => {
    const { v, rawWords, normWords } = entry;
    const uniqueLen = Math.max(1, resolvedLen[idx] || rawWords.length);
    const sortKey = normWords.join(' ');
    const firstChar = normWords[0] ? normWords[0][0].toUpperCase() : '#';
    const firstLetter = /^[A-Z]$/.test(firstChar) ? firstChar : '#';

    return {
      verse_id: v.id,
      verse_number: Number(v.verse_number) || (idx + 1),
      reference: v.reference || `${v.book} ${v.chapter}:${v.verse}`,
      book: v.book,
      chapter: v.chapter,
      verse: v.verse,
      uniqueBeginning: rawWords.slice(0, uniqueLen).join(' '),
      wordCount: uniqueLen,
      remainderText: rawWords.slice(uniqueLen).join(' '),
      fullText: v.text,
      firstLetter,
      sortKey
    };
  });

  items.sort((a, b) => a.sortKey.localeCompare(b.sortKey) || a.chapter - b.chapter || a.verse - b.verse);
  return items;
}

module.exports = {
  computeUniqueWordsMap,
  buildWordConcordance,
  extractQuickReference,
  buildUniqueBeginnings,
  cleanToken,
  tokenize
};
