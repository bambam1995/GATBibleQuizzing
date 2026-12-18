/**
 * Shared "Need to Review" logic for verses that have already been studied.
 * Used identically across Dashboard, Progress, Quote & Level, and Review Games.
 */

export function parseUtcTimestamp(ts) {
  if (!ts) return null;
  const raw = String(ts).trim();
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function isVerseStudied(v) {
  return Boolean(
    v?.last_quizzed_at ||
      Number(v?.mastery_level || 1) >= 2 ||
      (Number(v?.total_correct) || 0) > 0 ||
      (Number(v?.total_errors) || 0) > 0
  );
}

export function isSameLocalDay(ms, nowMs = Date.now()) {
  if (!ms) return false;
  const a = new Date(ms);
  const b = new Date(nowMs);
  if (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  ) {
    return true;
  }
  return nowMs - ms < 16 * 60 * 60 * 1000 && nowMs >= ms;
}

export const REVIEW_BADGE_CLASSES = {
  rose: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  amber: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  sky: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  violet: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  slate: 'bg-slate-800 text-slate-400 border-slate-700'
};

export function getReviewStatus(v, nowMs = Date.now()) {
  if (!isVerseStudied(v)) {
    return {
      studied: false,
      needsReview: false,
      reviewedToday: false,
      reason: null,
      badge: 'slate',
      priority: 99,
      daysSince: null
    };
  }

  const lastMs = parseUtcTimestamp(v.last_quizzed_at);
  const daysSince = lastMs !== null ? Math.max(0, (nowMs - lastMs) / 86400000) : null;
  const reviewedToday = Boolean(lastMs !== null && isSameLocalDay(lastMs, nowMs));
  const lvl = Number(v.mastery_level || 1);
  const recentMiss = (Number(v.total_errors) || 0) > 0 && (Number(v.correct_streak) || 0) === 0;

  if (recentMiss) {
    return {
      studied: true,
      needsReview: true,
      reviewedToday,
      reason: 'Missed recently',
      badge: 'rose',
      priority: 1,
      daysSince
    };
  }

  if (lvl <= 2 && !reviewedToday) {
    const d = daysSince !== null ? Math.floor(daysSince) : 0;
    return {
      studied: true,
      needsReview: true,
      reviewedToday: false,
      reason: d >= 1 ? `L${lvl} • ${d}d ago` : `L${lvl} • Review daily`,
      badge: 'amber',
      priority: 2,
      daysSince
    };
  }

  if (lvl === 3 && (daysSince === null || daysSince >= 2)) {
    return {
      studied: true,
      needsReview: true,
      reviewedToday,
      reason: daysSince !== null ? `L3 • ${Math.floor(daysSince)}d since review` : 'L3 • Due for review',
      badge: 'sky',
      priority: 3,
      daysSince
    };
  }

  if (lvl >= 4 && (daysSince === null || daysSince >= 7)) {
    return {
      studied: true,
      needsReview: true,
      reviewedToday,
      reason: daysSince !== null ? `L4 • ${Math.floor(daysSince)}d refresher` : 'L4 • Refresher check',
      badge: 'violet',
      priority: 4,
      daysSince
    };
  }

  return {
    studied: true,
    needsReview: false,
    reviewedToday,
    reason: reviewedToday ? 'Reviewed today ✓' : 'Fresh',
    badge: 'emerald',
    priority: 50,
    daysSince
  };
}

export function getNeedToReviewVerses(progressRows = [], nowMs = Date.now()) {
  const out = [];
  for (const v of progressRows) {
    const status = getReviewStatus(v, nowMs);
    if (status.needsReview) {
      out.push({ ...v, reviewStatus: status });
    }
  }
  out.sort((a, b) => {
    if (a.reviewStatus.priority !== b.reviewStatus.priority) {
      return a.reviewStatus.priority - b.reviewStatus.priority;
    }
    const da = a.reviewStatus.daysSince ?? 9999;
    const db = b.reviewStatus.daysSince ?? 9999;
    if (db !== da) return db - da;
    return (a.chapter - b.chapter) || (a.verse - b.verse);
  });
  return out;
}

export function getStudiedVerses(progressRows = []) {
  return progressRows.filter(isVerseStudied);
}
