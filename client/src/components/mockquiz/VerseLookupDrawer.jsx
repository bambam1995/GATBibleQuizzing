import React, { useEffect, useMemo, useState } from 'react';
import { Search, X, BookOpen, CornerDownLeft } from 'lucide-react';
import { formatVerseRef } from '../../utils/api';

function highlightMatch(text, term) {
  const clean = String(term || '').trim();
  if (!clean || clean.length < 2) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(text || '').split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((p, i) =>
    p.toLowerCase() === clean.toLowerCase() ? (
      <mark key={i} className="bg-amber-500/35 text-amber-200 px-0.5 rounded font-bold">
        {p}
      </mark>
    ) : (
      <React.Fragment key={i}>{p}</React.Fragment>
    )
  );
}

export default function VerseLookupDrawer({
  open,
  onClose,
  verses = [],
  concordance = null,
  onSelectVerse,
  initialQuery = ''
}) {
  const [query, setQuery] = useState(initialQuery || '');

  useEffect(() => {
    if (open && initialQuery !== undefined) {
      setQuery(initialQuery || '');
    }
  }, [open, initialQuery]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return verses.slice(0, 20);
    return verses
      .filter((v) => {
        const ref = formatVerseRef(v).toLowerCase();
        return ref.includes(q) || String(v.text || '').toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [query, verses]);

  const wordCounts = useMemo(() => {
    const m = new Map();
    for (const bucket of [
      { key: '1x', list: concordance?.oneX || [] },
      { key: '2x', list: concordance?.twoX || [] },
      { key: '3x', list: concordance?.threeX || [] }
    ]) {
      for (const e of bucket.list) {
        m.set(e.word, bucket.key);
      }
    }
    return m;
  }, [concordance]);

  const queryRarity = useMemo(() => {
    const clean = query.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!clean || query.trim().includes(' ')) return null;
    return wordCounts.get(clean) || null;
  }, [query, wordCounts]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end print:hidden">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-[#0f172a] border-l border-slate-700 h-full flex flex-col shadow-2xl">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-black text-white">Quick Verse &amp; Word Lookup</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800 space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search verse ref (23:1), phrase, or jump word…"
              className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-400 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white outline-none"
            />
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              {results.length} hit{results.length === 1 ? '' : 's'} shown ({verses.length} in pool)
            </span>
            {queryRarity && (
              <span
                className={`px-2 py-0.5 rounded-full font-extrabold border ${
                  queryRarity === '1x'
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : queryRarity === '2x'
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    : 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                }`}
              >
                {queryRarity} word in pool
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching verses found in the active division pool.
            </div>
          ) : (
            results.map((v) => {
              const byV = concordance?.byVerse?.[v.id] || {};
              return (
                <div
                  key={v.id}
                  className="rounded-xl bg-[#111827] border border-slate-800 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-indigo-300">{formatVerseRef(v)}</span>
                    {onSelectVerse && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectVerse(v);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-[10px] font-bold text-indigo-200"
                      >
                        <CornerDownLeft className="w-3 h-3" /> Use Prompt
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{highlightMatch(v.text, query)}</p>
                  {byV.oneX?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {byV.oneX.slice(0, 6).map((w) => (
                        <span
                          key={w}
                          className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] text-amber-300 font-semibold"
                        >
                          1x: {w}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
