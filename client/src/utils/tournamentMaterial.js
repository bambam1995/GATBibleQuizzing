const KNOWN_DIVISIONS = ['Beginner', 'Junior', 'Intermediate', 'Experienced'];

function cmpPos(chA, vA, chB, vB) {
  return chA !== chB ? chA - chB : vA - vB;
}

function getVerseCoords(verse) {
  if (!verse) return null;
  const ch = Number(verse.chapter);
  const v = Number(verse.verse);
  if (Number.isFinite(ch) && ch > 0 && Number.isFinite(v) && v > 0) {
    return { chapter: ch, verse: v };
  }
  const ref = String(verse.reference || '').trim();
  const m = ref.match(/(\d+)\s*:\s*(\d+)/);
  if (m) {
    return { chapter: Number(m[1]), verse: Number(m[2]) };
  }
  return null;
}

function getTournamentSortKey(t) {
  return String(t?.date || '9999-99-99');
}

export function getMatchingTournamentsForDivision(tournaments, divisionScope) {
  if (!Array.isArray(tournaments) || tournaments.length === 0) return [];
  const div = String(divisionScope || '').trim().toLowerCase();
  const filtered =
    !div || div === 'all'
      ? tournaments.slice()
      : tournaments.filter((t) => {
          const td = String(t?.divisions || '').trim().toLowerCase();
          if (!td || td.includes('all')) return true;
          return td.includes(div);
        });

  return filtered.sort((a, b) => {
    const cmp = getTournamentSortKey(a).localeCompare(getTournamentSortKey(b));
    if (cmp !== 0) return cmp;
    return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
}

export function pickDefaultTournament(tournaments, divisionScope) {
  const matching = getMatchingTournamentsForDivision(tournaments, divisionScope);
  if (matching.length === 0) return null;
  const todayISO = new Date().toISOString().slice(0, 10);
  const upcoming = matching.find((t) => String(t?.date || '') >= todayISO);
  return upcoming || matching[0];
}

export function extractDivisionCoverageSegment(materialCoverage, divisionScope) {
  const raw = String(materialCoverage || '').trim();
  if (!raw) return '';
  const segments = raw
    .split(/\s*[|/]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length <= 1) return raw;

  const div = String(divisionScope || '').trim().toLowerCase();
  if (div && KNOWN_DIVISIONS.some((d) => d.toLowerCase() === div)) {
    const exact = segments.find((s) => s.toLowerCase().includes(div));
    if (exact) return exact;
  }

  return raw;
}

export function filterVersesForTournament(verses, tournament, divisionScope) {
  const list = Array.isArray(verses) ? verses : [];
  if (!tournament || list.length === 0) {
    return {
      verses: list,
      label: 'All Division Verses',
      isFullDivision: true,
      hasExplicitRange: false
    };
  }

  const book = list[0]?.book || 'Psalms';
  const segment = extractDivisionCoverageSegment(tournament.material_coverage, divisionScope);

  if (!segment) {
    return {
      verses: list,
      label: 'All Division Verses',
      isFullDivision: true,
      hasExplicitRange: false
    };
  }

  // Strip parenthetical notes like "(83 verses; target ~130 to stay on track)" when parsing ranges,
  // while keeping segment intact for logging/checks.
  const cleanSegment = segment.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Explicit chapter:verse range (e.g., "Psalms 3:1–24:10" or "3:1-32:11")
  const cvRangeMatch = cleanSegment.match(
    /(\d+)\s*:\s*(\d+)\s*(?:[-–—]|\bto\b|\bthru\b|\bthrough\b)\s*(?:[A-Za-z0-9\s]+?\s+)?(\d+)\s*:\s*(\d+)/i
  );
  if (cvRangeMatch) {
    const sCh = Number(cvRangeMatch[1]);
    const sV = Number(cvRangeMatch[2]);
    const eCh = Number(cvRangeMatch[3]);
    const eV = Number(cvRangeMatch[4]);
    const matched = list.filter((verse) => {
      const c = getVerseCoords(verse);
      if (!c) return false;
      return cmpPos(c.chapter, c.verse, sCh, sV) >= 0 && cmpPos(c.chapter, c.verse, eCh, eV) <= 0;
    });
    return {
      verses: matched,
      label: `${book} ${sCh}:${sV}–${eCh}:${eV}`,
      isFullDivision: false,
      hasExplicitRange: true
    };
  }

  // 2. "thru" / "through" / "up to" endCh:endV (e.g., "thru Psalms 25:22")
  const thruMatch = cleanSegment.match(
    /(?:\bthru\b|\bthrough\b|\bup\s+to\b)\s+(?:[A-Za-z0-9\s]+?\s+)?(\d+)\s*:\s*(\d+)/i
  );
  if (thruMatch) {
    const eCh = Number(thruMatch[1]);
    const eV = Number(thruMatch[2]);
    const matched = list.filter((verse) => {
      const c = getVerseCoords(verse);
      if (!c) return false;
      return cmpPos(c.chapter, c.verse, eCh, eV) <= 0;
    });
    return {
      verses: matched,
      label: `Thru ${book} ${eCh}:${eV}`,
      isFullDivision: false,
      hasExplicitRange: true
    };
  }

  // 3. Explicit "All Verses" / "All Season" / "All Material"
  if (/\ball\s+(?:verses|season|material)\b/i.test(cleanSegment)) {
    return {
      verses: list,
      label: 'All Verses',
      isFullDivision: true,
      hasExplicitRange: false
    };
  }

  // 4. Chapter-only range (e.g., "Psalms 3–34", "Psalms 3–57")
  const chRangeMatch = cleanSegment.match(
    /(?:psalms?|ch\.?|chapters?)\s*(\d+)\s*(?:[-–—]|\bto\b|\bthru\b|\bthrough\b)\s*(\d+)(?!\s*:)/i
  );
  if (chRangeMatch) {
    const sCh = Number(chRangeMatch[1]);
    const eCh = Number(chRangeMatch[2]);
    if (sCh >= 1 && eCh >= sCh && eCh <= 150) {
      const matched = list.filter((verse) => {
        const c = getVerseCoords(verse);
        if (!c) return false;
        return c.chapter >= sCh && c.chapter <= eCh;
      });
      return {
        verses: matched,
        label: `${book} ${sCh}–${eCh}`,
        isFullDivision: false,
        hasExplicitRange: true
      };
    }
  }

  // Fallback: unparsed string -> full division pool
  return {
    verses: list,
    label: 'All Division Verses',
    isFullDivision: true,
    hasExplicitRange: false
  };
}
