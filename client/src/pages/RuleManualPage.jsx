import React, { useEffect, useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Search,
  ChevronDown,
  Save,
  BookOpen,
  Scale,
  CheckCircle2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadWithAuth } from '../utils/api';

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
      title: `Downloading ${format.toUpperCase()} Rule Manual`,
      body: `${manual?.shortLabel || division} UPCI Rule Manual (${format.toUpperCase()})`,
      duration: 3500
    });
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
              <Download className="w-4 h-4" /> Download PDF
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDownload('docx')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-lg shadow-sky-500/20 transition"
            >
              <FileText className="w-4 h-4" /> Download Word (.docx)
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
