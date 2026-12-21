const zlib = require('zlib');

const MAX_EXTRACTED_CHARS = 150000;
const MAX_PARSED_QUESTIONS = 500;
const MAX_PDF_PAGES = 120;

const BIBLE_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Psalm', 'Proverbs', 'Ecclesiastes', 'Song of Solomon',
  'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians',
  'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians',
  '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
  '1 John', '2 John', '3 John', 'Jude', 'Revelation',
  'Ps\\.?', 'Psa\\.?', 'Prov\\.?', 'Matt\\.?', 'Rom\\.?', 'Cor\\.?', 'Gal\\.?', 'Eph\\.?', 'Phil\\.?', 'Col\\.?', 'Heb\\.?'
];
const BIBLE_REF_REGEX = new RegExp(
  `\\b((?:${BIBLE_BOOKS.join('|')})\\s+\\d{1,3}:\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?)\\b`,
  'i'
);

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

/**
 * Pure-Node ZIP Central Directory extractor for DOCX `word/document.xml`.
 */
function extractDocxText(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  // Find End of Central Directory record (PK\x05\x06)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid DOCX archive (missing ZIP directory).');
  }

  const cdEntries = buf.readUInt16LE(eocdOffset + 10);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);

  let xmlText = null;
  for (let e = 0; e < cdEntries; e++) {
    if (cdOffset + 46 > buf.length) break;
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;

    const method = buf.readUInt16LE(cdOffset + 10);
    const compressedSize = buf.readUInt32LE(cdOffset + 20);
    const fileNameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);
    const fileName = buf.toString('utf8', cdOffset + 46, cdOffset + 46 + fileNameLen);

    if (fileName === 'word/document.xml') {
      if (localHeaderOffset + 30 > buf.length) break;
      const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compSlice = buf.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) {
        xmlText = compSlice.toString('utf8');
      } else if (method === 8) {
        xmlText = zlib.inflateRawSync(compSlice).toString('utf8');
      } else {
        throw new Error(`Unsupported DOCX compression method: ${method}`);
      }
      break;
    }

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  if (!xmlText) {
    throw new Error('Could not locate word/document.xml inside DOCX file.');
  }

  const normalized = xmlText
    .replace(/<w:br\b[^>]*\/?>/gi, '\n')
    .replace(/<w:cr\b[^>]*\/?>/gi, '\n')
    .replace(/<w:tab\b[^>]*\/?>/gi, '\t')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<\/w:tc>/gi, '  ')
    .replace(/<[^>]+>/g, '');

  return decodeXmlEntities(normalized)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Pure-Node RTF to plain text parser supporting destination skipping,
 * Windows-1252 hex escapes, and Unicode `\uN` sequences.
 */
function extractRtfText(buffer) {
  const input = (Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)).toString('latin1');
  const SKIP_DESTINATIONS = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer',
    'headerl', 'headerr', 'headerf', 'footerl', 'footerr', 'footerf',
    'generator', 'theme', 'datastore', 'xmlnstbl', 'listtable', 'listoverridetable',
    'revtbl', 'rsidtbl', 'operator', 'title', 'subject', 'author', 'company',
    'bkmkstart', 'bkmkend', 'fldinst', 'object', 'shpinst'
  ]);

  let i = 0;
  const len = input.length;
  let stack = [];
  let skipDepth = null;
  let ucSkip = 1;
  let out = '';

  const win1252Map = {
    0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
    0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
    0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
    0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ'
  };

  while (i < len) {
    const ch = input[i];
    if (ch === '{') {
      stack.push({ ucSkip, skipDepth });
      // Look ahead for \* or skip destination
      if (input[i + 1] === '\\' && input[i + 2] === '*') {
        if (skipDepth === null) skipDepth = stack.length;
      }
      i += 1;
      continue;
    }
    if (ch === '}') {
      const prev = stack.pop();
      if (prev) {
        ucSkip = prev.ucSkip;
        skipDepth = prev.skipDepth;
      } else {
        skipDepth = null;
      }
      i += 1;
      continue;
    }
    if (ch === '\\') {
      i += 1;
      if (i >= len) break;
      const next = input[i];
      if (next === '\\' || next === '{' || next === '}') {
        if (skipDepth === null) out += next;
        i += 1;
        continue;
      }
      if (next === '~') {
        if (skipDepth === null) out += ' ';
        i += 1;
        continue;
      }
      if (next === '-' || next === '_') {
        if (skipDepth === null) out += next === '_' ? '-' : '';
        i += 1;
        continue;
      }
      if (next === '\n' || next === '\r') {
        if (skipDepth === null) out += '\n';
        i += 1;
        continue;
      }
      if (next === "'") {
        const hex = input.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          const code = parseInt(hex, 16);
          if (skipDepth === null) {
            out += win1252Map[code] || String.fromCharCode(code);
          }
          i += 3;
          continue;
        }
        i += 1;
        continue;
      }

      // Control word
      let word = '';
      while (i < len && /[a-zA-Z]/.test(input[i])) {
        word += input[i];
        i += 1;
      }
      let numStr = '';
      if (i < len && (input[i] === '-' || /\d/.test(input[i]))) {
        if (input[i] === '-') {
          numStr += '-';
          i += 1;
        }
        while (i < len && /\d/.test(input[i])) {
          numStr += input[i];
          i += 1;
        }
      }
      if (i < len && input[i] === ' ') i += 1; // trailing delimiter space

      const param = numStr !== '' ? parseInt(numStr, 10) : null;

      if (SKIP_DESTINATIONS.has(word)) {
        if (skipDepth === null) skipDepth = stack.length;
        continue;
      }
      if (word === 'uc' && param !== null) {
        ucSkip = Math.max(0, param);
        continue;
      }
      if (skipDepth !== null) continue;

      if (word === 'par' || word === 'line' || word === 'row') {
        out += '\n';
      } else if (word === 'tab' || word === 'cell') {
        out += '\t';
      } else if (word === 'emdash') {
        out += '—';
      } else if (word === 'endash') {
        out += '–';
      } else if (word === 'lquote' || word === 'rquote') {
        out += "'";
      } else if (word === 'ldblquote' || word === 'rdblquote') {
        out += '"';
      } else if (word === 'u' && param !== null) {
        const cp = param < 0 ? param + 65536 : param;
        out += String.fromCharCode(cp);
        // Skip fallback ANSI characters per \ucN
        let skipped = 0;
        while (skipped < ucSkip && i < len) {
          if (input[i] === '\\' && input[i + 1] === "'") {
            i += 4;
          } else {
            i += 1;
          }
          skipped += 1;
        }
      }
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    if (skipDepth === null) out += ch;
    i += 1;
  }

  return out
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Best-effort pure-Node text extractor for legacy binary `.doc` (Word 97–2003).
 * Scans readable UTF-16LE and ASCII text runs while filtering OLE metadata noise.
 */
