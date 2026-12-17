// Computes unique words (words appearing only once across all verses in the season's material)
// and extracts Quick Reference data (numbers, people, places, lists).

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
  'David', 'Joel', 'Moses', 'Abraham', 'Isaac', 'Jacob', 'God', 'Lord',
  'Holy Ghost', 'Spirit', 'Father', 'Son', 'Apostles', 'Pharisees', 'Sadducees'
];

const KNOWN_PLACES = [
  'Jerusalem', 'Judaea', 'Judea', 'Samaria', 'Galilee', 'Damascus', 'Antioch',
  'Nazareth', 'Bethlehem', 'Egypt', 'Rome', 'Ephesus', 'Corinth', 'Philippi',
  'Caesarea', 'Joppa', 'Gaza', 'Cyprus', 'Tarsus', 'Mount Olivet', 'Olivet',
  'Temple', 'Heaven', 'Earth', 'Upper Room', 'Solomon\'s Porch', 'Beautiful Gate'
];

const NUMBER_WORDS = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirty|forty|fifty|hundred|thousand|three thousand|five thousand|first|second|third|seventh|ninth|twelfth|fortieth|\d+)\b/gi;

function tokenize(text) {
  return (text || '')
    .replace(/[.,;:!?"'()—–-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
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

function extractQuickReference(verses) {
  const numbers = [];
  const people = [];
  const places = [];
  const lists = [];

  for (const v of verses) {
    const ref = `${v.book} ${v.chapter}:${v.verse}`;
    const text = v.text || '';

    // Numbers
    const numMatches = [...new Set((text.match(NUMBER_WORDS) || []).map((m) => m.trim()))];
    for (const num of numMatches) {
      numbers.push({ item: num, reference: ref, verse_id: v.id, snippet: text });
    }

    // People
    for (const person of KNOWN_PEOPLE) {
      const rx = new RegExp(`\\b${person.replace(/'/g, "\\'")}\\b`, 'g');
      if (rx.test(text)) {
        people.push({ item: person, reference: ref, verse_id: v.id, snippet: text });
      }
    }

    // Places
    for (const place of KNOWN_PLACES) {
      const rx = new RegExp(`\\b${place.replace(/'/g, "\\'")}\\b`, 'gi');
      if (rx.test(text)) {
        places.push({ item: place, reference: ref, verse_id: v.id, snippet: text });
      }
    }

    // Lists (verses with 2+ commas or semicolons indicating enumerations)
    const commaCount = (text.match(/[,;]/g) || []).length;
    if (commaCount >= 2 && /\band\b/i.test(text)) {
      lists.push({
        item: `List (${commaCount + 1} clauses)`,
        reference: ref,
        verse_id: v.id,
        snippet: text
      });
    }
  }

  return { numbers, people, places, lists };
}

module.exports = {
  computeUniqueWordsMap,
  extractQuickReference,
  tokenize
};
