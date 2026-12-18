import React, { useEffect, useState } from 'react';
import {
  Upload,
  X,
  FileSpreadsheet,
  CheckCircle2,
  Sparkles,
  BookOpen,
  DownloadCloud,
  Loader2
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') {
      current += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseMaterialInput(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    const arr = JSON.parse(trimmed);
    return arr
      .filter((v) => v.book && v.chapter && v.verse && v.text)
      .map((v) => ({
        book: String(v.book).trim(),
        chapter: Number(v.chapter),
        verse: Number(v.verse),
        text: String(v.text).trim(),
        division_tag: v.division_tag || 'All'
      }));
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  const verses = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (i === 0 && cols[0].toLowerCase() === 'book') continue;
    if (cols.length >= 4) {
      verses.push({
        book: cols[0],
        chapter: Number(cols[1]),
        verse: Number(cols[2]),
        text: cols[3],
        division_tag: cols[4] || 'All'
      });
    }
  }
  return verses.filter((v) => v.book && !Number.isNaN(v.chapter) && !Number.isNaN(v.verse) && v.text);
}

const DIVISION_OPTIONS = ['All', 'Beginner', 'Junior', 'Intermediate', 'Experienced'];

export default function MaterialImporterModal({ onClose, onImported }) {
  const { addToast } = useApp();
  const [modeTab, setModeTab] = useState('official'); // 'official' | 'custom' | 'csv'

  // Official UPCI Season Auto-Pull state
  const [seasons, setSeasons] = useState([]);
  const [activeSeason, setActiveSeason] = useState(null);
  const [selectedSeasonId, setSelectedSeasonId] = useState('upci-2027-all');
  const [loadingSeasons, setLoadingSeasons] = useState(true);
  const [replaceOfficial, setReplaceOfficial] = useState(true);

  // Custom KJV Reference Auto-Pull state
  const [customRefs, setCustomRefs] = useState('Psalms 23\nActs 2:1-4, 38-39');
  const [customDivision, setCustomDivision] = useState('All');
  const [replaceCustom, setReplaceCustom] = useState(false);

  // CSV / JSON state
  const [rawText, setRawText] = useState(
    `book,chapter,verse,text,division_tag\nActs,5,29,"Then Peter and the other apostles answered and said, We ought to obey God rather than men.",All\nActs,5,42,"And daily in the temple, and in every house, they ceased not to teach and preach Jesus Christ.",Intermediate`
  );
  const [replaceCsv, setReplaceCsv] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoadingSeasons(true);
    apiFetch('/api/material/seasons')
      .then((data) => {
        if (!mounted) return;
        setSeasons(data.seasons || []);
        setActiveSeason(data.activeSeason || null);
        if (data.activeSeason?.id) {
          setSelectedSeasonId(data.activeSeason.id);
        } else if (data.seasons?.[0]?.id) {
          setSelectedSeasonId(data.seasons[0].id);
        }
      })
      .catch((err) => {
        if (mounted) setError(err.message);
      })
      .finally(() => {
        if (mounted) setLoadingSeasons(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  let preview = [];
  try {
    preview = parseMaterialInput(rawText);
  } catch {
    preview = [];
  }

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setError('');
  };

  const handlePullOfficial = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch('/api/material/pull-official', {
        method: 'POST',
        body: JSON.stringify({
          seasonId: selectedSeasonId,
          replaceExisting: replaceOfficial
        })
      });
      const divSummary = res.countsByDivision
        ? Object.entries(res.countsByDivision)
            .filter(([, c]) => c > 0)
            .map(([d, c]) => `${d}: ${c}`)
            .join(' • ')
        : '';
      addToast({
        type: 'success',
        title: 'Official UPCI Material Loaded!',
        body: `${res.importedCount} KJV verses imported.${divSummary ? ` (${divSummary})` : ''}`
      });
      if (onImported) onImported();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePullCustom = async () => {
    setError('');
    if (!customRefs.trim()) {
      setError('Enter at least one Bible reference (e.g., "Psalms 23" or "Acts 2:38-39").');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/material/pull-custom', {
        method: 'POST',
        body: JSON.stringify({
          referencesText: customRefs,
          divisionTag: customDivision,
          replaceExisting: replaceCustom
        })
      });
      addToast({
        type: 'success',
        title: 'KJV Verses Imported!',
        body: `Fetched and loaded ${res.importedCount} KJV verses (${customDivision}).`
      });
      if (onImported) onImported();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    setError('');
    try {
      const verses = parseMaterialInput(rawText);
      if (verses.length === 0) {
        setError('No valid verses detected. Use CSV (book,chapter,verse,text,division_tag) or JSON array.');
        return;
      }
      setBusy(true);
      const res = await apiFetch('/api/verses/import', {
        method: 'POST',
        body: JSON.stringify({ verses, replaceExisting: replaceCsv })
      });
      addToast({
        type: 'success',
        title: 'Material Imported!',
        body: `Imported ${res.importedCount} verses and recalculated unique words.`
      });
      if (onImported) onImported();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="font-bold text-white leading-tight">Season Material Manager (KJV)</h3>
              {activeSeason && (
                <p className="text-[11px] text-emerald-400 font-semibold mt-0.5">
                  Active: {activeSeason.name} ({activeSeason.totalVerses} verses)
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 bg-[#0f172a] border-b border-slate-800 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setModeTab('official'); setError(''); }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              modeTab === 'official'
                ? 'border-indigo-500 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Auto-Pull Official Season
          </button>
          <button
            type="button"
            onClick={() => { setModeTab('custom'); setError(''); }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              modeTab === 'custom'
                ? 'border-sky-500 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <DownloadCloud className="w-3.5 h-3.5" /> Pull Any KJV Passage
          </button>
          <button
            type="button"
            onClick={() => { setModeTab('csv'); setError(''); }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              modeTab === 'csv'
                ? 'border-emerald-500 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> CSV / JSON Import
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {modeTab === 'official' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Select an official UPCI season below to automatically fetch the exact KJV verses, division tags, and unique words:
              </p>

              {loadingSeasons ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" /> Loading season presets...
                </div>
              ) : (
                <div className="space-y-2.5">
                  {seasons.map((s) => {
                    const selected = selectedSeasonId === s.id;
                    const isActive = activeSeason?.id === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSeasonId(s.id)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                          selected
                            ? 'bg-indigo-600/15 border-indigo-500 shadow-lg shadow-indigo-500/10'
                            : 'bg-[#0b0f19] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">{s.name}</span>
                            {s.recommended && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                Recommended
                              </span>
                            )}
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                Loaded Now
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-indigo-300">{s.book}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">{s.summary}</p>
                        {s.expectedCounts && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {Object.entries(s.expectedCounts)
                              .filter(([, count]) => count > 0)
                              .map(([div, count]) => (
                                <span
                                  key={div}
                                  className="px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700 text-[10px] font-semibold text-slate-300"
                                >
                                  {div}: {count} verses
                                </span>
                              ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={replaceOfficial}
                  onChange={(e) => setReplaceOfficial(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-600 text-indigo-500"
                />
                Replace existing sample/season verses with this selection (recommended when starting a new season)
              </label>
            </div>
          )}

          {modeTab === 'custom' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Enter any KJV chapters or verse ranges (one per line or separated by commas/semicolons). Examples:{' '}
                <code className="text-sky-300">Psalms 23</code>,{' '}
                <code className="text-sky-300">Acts 2:1-4, 38-39</code>,{' '}
                <code className="text-sky-300">1 Corinthians 13:1-13</code>.
              </p>
              <textarea
                rows={5}
                value={customRefs}
                onChange={(e) => setCustomRefs(e.target.value)}
                placeholder={'Psalms 23\nActs 2:1-4, 38-39\nRomans 8:28-30'}
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-300">Assign to Division:</label>
                <select
                  value={customDivision}
                  onChange={(e) => setCustomDivision(e.target.value)}
                  className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  {DIVISION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d === 'All' ? 'All Divisions' : d}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceCustom}
                  onChange={(e) => setReplaceCustom(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-600 text-sky-500"
                />
                Replace all existing verses (unchecked = add/merge into current material)
              </label>
            </div>
          )}

          {modeTab === 'csv' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  Paste CSV (<code className="text-indigo-300">book,chapter,verse,text,division_tag</code>) or a JSON array of verses. Unique words are recalculated automatically.
                </p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Upload CSV/JSON File
                  <input type="file" accept=".csv,.json,.txt" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>

              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-indigo-500"
              />

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceCsv}
                  onChange={(e) => setReplaceCsv(e.target.checked)}
                  className="rounded bg-slate-800 border-slate-600 text-indigo-500"
                />
                Replace all existing season verses (unchecked = merge/update by Book + Chapter + Verse)
              </label>

              <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3">
                <div className="text-xs font-bold text-slate-300 mb-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Parsed Preview ({preview.length} verses ready)
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {preview.slice(0, 6).map((v, i) => (
                    <div key={i} className="text-xs text-slate-300 bg-slate-800/60 rounded-lg px-2.5 py-1.5">
                      <span className="font-bold text-indigo-300 mr-2">
                        {v.book} {v.chapter}:{v.verse}
                      </span>
                      <span className="text-slate-400">{v.text.slice(0, 95)}{v.text.length > 95 ? '...' : ''}</span>
                    </div>
                  ))}
                  {preview.length > 6 && (
                    <div className="text-[11px] text-slate-500 pl-2">+{preview.length - 6} more verses...</div>
                  )}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end gap-2 bg-[#0f172a]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
          >
            Cancel
          </button>

          {modeTab === 'official' && (
            <button
              disabled={busy || loadingSeasons || !selectedSeasonId}
              onClick={handlePullOfficial}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {busy ? 'Fetching KJV Material...' : 'Auto-Pull Official KJV Material'}
            </button>
          )}

          {modeTab === 'custom' && (
            <button
              disabled={busy || !customRefs.trim()}
              onClick={handlePullCustom}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-bold text-white"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <DownloadCloud className="w-3.5 h-3.5" />}
              {busy ? 'Fetching KJV Verses...' : 'Fetch & Import KJV Verses'}
            </button>
          )}

          {modeTab === 'csv' && (
            <button
              disabled={busy || preview.length === 0}
              onClick={handleImportCsv}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white"
            >
              {busy ? 'Importing...' : `Import ${preview.length} Verses`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
