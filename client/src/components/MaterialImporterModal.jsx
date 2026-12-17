import React, { useState } from 'react';
import { Upload, X, FileSpreadsheet, CheckCircle2 } from 'lucide-react';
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

  // JSON array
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

  // CSV: book,chapter,verse,text,division_tag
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

export default function MaterialImporterModal({ onClose, onImported }) {
  const { addToast } = useApp();
  const [rawText, setRawText] = useState(
    `book,chapter,verse,text,division_tag\nActs,5,29,"Then Peter and the other apostles answered and said, We ought to obey God rather than men.",All\nActs,5,42,"And daily in the temple, and in every house, they ceased not to teach and preach Jesus Christ.",Intermediate`
  );
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  let preview = [];
  try {
    preview = parseMaterialInput(rawText);
  } catch (e) {
    preview = [];
  }

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setError('');
  };

  const handleImport = async () => {
    setError('');
    try {
      const verses = parseMaterialInput(rawText);
      if (verses.length === 0) {
        setError('No valid verses detected. Use CSV (book,chapter,verse,text,division_tag) or JSON array.');
        return;
      }
      setImporting(true);
      const res = await apiFetch('/api/verses/import', {
        method: 'POST',
        body: JSON.stringify({ verses, replaceExisting })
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
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-indigo-400" />
            <h3 className="font-bold text-white">UPCI Material Importer (CSV / JSON)</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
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
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="rounded bg-slate-800 border-slate-600 text-indigo-500"
            />
            Replace all existing season verses (unchecked = merge/update by Book + Chapter + Verse)
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {error}
            </div>
          )}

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
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end gap-2 bg-[#0f172a]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
          >
            Cancel
          </button>
          <button
            disabled={importing || preview.length === 0}
            onClick={handleImport}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
          >
            {importing ? 'Importing...' : `Import ${preview.length} Verses`}
          </button>
        </div>
      </div>
    </div>
  );
}