function extractLegacyDocText(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

  // If someone renamed an RTF or plain text file to .doc, detect cleanly
  const head = buf.subarray(0, 64).toString('latin1');
  if (head.startsWith('{\\rtf')) {
    return extractRtfText(buf);
  }
  if (head.startsWith('PK\x03\x04')) {
    return extractDocxText(buf);
  }

  const NOISE_RE = /(?:Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|CompObj|Microsoft Office|Times New Roman|Calibri|Cambria|Normal\.dot|Default Paragraph Font|Table Normal|Heading \d|http:\/\/schemas\.|urn:schemas)/i;

  const collectRuns = (decoded, minLen) => {
    const rawRuns = decoded.split(/[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFD]+/);
    const clean = [];
    for (const run of rawRuns) {
      const s = run.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
      if (s.length < minLen) continue;
      if (NOISE_RE.test(s)) continue;
      const alphaCount = (s.match(/[A-Za-z]/g) || []).length;
      if (alphaCount < Math.max(4, Math.floor(s.length * 0.4))) continue;
      // Skip runs dominated by random uppercase garbage or symbols
      const weirdCount = (s.match(/[^\x20-\x7E\n\t‘’“”–—•…]/g) || []).length;
      if (weirdCount > s.length * 0.1) continue;
      clean.push(s);
    }
    return clean;
  };

  // Word 97–2003 stores Unicode runs aligned on 2-byte boundaries
  const u16Runs = collectRuns(buf.toString('utf16le'), 16);
  const asciiRuns = collectRuns(buf.toString('latin1'), 16);

  const scoreRuns = (runs) =>
    runs.reduce((sum, r) => sum + (r.match(/[A-Za-z]{3,}/g) || []).length, 0);

  const best = scoreRuns(u16Runs) >= scoreRuns(asciiRuns) ? u16Runs : asciiRuns;
  if (best.length === 0) {
    return '';
  }

  return best
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts readable text from PDF using pdfjs-dist legacy build.
 */
async function extractPdfText(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const loadingTask = pdfjs.getDocument({
    data,
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true
  });
  const doc = await loadingTask.promise;
  const pageCount = Math.min(doc.numPages || 0, MAX_PDF_PAGES);
  const pagesText = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let lines = [];
    let currentLine = '';
    let lastY = null;

    for (const item of content.items || []) {
      const str = typeof item.str === 'string' ? item.str : '';
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
      if (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
        currentLine += ' ';
      }
      currentLine += str;
      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    if (lines.length > 0) {
      pagesText.push(lines.join('\n'));
    }
  }

  return pagesText.join('\n\n').trim();
}

function detectQuestionType(text) {
  const s = String(text || '');
  if (/\bquote\b/i.test(s)) return 'Quote';
  if (/\baccording\s+to\b/i.test(s)) return 'According-To';
  if (/\bfinish\s+this\s+verse\b|\bcompletion\b/i.test(s)) return 'Completion';
  if (/\breference\b|\bchapter\s+and\s+verse\b/i.test(s)) return 'Reference';
  if (/\bsituation\b/i.test(s)) return 'Situation';
  if (/\b3[- ]?part\b/i.test(s)) return '3-Part';
  if (/\b2[- ]?part\b|\btwo[- ]?part\b/i.test(s)) return '2-Part';
  if (/\bbonus\b|\brebound\b/i.test(s)) return 'Bonus/Rebound';
  return 'Question';
}

function detectPoints(text) {
  const m = String(text || '').match(/\b(10|20|30)\s*(?:pt|pts|point|points)\b/i)
    || String(text || '').match(/[\[(]\s*(10|20|30)\s*[\])]/);
  return m ? Number(m[1]) : null;
}

function extractReference(text) {
  const m = String(text || '').match(BIBLE_REF_REGEX);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

/**
 * Parses UPCI-style numbered questions or Q:/A: blocks into structured question objects.
 */
function parseQuestionsFromText(rawText) {
  const text = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!text) return [];

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const blocks = [];
  let current = null;

  const NUMBERED_START = /^(?:Q(?:uestion)?\s*#?\s*|#)?(\d{1,3})\s*[.):\-–]\s+(.+)$/i;
  const EXPLICIT_Q_START = /^(?:Q(?:uestion)?)\s*:\s*(.+)$/i;

  for (const line of lines) {
    // Skip obvious answer lines so they stay attached to current question
    if (/^(?:A(?:ns(?:wer)?)?)\s*[:.\-–]/i.test(line)) {
      if (current) current.lines.push(line);
      continue;
    }

    const numMatch = line.match(NUMBERED_START);
    const qMatch = line.match(EXPLICIT_Q_START);

    if (numMatch) {
      if (current) blocks.push(current);
      current = {
        number: Number(numMatch[1]),
        lines: [numMatch[2].trim()]
      };
      continue;
    }

    if (qMatch) {
      if (current) blocks.push(current);
      current = {
        number: blocks.length + 1,
        lines: [qMatch[1].trim()]
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  const parsed = [];
  for (let i = 0; i < blocks.length && parsed.length < MAX_PARSED_QUESTIONS; i++) {
    const b = blocks[i];
    const fullBlock = b.lines.join('\n').trim();
    if (!fullBlock || fullBlock.length < 4) continue;

    let questionText = fullBlock;
    let answerText = '';

    // Split on explicit A: / Ans: / Answer: marker
    const ansSplit = fullBlock.match(/^(.*?)(?:\n|\s+)(?:A(?:ns(?:wer)?)?)\s*[:.\-–]\s*([\s\S]+)$/i);
    if (ansSplit) {
      questionText = ansSplit[1].trim();
      answerText = ansSplit[2].trim();
    } else if (b.lines.length >= 2 && b.lines[0].includes('?')) {
      questionText = b.lines[0].trim();
      answerText = b.lines.slice(1).join(' ').trim();
    } else if (b.lines.length >= 2 && /\b(quote|finish|according to)\b/i.test(b.lines[0])) {
      questionText = b.lines[0].trim();
      answerText = b.lines.slice(1).join(' ').trim();
    }

    const reference = extractReference(answerText) || extractReference(questionText);
    const points = detectPoints(questionText) || detectPoints(fullBlock);
    const type = detectQuestionType(questionText);

    parsed.push({
      id: `q-${i + 1}`,
      number: b.number || i + 1,
      type,
      points,
      question: questionText.replace(/\s+/g, ' ').trim(),
      answer: answerText.replace(/\s+/g, ' ').trim(),
      reference
    });
  }

  return parsed;
}

async function extractDocumentText(buffer, format) {
  let extractedText = '';
  let warning = null;

  try {
    if (format === 'pdf') {
      extractedText = await extractPdfText(buffer);
      if (!extractedText) {
        warning = 'File uploaded successfully, but no selectable text was found (it may be a scanned/image PDF). Team members can still view/download it, or you can enter entries manually.';
      }
    } else if (format === 'docx') {
      extractedText = extractDocxText(buffer);
    } else if (format === 'rtf') {
      extractedText = extractRtfText(buffer);
    } else if (format === 'doc') {
      extractedText = extractLegacyDocText(buffer);
      if (!extractedText) {
        warning = 'Legacy .doc file uploaded successfully! No plain text could be extracted automatically — team members can still download it, or add entries manually.';
      }
    }
  } catch (err) {
    warning = `File saved for download, but automatic text extraction failed (${err.message}). You can still add entries manually.`;
    extractedText = '';
  }

  if (extractedText.length > MAX_EXTRACTED_CHARS) {
    extractedText = extractedText.slice(0, MAX_EXTRACTED_CHARS);
  }

  return { extractedText, warning };
}

async function extractQuestionSetFromBuffer(buffer, format) {
  const { extractedText, warning } = await extractDocumentText(buffer, format);
  const questions = extractedText ? parseQuestionsFromText(extractedText) : [];
  return { extractedText, questions, warning };
}

module.exports = {
  extractDocumentText,
  extractQuestionSetFromBuffer,
  parseQuestionsFromText,
  extractDocxText,
  extractRtfText,
  extractLegacyDocText
};
