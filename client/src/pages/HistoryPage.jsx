import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  History,
  Gamepad2,
  Mic,
  BookOpen,
  TrendingUp,
  CheckSquare,
  RefreshCw,
  Search,
  Clock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime, MASTERY_META, formatVerseRef } from '../utils/api';

const RANGE_OPTIONS = [
  { id: '1', label: 'Today' },
  { id: '7', label: '7 Days' },
  { id: '30', label: '30 Days' },
  { id: 'all', label: 'All Time' }
];

const CATEGORY_OPTIONS = [
  { id: 'all', label: 'All Activity' },
  { id: 'game', label: 'Games' },
  { id: 'quoting', label: 'Quoting' },
  { id: 'study', label: 'Study' },
  { id: 'level', label: 'Levels' },
  { id: 'assignment', label: 'Daily Plan' }
];

const CATEGORY_META = {
  game: { icon: Gamepad2, cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40', label: 'Game' },
  quoting: { icon: Mic, cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40', label: 'Quoting' },
  study: { icon: BookOpen, cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40', label: 'Study' },
  level: { icon: TrendingUp, cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', label: 'Level' },
  assignment: { icon: CheckSquare, cls: 'bg-violet-500/20 text-violet-300 border-violet-500/40', label: 'Daily Plan' }
};

function parseUtcDate(isoString) {
  if (!isoString) return null;
  const raw = String(isoString).trim();
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getDayGroupLabel(isoString) {
  const d = parseUtcDate(isoString);
  if (!d) return 'Earlier';
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yest = new Date(now.getTime() - 86400000);
  const yestKey = `${yest.getFullYear()}-${yest.getMonth()}-${yest.getDate()}`;
  const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatClockTime(isoString) {
  const d = parseUtcDate(isoString);
  if (!d) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function HistoryPage() {
  const { currentUser, activeDivisions, progressVersion } = useApp();

  const [days, setDays] = useState('30');
  const [selectedQuizzer, setSelectedQuizzer] = useState('all');
  const [selectedDivision, setSelectedDivision] = useState('All');
  const [category, setCategory] = useState('all');
  const [viewMode, setViewMode] = useState('timeline'); // 'timeline' | 'verses'
  const [verseSearch, setVerseSearch] = useState('');
  const [chapterFilter, setChapterFilter] = useState('all');

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    quizzers: [],
    summary: {
      versesReviewedCount: 0,
      reviewedTodayCount: 0,
      gamesPlayedCount: 0,
      climbStopsCount: 0,
      quotingSessionsCount: 0,
      assignmentsCompletedCount: 0
    },
    timeline: [],
    reviewedVerses: []
  });

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('days', days);
      params.set('category', category);
      if (selectedQuizzer !== 'all') params.set('quizzerId', selectedQuizzer);
      if (currentUser?.role === 'coach' && selectedDivision !== 'All' && selectedQuizzer === 'all') {
        params.set('division', selectedDivision);
      }
      const res = await apiFetch(`/api/history?${params.toString()}`);
      setData(res);
    } catch {
      // Keep prior view on transient network hiccup
    } finally {
      setLoading(false);
    }
  }, [days, category, selectedQuizzer, selectedDivision, currentUser?.role]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, progressVersion]);

  const groupedTimeline = useMemo(() => {
    const groups = [];
    const byLabel = new Map();
    for (const item of data.timeline || []) {
      const label = getDayGroupLabel(item.created_at);
      if (!byLabel.has(label)) {
        const group = { label, items: [] };
        byLabel.set(label, group);
        groups.push(group);
      }
      byLabel.get(label).items.push(item);
    }
    return groups;
  }, [data.timeline]);

  const reviewedChapters = useMemo(() => {
    const set = new Set((data.reviewedVerses || []).map((v) => v.chapter));
    return [...set].sort((a, b) => a - b);
  }, [data.reviewedVerses]);

  const filteredReviewedVerses = useMemo(() => {
    const q = verseSearch.trim().toLowerCase();
    return (data.reviewedVerses || []).filter((v) => {
      if (chapterFilter !== 'all' && v.chapter !== Number(chapterFilter)) return false;
      if (q) {
        return (
          formatVerseRef(v).toLowerCase().includes(q) ||
          String(v.text || '').toLowerCase().includes(q) ||
          String(v.quizzer_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.reviewedVerses, verseSearch, chapterFilter]);

  if (!['parent', 'coach'].includes(currentUser?.role)) {
    return (
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center text-sm text-slate-400">
        Activity history is available for Parents and Coaches.
      </div>
    );
  }

  const showQuizzerBadge = selectedQuizzer === 'all' && (data.quizzers || []).length > 1;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Top Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <History className="w-6 h-6 text-indigo-400" />
            Activity &amp; Review History
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track everything {selectedQuizzer === 'all' ? (currentUser.role === 'coach' ? 'your team' : 'your linked children') : 'this quizzer'} reviewed, played, quoted, and completed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedQuizzer}
            onChange={(e) => setSelectedQuizzer(e.target.value)}
            className="flex-1 sm:flex-none min-w-[140px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
          >
            <option value="all">
              {currentUser.role === 'coach' ? `All Quizzers (${data.quizzers.length})` : `All Linked Kids (${data.quizzers.length})`}
            </option>
            {(data.quizzers || []).map((q) => (
              <option key={q.id} value={String(q.id)}>
                {q.name} ({q.division})
              </option>
            ))}
          </select>

          {currentUser.role === 'coach' && selectedQuizzer === 'all' && (
            <select
              value={selectedDivision}
              onChange={(e) => setSelectedDivision(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
            >
              <option value="All">All Divisions</option>
              {(activeDivisions || ['Beginner', 'Junior', 'Intermediate', 'Experienced']).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={loadHistory}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Date Range Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {RANGE_OPTIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setDays(r.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
              days === r.id
                ? 'bg-indigo-600 border-indigo-400 text-white'
                : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" /> Verses Reviewed
          </div>
          <div className="text-2xl font-black text-white mt-1">{data.summary.versesReviewedCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {data.summary.reviewedTodayCount} today
          </div>
        </div>
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-[11px] font-bold text-amber-400 flex items-center gap-1.5">
            <Gamepad2 className="w-3.5 h-3.5" /> Games Played
          </div>
          <div className="text-2xl font-black text-white mt-1">{data.summary.gamesPlayedCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {data.summary.climbStopsCount} Climb stop{data.summary.climbStopsCount === 1 ? '' : 's'}
          </div>
        </div>
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-[11px] font-bold text-indigo-400 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" /> Quoting Sessions
          </div>
          <div className="text-2xl font-black text-white mt-1">{data.summary.quotingSessionsCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">In selected range</div>
        </div>
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-[11px] font-bold text-violet-400 flex items-center gap-1.5">
            <CheckSquare className="w-3.5 h-3.5" /> Plan Completed
          </div>
          <div className="text-2xl font-black text-white mt-1">{data.summary.assignmentsCompletedCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Verses, chapters &amp; games</div>
        </div>
      </div>

      {/* View Mode Toggle: Timeline vs Reviewed Verses */}
      <div className="grid grid-cols-2 sm:inline-flex bg-[#111827] border border-slate-800 rounded-xl p-1 gap-1 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setViewMode('timeline')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
            viewMode === 'timeline' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          Activity Timeline ({data.timeline.length})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('verses')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
            viewMode === 'verses' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          Reviewed Verses ({data.reviewedVerses.length})
        </button>
      </div>

      {viewMode === 'timeline' ? (
        <div className="space-y-4">
          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
            {CATEGORY_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition shrink-0 ${
                  category === c.id
                    ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-200'
                    : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {loading && data.timeline.length === 0 ? (
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center text-xs text-slate-400">
              Loading activity history...
            </div>
          ) : groupedTimeline.length === 0 ? (
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-1.5">
              <div className="text-sm font-bold text-white">No activity found in this range</div>
              <p className="text-xs text-slate-400">
                Try switching the date range to <strong>All Time</strong> or changing the category filter.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedTimeline.map((group) => (
                <div key={group.label} className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
                    {group.label}
                  </div>
                  <div className="space-y-2">
                    {group.items.map((item) => {
                      const meta = CATEGORY_META[item.category] || CATEGORY_META.study;
                      const Icon = meta.icon;
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#111827] border border-slate-800 p-3.5 flex items-start gap-3"
                        >
                          <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.cls}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-extrabold text-white">
                                  {item.title}
                                </span>
                                {showQuizzerBadge && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200">
                                    {item.quizzer_name}
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-500 inline-flex items-center gap-1 shrink-0">
                                <Clock className="w-3 h-3" />
                                {formatRelativeTime(item.created_at)}
                                {formatClockTime(item.created_at) ? ` • ${formatClockTime(item.created_at)}` : ''}
                              </span>
                            </div>
                            {item.details && (
                              <div className="text-xs text-slate-300 mt-1">{item.details}</div>
                            )}
                            {item.actor_name && (
                              <div className="text-[11px] text-slate-500 mt-1">
                                By {item.actor_name}{item.actor_role ? ` (${item.actor_role})` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Reviewed Verses Filter Row */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={verseSearch}
                onChange={(e) => setVerseSearch(e.target.value)}
                placeholder="Search reference, verse text, or quizzer..."
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <select
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
            >
              <option value="all">All Chapters</option>
              {reviewedChapters.map((c) => (
                <option key={c} value={String(c)}>Chapter {c}</option>
              ))}
            </select>
          </div>

          {filteredReviewedVerses.length === 0 ? (
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center text-xs text-slate-400">
              No reviewed verses match your current filters.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredReviewedVerses.map((v) => {
                const lvlMeta = MASTERY_META[v.mastery_level] || MASTERY_META[1];
                return (
                  <div
                    key={`${v.quizzer_id}-${v.verse_id}`}
                    className="rounded-xl bg-[#111827] border border-slate-800 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-white">{formatVerseRef(v)}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${lvlMeta.bg} ${lvlMeta.border} ${lvlMeta.color}`}>
                          {lvlMeta.short}
                        </span>
                        {showQuizzerBadge && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200">
                            {v.quizzer_name}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(v.last_quizzed_at)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">{v.text}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span className="text-emerald-400 font-semibold">{v.total_correct || 0} correct</span>
                      <span className="text-rose-400 font-semibold">{v.total_errors || 0} missed</span>
                      <span>Streak: {v.correct_streak || 0}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
