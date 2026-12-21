import React, { useEffect, useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Search,
  ChevronDown,
  Save,
  BookOpen,
  Scale,
  CheckCircle2,
  Upload,
  Trash2,
  ExternalLink,
  ShieldCheck,
  Plus
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth, getAuthToken } from '../utils/api';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

const DIVISION_TABS = [
  { id: 'beginner', label: 'Beginner (Junior Div.)', badge: 'Junior Division' },
  { id: 'junior', label: 'Junior (Junior Div.)', badge: 'Junior Division' },
  { id: 'intermediate', label: 'Intermediate (Senior Div.)', badge: 'Senior Division' },
  { id: 'experienced', label: 'Experienced (Senior Div.)', badge: 'Senior Division' },
  { id: 'all', label: 'All Divisions (Junior & Senior)', badge: 'Side-by-Side' }
];

function mapRawDivToManualTab(raw) {
  const s = String(raw || 'junior').trim().toLowerCase();
  if (s === 'senior') return 'experienced';
  return s;
}

export default function RuleManualPage() {
  const { currentUser, linkedQuizzers, selectedQuizzerId, addToast } = useApp();

  const initialDivision = useMemo(() => {
    if (currentUser?.role === 'coach') return 'all';
    if (currentUser?.role === 'parent') {
      const child = linkedQuizzers.find((q) => q.id === selectedQuizzerId) || linkedQuizzers[0];
      return mapRawDivToManualTab(child?.division || currentUser?.division || 'junior');
    }
    return mapRawDivToManualTab(currentUser?.division || 'junior');
  }, [currentUser?.role, currentUser?.division, linkedQuizzers, selectedQuizzerId]);

  const [division, setDivision] = useState(initialDivision);
  const [manual, setManual] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [uploadingTrack, setUploadingTrack] = useState(null); // 'junior' | 'senior' | null

  // Points of Interpretation (Experienced Division — UPCI SBQ)
  const [poiOpenMap, setPoiOpenMap] = useState({});
  const [poiSearch, setPoiSearch] = useState('');
  const [poiCategoryFilter, setPoiCategoryFilter] = useState('All');
  const [poiSeasonFilter, setPoiSeasonFilter] = useState('All');
  const [poiUploadSeason, setPoiUploadSeason] = useState('2027');
  const [poiAutoParse, setPoiAutoParse] = useState(true);
  const [uploadingPoi, setUploadingPoi] = useState(false);
  const [showAddPoi, setShowAddPoi] = useState(false);
  const [savingPoi, setSavingPoi] = useState(false);
  const [poiForm, setPoiForm] = useState({
    season: '2027',
    category: 'Pronoun Antecedent',
    reference: '',
    title: '',
    ruling: ''
  });

  const loadManual = async (divKey) => {
    setLoading(true);
    try {
      const data = await apiFetch(`/api/rule-manual?division=${encodeURIComponent(divKey)}`);
      setManual(data);
      setNotesDraft(data.coachNotes || '');
    } catch (err) {
      addToast({ type: 'error', title: 'Could not load Rule Manual', body: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadManual(division);
  }, [division]);

  const handleDownload = (format) => {
    downloadWithAuth(`/api/rule-manual/download?division=${encodeURIComponent(division)}&format=${format}`);
    addToast({
      type: 'success',
      title: `Downloading Cheat Sheet (${format.toUpperCase()})`,
      body: `${manual?.shortLabel || division} Quick-Reference Cheat Sheet`,
      duration: 3500
    });
  };

  const handleDownloadOfficial = (divKey, format, inline = false) => {
    const token = getAuthToken();
    const url = `/api/rule-manual/official/download?division=${encodeURIComponent(divKey)}&format=${format}${inline ? '&inline=1' : ''}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    if (inline) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  };

  const handleUploadOfficialFile = async (divKey, file) => {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      addToast({ type: 'error', title: 'File Too Large', body: 'Official rulebook upload limit is 12 MB.' });
      return;
    }
    setUploadingTrack(divKey);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });
      await apiFetch('/api/rule-manual/official', {
        method: 'POST',
        body: JSON.stringify({
          division_key: divKey,
          filename: file.name,
          mime_type: file.type,
          content_base64: dataUrl
        })
      });
      await loadManual(division);
      addToast({
        type: 'success',
        title: 'Official UPCI Rulebook Uploaded!',
        body: `${file.name} is now available for your entire team to download.`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Upload Failed', body: err.message });
    } finally {
      setUploadingTrack(null);
    }
  };

  const handleDeleteOfficial = async (fileObj) => {
    if (!window.confirm(`Remove uploaded official manual "${fileObj.filename}"?`)) return;
    try {
      await apiFetch(`/api/rule-manual/official/${fileObj.id}`, { method: 'DELETE' });
      await loadManual(division);
      addToast({ type: 'info', title: 'Removed Official File', body: fileObj.filename });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleDownloadPoiDoc = (docObj, inline = false) => {
    const token = getAuthToken();
    const url = `/api/poi/documents/${docObj.id}/download?${inline ? 'inline=1&' : ''}${token ? `token=${encodeURIComponent(token)}` : ''}`;
    if (inline) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  };

  const handleUploadPoiDoc = async (file) => {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      addToast({ type: 'error', title: 'File Too Large', body: 'PoI document upload limit is 12 MB.' });
      return;
    }
    setUploadingPoi(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch('/api/poi/documents', {
        method: 'POST',
        body: JSON.stringify({
          season: poiUploadSeason,
          filename: file.name,
          mime_type: file.type,
          content_base64: dataUrl,
          auto_parse: poiAutoParse
        })
      });
      await loadManual(division);
      const countMsg =
        res.importedEntriesCount > 0
          ? ` Auto-extracted ${res.importedEntriesCount} verse ruling${res.importedEntriesCount === 1 ? '' : 's'}.`
          : res.warning
          ? ` ${res.warning}`
          : '';
      addToast({
        type: 'success',
        title: 'PoI Document Uploaded!',
        body: `${file.name} saved for Experienced Division.${countMsg}`,
        duration: 5000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Upload Failed', body: err.message });
    } finally {
      setUploadingPoi(false);
    }
  };

  const handleDeletePoiDoc = async (docObj) => {
    if (!window.confirm(`Remove PoI document "${docObj.filename}"?`)) return;
    try {
      await apiFetch(`/api/poi/documents/${docObj.id}`, { method: 'DELETE' });
      await loadManual(division);
      addToast({ type: 'info', title: 'Removed PoI Document', body: docObj.filename });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleAddPoiEntry = async (e) => {
    e.preventDefault();
    if (!poiForm.title.trim() || !poiForm.ruling.trim()) {
      addToast({ type: 'error', title: 'Missing Fields', body: 'Title and ruling text are required.' });
      return;
    }
    setSavingPoi(true);
    try {
      await apiFetch('/api/poi/entries', {
        method: 'POST',
        body: JSON.stringify(poiForm)
      });
      setPoiForm({
        season: poiForm.season,
        category: poiForm.category,
        reference: '',
        title: '',
        ruling: ''
      });
      setShowAddPoi(false);
      await loadManual(division);
      addToast({
        type: 'success',
        title: 'PoI Ruling Added!',
        body: 'Visible in Rule Manual, Study Hub, and Experienced Quote & Level sessions.'
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Could Not Add Ruling', body: err.message });
    } finally {
      setSavingPoi(false);
    }
  };

  const handleDeletePoiEntry = async (entry) => {
    if (!window.confirm(`Delete PoI ruling "${entry.title}"?`)) return;
    try {
      await apiFetch(`/api/poi/entries/${entry.id}`, { method: 'DELETE' });
      await loadManual(division);
      addToast({ type: 'info', title: 'Removed PoI Ruling', body: entry.title });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleSaveNotes = async (e) => {
    e.preventDefault();
    setSavingNotes(true);
    try {
      await apiFetch('/api/rule-manual/notes', {
        method: 'PUT',
        body: JSON.stringify({ notes: notesDraft })
      });
      await loadManual(division);
      addToast({
        type: 'success',
        title: 'Coach Rule Notes Saved',
        body: 'Now visible on screen and included in downloaded PDF & Word documents.'
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingNotes(false);
    }
  };

  const filteredSections = useMemo(() => {
    if (!manual?.sections) return [];
    const q = search.trim().toLowerCase();
    if (!q) return manual.sections;
    return manual.sections.filter(
      (sec) =>
        sec.title.toLowerCase().includes(q) ||
        (sec.summary || '').toLowerCase().includes(q) ||
        sec.bullets.some((b) => b.toLowerCase().includes(q))
    );
  }, [manual, search]);

  const toggleAllSections = (open) => {
    if (!manual?.sections) return;
    const next = {};
    manual.sections.forEach((s) => {
      next[s.id] = open;
    });
    setExpanded(next);
  };

  return (
    <div className="space-y-5">
      {/* Header & Download Actions Card */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Scale className="w-5 h-5 text-indigo-400" />
              <h2 className="text-xl font-extrabold text-white tracking-tight">
                UPCI Rule Manual
              </h2>
              {manual && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-bold">
                  {manual.trackLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {manual?.subtitle || 'Official UPCI division rules synced with your team presets. Download a printable PDF or editable Word document (.docx) for parents, quizzers, and scorekeepers.'}
            </p>
            {manual?.seasonSummary && (
              <div className="text-[11px] text-emerald-300 font-semibold flex items-center gap-1.5 pt-0.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {manual.seasonSummary} • Live Coach Preset Values
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDownload('pdf')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-lg shadow-rose-500/20 transition"
            >
              <Download className="w-4 h-4" /> Cheat Sheet PDF
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDownload('docx')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-lg shadow-sky-500/20 transition"
            >
              <FileText className="w-4 h-4" /> Cheat Sheet Word (.docx)
            </button>
          </div>
        </div>

        {/* Division Selector Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Division / Sub-Division:
          </span>
          {DIVISION_TABS.map((d) => {
            const active = division === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDivision(d.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  active
                    ? 'bg-indigo-600 border-indigo-400 text-white shadow'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading && !manual ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center text-xs text-slate-400">
          Loading UPCI Rule Manual...
        </div>
      ) : (
        manual && (
          <>
            {/* Official Uploaded UPCI Rulebooks Card (Exact PDF / Word Manuals) */}
            {(() => {
              const officialFiles = manual.officialFiles || [];
              const tracksToShow = manual.isAll
                ? ['junior', 'senior']
                : manual.isSeniorTrack
                ? ['senior']
                : ['junior'];

              return (
                <div className="rounded-2xl bg-[#111827] border border-indigo-500/35 p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        Official UPCI Rulebooks (Exact Manuals)
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        UPCI&apos;s official Junior &amp; Senior Rulebooks are copyrighted by Pentecostal Publishing House (PPH) and UPCI Children&apos;s / Youth Ministries. Single-user digital PPH downloads are licensed for personal use only and should not be uploaded for redistribution — only upload church-licensed manuals or team/district addenda you are permitted to share.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <a
                        href="https://pentecostalpublishing.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-indigo-300"
                      >
                        PPH Store <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href="https://www.najbq.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300"
                      >
                        NAJBQ (Junior) <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href="https://seniorbiblequizzing.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-violet-300"
                      >
                        UPCI SBQ (Senior) <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  <div className={`grid grid-cols-1 ${tracksToShow.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}>
                    {tracksToShow.map((trackKey) => {
                      const filesForTrack = officialFiles.filter((f) => f.division_key === trackKey);
                      const isJr = trackKey === 'junior';
                      const trackTitle = isJr
                        ? 'Junior Division Official Manual (Beginner / Junior)'
                        : 'Senior Division Official Manual (Intermediate / Experienced)';

                      return (
                        <div
                          key={trackKey}
                          className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`text-xs font-extrabold ${
                                isJr ? 'text-emerald-300' : 'text-violet-300'
                              }`}
                            >
                              {trackTitle}
                            </span>

                            {currentUser?.role === 'coach' && (
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-bold text-white cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingTrack === trackKey ? 'Uploading...' : 'Upload PDF / Word'}
                                <input
                                  type="file"
                                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                  disabled={uploadingTrack === trackKey}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (f) handleUploadOfficialFile(trackKey, f);
                                  }}
                                  className="hidden"
                                />
                              </label>
                            )}
                          </div>

                          {filesForTrack.length === 0 ? (
                            <div className="rounded-lg bg-slate-900/70 border border-dashed border-slate-800 p-3 text-[11px] text-slate-400">
                              {currentUser?.role === 'coach'
                                ? 'No official UPCI rulebook uploaded yet. Click "Upload PDF / Word" above to share your official PPH/UPCI rulebook with your team.'
                                : 'Official UPCI rulebook file has not been uploaded by your Coach yet — use the Cheat Sheet buttons above or check the official UPCI links.'}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {filesForTrack.map((f) => (
                                <div
                                  key={f.id}
                                  className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">{f.filename}</div>
                                    <div className="text-[10px] text-slate-400">
                                      {f.format.toUpperCase()} • {formatBytes(f.size_bytes)} • Uploaded by {f.uploaded_by}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {f.format === 'pdf' && (
                                      <button
                                        type="button"
                                        onClick={() => handleDownloadOfficial(trackKey, f.format, true)}
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200"
                                      >
                                        View
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadOfficial(trackKey, f.format, false)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white ${
                                        f.format === 'pdf'
                                          ? 'bg-rose-600 hover:bg-rose-500'
                                          : 'bg-sky-600 hover:bg-sky-500'
                                      }`}
                                    >
                                      <Download className="w-3 h-3" /> Download
                                    </button>
                                    {currentUser?.role === 'coach' && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteOfficial(f)}
                                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                                        title="Remove file"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Quick Reference Table */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-400" />
                  Quick-Reference Rules ({manual.shortLabel})
                </h3>
                <span className="text-[11px] text-slate-400">
                  Synced automatically from Coach Dashboard → UPCI Quiz Rule Presets
                </span>
              </div>

              {manual.isAll ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0f172a] text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 px-3">Rule / Setting</th>
                        <th className="py-2.5 px-3 text-emerald-300">Junior (UPCI JBQ)</th>
                        <th className="py-2.5 px-3 text-violet-300">Senior (UPCI SBQ)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {manual.comparisonTable.map((row) => (
                        <tr key={row.metric} className="hover:bg-slate-900/60">
                          <td className="py-2.5 px-3 font-bold text-slate-200">{row.metric}</td>
                          <td className="py-2.5 px-3 text-slate-300">{row.junior}</td>
                          <td className="py-2.5 px-3 text-slate-300">{row.senior}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {manual.quickStats.map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 space-y-1"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {stat.label}
                      </div>
                      <div className="text-xs font-semibold text-slate-100 leading-snug">
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* UPCI Points of Interpretation (PoI) — Experienced Division (UPCI SBQ) */}
            {manual.poiSummary?.enabled && (() => {
              const poiEntries = manual.poiEntries || [];
              const poiDocuments = manual.poiDocuments || [];
              const poiSeasons = manual.poiSummary?.seasons || [];
              const poiGeneralRules = manual.poiSummary?.generalRules || [];
              const poiCategories = manual.poiSummary?.categories || [];
              const isPoiOpen = poiOpenMap[division] ?? (division === 'experienced');
              const pq = poiSearch.trim().toLowerCase();
              const filteredPoi = poiEntries.filter((entry) => {
                if (poiSeasonFilter !== 'All' && String(entry.season) !== poiSeasonFilter) return false;
                if (poiCategoryFilter !== 'All' && entry.category !== poiCategoryFilter) return false;
                if (!pq) return true;
                return (
                  (entry.reference || '').toLowerCase().includes(pq) ||
                  (entry.title || '').toLowerCase().includes(pq) ||
                  (entry.ruling || '').toLowerCase().includes(pq) ||
                  (entry.category || '').toLowerCase().includes(pq)
                );
              });

              return (
                <div className="rounded-2xl bg-[#111827] border border-amber-500/35 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setPoiOpenMap((prev) => ({ ...prev, [division]: !isPoiOpen }))
                    }
                    className="w-full px-5 py-4 bg-gradient-to-r from-amber-950/35 to-[#0f172a] hover:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3 text-left transition"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Scale className="w-4 h-4 text-amber-400" />
                        <span className="text-sm font-extrabold text-white">
                          UPCI Points of Interpretation (PoI)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                          Experienced Division • UPCI SBQ
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold">
                          {poiEntries.length} rulings • {poiDocuments.length} docs
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Official UPCI Youth Ministries clarification documents establishing standardized wording, pronoun antecedents, grammar, and question/answer scopes.
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-amber-300 shrink-0 transition-transform ${
                        isPoiOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isPoiOpen && (
                    <div className="p-5 space-y-5 border-t border-slate-800/80">
                      {/* Current & Upcoming Seasons */}
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                          Current &amp; Upcoming Seasons
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {poiSeasons.map((s) => (
                            <div
                              key={s.season}
                              className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-extrabold text-white">
                                  {s.season} Season (&ldquo;{s.theme}&rdquo;)
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-bold">
                                  {s.status}
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">{s.summary}</p>
                              <div className="flex flex-wrap gap-2 pt-1">
                                {(s.links || []).map((lnk) => (
                                  <a
                                    key={lnk.url}
                                    href={lnk.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-indigo-300"
                                  >
                                    {lnk.label} <ExternalLink className="w-3 h-3" />
                                  </a>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Key General Rules in the PoI */}
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                          Key General Rules in the PoI
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {poiGeneralRules.map((rule) => (
                            <div
                              key={rule.title}
                              className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-white">{rule.title}</span>
                                <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200 text-[10px] font-bold shrink-0">
                                  {rule.category}
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">{rule.ruling}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Official PoI Documents (PDF / Word / RTF) */}
                      <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                              Official PoI Documents (PDF / Word / RTF)
                            </h4>
                            <p className="text-[11px] text-slate-400">
                              Upload the 2026 or 2027 Points of Interpretation file to share with your Experienced team and optionally auto-extract verse rulings.
                            </p>
                          </div>

                          {currentUser?.role === 'coach' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={poiUploadSeason}
                                onChange={(e) => setPoiUploadSeason(e.target.value)}
                                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
                              >
                                <option value="2027">2027 Season</option>
                                <option value="2026">2026 Season</option>
                              </select>
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 font-semibold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={poiAutoParse}
                                  onChange={(e) => setPoiAutoParse(e.target.checked)}
                                  className="accent-amber-400"
                                />
                                Auto-extract rulings
                              </label>
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[11px] font-extrabold text-slate-950 cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingPoi ? 'Uploading...' : 'Upload PoI File'}
                                <input
                                  type="file"
                                  accept=".pdf,.doc,.docx,.rtf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf"
                                  disabled={uploadingPoi}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (f) handleUploadPoiDoc(f);
                                  }}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          )}
                        </div>

                        {poiDocuments.length === 0 ? (
                          <div className="rounded-lg bg-slate-900/60 border border-dashed border-slate-800 p-3 text-[11px] text-slate-400">
                            No PoI documents uploaded yet. Upload the 2026 &ldquo;Ready. Always.&rdquo; or late-2026/2027 &ldquo;Lift Up&rdquo; PDF/Word/RTF file above when released.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {poiDocuments.map((docObj) => (
                              <div
                                key={docObj.id}
                                className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-white truncate">{docObj.title || docObj.filename}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-bold">
                                      {docObj.season}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {docObj.filename} • {docObj.format.toUpperCase()} • {formatBytes(docObj.size_bytes)} • Uploaded by {docObj.uploaded_by}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {docObj.format === 'pdf' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadPoiDoc(docObj, true)}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200"
                                    >
                                      View
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadPoiDoc(docObj, false)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-[11px] font-bold text-white"
                                  >
                                    <Download className="w-3 h-3" /> Download
                                  </button>
                                  {currentUser?.role === 'coach' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePoiDoc(docObj)}
                                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                                      title="Delete PoI document"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Verse-by-Verse & General PoI Rulings */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                            Verse-by-Verse &amp; General Rulings ({filteredPoi.length})
                          </h4>
                          {currentUser?.role === 'coach' && (
                            <button
                              type="button"
                              onClick={() => setShowAddPoi((v) => !v)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-bold text-white"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              {showAddPoi ? 'Cancel' : 'Add PoI Ruling'}
                            </button>
                          )}
                        </div>

                        {currentUser?.role === 'coach' && showAddPoi && (
                          <form
                            onSubmit={handleAddPoiEntry}
                            className="rounded-xl bg-[#0b0f19] border border-indigo-500/40 p-4 space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <input
                                type="text"
                                value={poiForm.reference}
                                onChange={(e) => setPoiForm((p) => ({ ...p, reference: e.target.value }))}
                                placeholder="Reference (e.g. Psalms 18:10, optional)"
                                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                              <select
                                value={poiForm.category}
                                onChange={(e) => setPoiForm((p) => ({ ...p, category: e.target.value }))}
                                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                              >
                                {poiCategories.map((c) => (
                                  <option key={c} value={c}>{c}</option>
                                ))}
                              </select>
                              <select
                                value={poiForm.season}
                                onChange={(e) => setPoiForm((p) => ({ ...p, season: e.target.value }))}
                                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                              >
                                <option value="2027">2027 Season</option>
                                <option value="2026">2026 Season</option>
                              </select>
                            </div>
                            <input
                              type="text"
                              required
                              value={poiForm.title}
                              onChange={(e) => setPoiForm((p) => ({ ...p, title: e.target.value }))}
                              placeholder="Short title (e.g., Pronoun 'they' referent or 'wings' ruling)"
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                            <textarea
                              rows={2}
                              required
                              value={poiForm.ruling}
                              onChange={(e) => setPoiForm((p) => ({ ...p, ruling: e.target.value }))}
                              placeholder="Enter the official clarification or ruling..."
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="submit"
                              disabled={savingPoi}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-extrabold text-slate-950"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingPoi ? 'Saving...' : 'Save Ruling'}
                            </button>
                          </form>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative flex-1 min-w-[200px]">
                            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                            <input
                              type="text"
                              value={poiSearch}
                              onChange={(e) => setPoiSearch(e.target.value)}
                              placeholder="Search PoI rulings (e.g. phrase, pronoun, Psalms 18:10)..."
                              className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <select
                            value={poiSeasonFilter}
                            onChange={(e) => setPoiSeasonFilter(e.target.value)}
                            className="bg-[#0b0f19] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            <option value="All">All Seasons</option>
                            <option value="2027">2027</option>
                            <option value="2026">2026</option>
                          </select>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {['All', ...poiCategories].map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setPoiCategoryFilter(cat)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                poiCategoryFilter === cat
                                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                                  : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>

                        <div className="space-y-2">
                          {filteredPoi.length === 0 ? (
                            <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 text-center text-xs text-slate-500">
                              No Points of Interpretation matched your filter.
                            </div>
                          ) : (
                            filteredPoi.map((entry) => (
                              <div
                                key={entry.id}
                                className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 flex items-start justify-between gap-3"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {entry.reference && (
                                      <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-[10px] font-extrabold">
                                        {entry.reference}
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-bold">
                                      {entry.category}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-semibold">
                                      {entry.season}
                                    </span>
                                  </div>
                                  <div className="text-xs font-extrabold text-white">{entry.title}</div>
                                  <p className="text-xs text-slate-300 leading-relaxed">{entry.ruling}</p>
                                </div>
                                {currentUser?.role === 'coach' && !entry.is_default && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePoiEntry(entry)}
                                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 text-slate-400 hover:text-rose-400 shrink-0"
                                    title="Delete ruling"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Search & Expand Controls */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search rules (e.g., foul, quiz-out, timeout, interruption)..."
                  className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAllSections(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => toggleAllSections(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  Collapse All
                </button>
              </div>
            </div>

            {/* Rule Sections */}
            <div className="space-y-3">
              {filteredSections.map((sec) => {
                const isOpen = expanded[sec.id] ?? true;
                return (
                  <div
                    key={sec.id}
                    className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [sec.id]: !isOpen }))}
                      className="w-full px-5 py-3.5 bg-[#0f172a] hover:bg-slate-800/70 flex items-center justify-between gap-3 text-left transition"
                    >
                      <div>
                        <div className="text-sm font-extrabold text-white">{sec.title}</div>
                        {sec.summary && (
                          <div className="text-[11px] font-semibold text-indigo-300 mt-0.5">
                            {sec.summary}
                          </div>
                        )}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <ul className="p-5 space-y-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {sec.bullets.map((b, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-2 shrink-0" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {filteredSections.length === 0 && (
                <div className="rounded-2xl bg-[#111827] border border-slate-800 p-6 text-center text-xs text-slate-500">
                  No rule sections matched "{search}".
                </div>
              )}
            </div>

            {/* Coach Custom District / Team Rule Notes */}
            {currentUser?.role === 'coach' && (
              <form
                onSubmit={handleSaveNotes}
                className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white">
                      Team / District Rule Addenda (Coach Only)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Add local tournament notes, dress code, or district-specific clarifications (each line becomes a bullet in downloaded PDFs & Word docs).
                    </p>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Example: District tournaments enforce a 5-minute check-in grace period..."
                  className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={savingNotes}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingNotes ? 'Saving...' : 'Save Notes to Manual'}
                </button>
              </form>
            )}
          </>
        )
      )}
    </div>
  );
}
