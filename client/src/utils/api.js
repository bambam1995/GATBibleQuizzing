const TOKEN_KEY = 'quizout_auth_token';

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function downloadWithAuth(path) {
  const token = getAuthToken();
  const sep = path.includes('?') ? '&' : '?';
  window.location.href = token ? `${path}${sep}token=${encodeURIComponent(token)}` : path;
}

export async function apiFetch(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(path, {
    ...options,
    headers
  });

  if (res.status === 401 && !path.includes('/auth/login')) {
    clearAuthToken();
    window.dispatchEvent(new CustomEvent('quizout:unauthorized'));
  }

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data.error) errMsg = data.error;
    } catch {}
    throw new Error(errMsg);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return res.json();
  }
  return res.text();
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'just now';
  const normalized = isoString.includes('T') ? isoString : `${isoString.replace(' ', 'T')}Z`;
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(normalized).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export const MASTERY_META = {
  1: {
    label: 'Level 1 — Exposed',
    short: 'L1 Exposed',
    color: 'text-rose-300',
    bg: 'bg-rose-500/20',
    border: 'border-rose-500/40',
    bar: 'bg-rose-500',
    heat: 'bg-rose-500/25 border-rose-500/50 text-rose-200 hover:bg-rose-500/35'
  },
  2: {
    label: 'Level 2 — Familiar',
    short: 'L2 Familiar',
    color: 'text-amber-300',
    bg: 'bg-amber-500/20',
    border: 'border-amber-500/40',
    bar: 'bg-amber-500',
    heat: 'bg-amber-500/25 border-amber-500/50 text-amber-200 hover:bg-amber-500/35'
  },
  3: {
    label: 'Level 3 — Recitable',
    short: 'L3 Recitable',
    color: 'text-sky-300',
    bg: 'bg-sky-500/20',
    border: 'border-sky-500/40',
    bar: 'bg-sky-500',
    heat: 'bg-sky-500/25 border-sky-500/50 text-sky-200 hover:bg-sky-500/35'
  },
  4: {
    label: 'Level 4 — Quiz-Ready',
    short: 'L4 Mastered',
    color: 'text-emerald-300',
    bg: 'bg-emerald-500/20',
    border: 'border-emerald-500/40',
    bar: 'bg-emerald-500',
    heat: 'bg-emerald-500/25 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/35'
  }
};

export const MEMORIZATION_METHODS = [
  { id: 'phrase-chain', label: '1. Phrase-Chaining (10–15x)', shortLabel: 'Phrase-Chain', desc: 'Stack phrases aloud with looking & blind reps' },
  { id: 'whole-verse', label: '2. Whole-Verse Drill', shortLabel: 'Whole-Verse', desc: 'Read whole verse aloud, recall blind, verify' },
  { id: 'write-erase', label: '3. Write & Erase / First-Letter', shortLabel: 'Write & Erase', desc: 'Type or reveal first letters & fade words' },
  { id: 'audio-partner', label: '4. Audio & Call-Response', shortLabel: 'Audio & Partner', desc: 'Record voice, car-ride loop, partner cues' },
  { id: 'context-first', label: '5. Context-First Pass', shortLabel: 'Context-First', desc: '5W hooks & similar-verse comparisons' },
  { id: 'flashcards', label: 'Flashcards', shortLabel: 'Flashcards', desc: 'Tap-to-flip reference & verse cards' }
];

export function formatVerseRef(verseOrRef, explicitNum = null) {
  if (!verseOrRef) return '';
  if (typeof verseOrRef === 'object') {
    const ref =
      verseOrRef.reference ||
      (verseOrRef.book ? `${verseOrRef.book} ${verseOrRef.chapter}:${verseOrRef.verse}` : '');
    const num = Number(explicitNum ?? verseOrRef.verse_number ?? 0);
    return num > 0 ? `${ref} (#${num})` : ref;
  }
  const num = Number(explicitNum || 0);
  return num > 0 ? `${verseOrRef} (#${num})` : String(verseOrRef);
}

export function getDeviceMapsUrl(rawLocation) {
  const clean = String(rawLocation || '').trim();
  if (!clean || /\bTBD\b/i.test(clean)) return null;

  const query = clean
    .replace(/\s*\([^)]*pastor[^)]*\)/gi, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();
  if (!query) return null;

  const encoded = encodeURIComponent(query);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroid = /Android/i.test(ua);
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

  if (isAndroid) return `geo:0,0?q=${encoded}`;
  if (isIOS) return `https://maps.apple.com/?q=${encoded}`;
  return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
