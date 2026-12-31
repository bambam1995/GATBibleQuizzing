function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateCompact(dateObj) {
  return `${dateObj.getUTCFullYear()}${pad2(dateObj.getUTCMonth() + 1)}${pad2(dateObj.getUTCDate())}`;
}

function slugify(str) {
  return (
    String(str || 'tournament')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'tournament'
  );
}

/**
 * Parses a tournament start date (YYYY-MM-DD) and optional multi-day end date
 * from the name/arrival_time (e.g. "(Jan 29–30)", "(Jul 17–22)").
 * Returns RFC 5545 all-day compact strings: { startDate, endDateExclusive }.
 */
export function parseTournamentDateSpan(tournament) {
  const rawDate = String(tournament?.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return null;

  const [y, m, d] = rawDate.split('-').map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d));
  let endUtc = new Date(Date.UTC(y, m - 1, d)); // inclusive end date

  const haystack = `${tournament?.name || ''} ${tournament?.arrival_time || ''}`;
  // Match same-month ranges like "Jan 29–30", "Mar 11-13", "Jul 17–22"
  const rangeMatch = haystack.match(
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\s*[–—-]\s*(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+)?(\d{1,2})\b/i
  );

  if (rangeMatch) {
    const firstDay = Number(rangeMatch[1]);
    const lastDay = Number(rangeMatch[2]);
    if (firstDay === d && lastDay >= 1 && lastDay <= 31) {
      if (lastDay >= d) {
        endUtc = new Date(Date.UTC(y, m - 1, lastDay));
      } else {
        // Cross-month span (e.g., Jan 30–Feb 1)
        endUtc = new Date(Date.UTC(y, m, lastDay));
      }
    }
  }

  // RFC 5545 DTEND for VALUE=DATE is exclusive (day after the final day)
  const exclusiveEnd = new Date(endUtc.getTime() + 86400000);
  return {
    startDate: formatDateCompact(startUtc),
    endDateExclusive: formatDateCompact(exclusiveEnd)
  };
}

export function cleanCalendarLocation(rawLocation) {
  const clean = String(rawLocation || '').trim();
  if (!clean || /\bTBD\b/i.test(clean)) return '';
  return clean
    .replace(/\s*\([^)]*pastor[^)]*\)/gi, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();
}

export function buildTournamentDescription(tournament) {
  const lines = [];
  if (tournament?.divisions) lines.push(`Divisions: ${tournament.divisions}`);
  if (tournament?.material_coverage) lines.push(`Material Coverage: ${tournament.material_coverage}`);
  if (tournament?.arrival_time) lines.push(`Arrival Time: ${tournament.arrival_time}`);
  if (tournament?.location) lines.push(`Venue: ${tournament.location}`);
  if (tournament?.notes) lines.push(`\nNotes: ${tournament.notes}`);
  if (tournament?.packing_list) lines.push(`\nPacking List: ${tournament.packing_list}`);
  lines.push('\nAdded from Sword Drills (UPCI Bible Quizzing)');
  return lines.join('\n');
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatUtcStamp(dateObj = new Date()) {
  return (
    `${dateObj.getUTCFullYear()}${pad2(dateObj.getUTCMonth() + 1)}${pad2(dateObj.getUTCDate())}` +
    `T${pad2(dateObj.getUTCHours())}${pad2(dateObj.getUTCMinutes())}${pad2(dateObj.getUTCSeconds())}Z`
  );
}

export function buildIcsContent(tournaments, calendarName = 'Sword Drills — UPCI 2027 Tournaments') {
  const list = Array.isArray(tournaments) ? tournaments : [tournaments];
  const dtStamp = formatUtcStamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sword Drills//UPCI Bible Quizzing//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`
  ];

  for (const t of list) {
    const span = parseTournamentDateSpan(t);
    if (!span) continue;
    const loc = cleanCalendarLocation(t.location);
    const uid = `sword-drills-t-${t.id || slugify(t.name)}-${span.startDate}@sworddrills.app`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${span.startDate}`);
    lines.push(`DTEND;VALUE=DATE:${span.endDateExclusive}`);
    lines.push(`SUMMARY:${escapeIcsText(t.name || 'UPCI Bible Quiz Tournament')}`);
    if (loc) lines.push(`LOCATION:${escapeIcsText(loc)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(buildTournamentDescription(t))}`);
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-P1D');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(`Tomorrow: ${t.name || 'UPCI Bible Quiz Tournament'}`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadTournamentIcs(tournamentOrArray, customFilename = null, calendarName = undefined) {
  const list = Array.isArray(tournamentOrArray) ? tournamentOrArray : [tournamentOrArray];
  const ics = buildIcsContent(list, calendarName);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const defaultName =
    list.length === 1
      ? `${slugify(list[0].name)}.ics`
      : 'sword-drills-upci-2027-tournaments.ics';
  const a = document.createElement('a');
  a.href = url;
  a.download = customFilename || defaultName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getGoogleCalendarUrl(tournament) {
  const span = parseTournamentDateSpan(tournament);
  if (!span) return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: tournament.name || 'UPCI Bible Quiz Tournament',
    dates: `${span.startDate}/${span.endDateExclusive}`,
    details: buildTournamentDescription(tournament)
  });
  const loc = cleanCalendarLocation(tournament.location);
  if (loc) params.set('location', loc);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
