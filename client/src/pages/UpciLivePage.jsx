import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Radio,
  RefreshCw,
  Pause,
  Play,
  ArrowLeft,
  ExternalLink,
  AlertCircle,
  Clock
} from 'lucide-react';
import { apiFetch } from '../utils/api';

const DEFAULT_PAGE = 'livegames.php?expire=30';
const REFRESH_INTERVAL_SEC = 30;

export default function UpciLivePage() {
  const [currentPage, setCurrentPage] = useState(DEFAULT_PAGE);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL_SEC);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchLive = useCallback(async (pageToLoad, { manual = false } = {}) => {
    if (manual) setRefreshing(true);
    setError('');
    try {
      const qs = `page=${encodeURIComponent(pageToLoad)}${manual ? '&refresh=1' : ''}`;
      const res = await apiFetch(`/api/upci-live?${qs}`);
      if (!mountedRef.current) return;
      setData(res);
      setCountdown(REFRESH_INTERVAL_SEC);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err.message || 'Could not reach upcquiz.com right now.');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchLive(currentPage);
  }, [currentPage, fetchLive]);

  // 30-second auto-refresh countdown
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchLive(currentPage);
          return REFRESH_INTERVAL_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [autoRefresh, currentPage, fetchLive]);

  // Intercept in-iframe links to stay inside Sword Drills
  useEffect(() => {
    const onMessage = (event) => {
      if (event.data?.type === 'upci-live-nav' && typeof event.data.page === 'string') {
        const nextPage = event.data.page.trim();
        if (nextPage && !nextPage.includes('..') && !nextPage.startsWith('/')) {
          setCurrentPage(nextPage);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const isHome = currentPage === DEFAULT_PAGE;
  const hasLive = Boolean(data?.hasLiveQuizzes);
  const fetchedTimeLabel = data?.fetchedAt
    ? new Date(data.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div className="space-y-4">
      {/* Header Control Bar */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {!isHome && (
            <button
              type="button"
              onClick={() => setCurrentPage(DEFAULT_PAGE)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to All Live Quizzes
            </button>
          )}

          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${
                  hasLive
                    ? 'bg-rose-600/25 border-rose-500/50 text-rose-200'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    hasLive ? 'bg-rose-400 animate-pulse' : 'bg-emerald-400'
                  }`}
                />
                {hasLive ? 'Live Quizzes Active' : 'Standby — No Live Quizzes'}
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-white">UPCI Live Viewer</h2>
            </div>
            <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>Live feed ingested directly from upcquiz.com</span>
              {fetchedTimeLabel && (
                <span className="inline-flex items-center gap-1 text-slate-300">
                  • <Clock className="w-3 h-3 text-slate-500" /> Updated {fetchedTimeLabel}
                  {data?.cached ? ' (cached)' : ''}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              autoRefresh
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/30'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title={autoRefresh ? 'Pause automatic 30s refresh' : 'Resume automatic 30s refresh'}
          >
            {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoRefresh ? `Auto (${countdown}s)` : 'Paused'}
          </button>
          <button
            type="button"
            onClick={() => fetchLive(currentPage, { manual: true })}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-xs font-bold text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <a
            href={data?.sourceUrl || 'https://upcquiz.com/results/livenew.php'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0b0f19] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-sky-300"
            title="Open original page on upcquiz.com"
          >
            upcquiz.com <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Main Content Area */}
      {loading && !data ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-12 flex flex-col items-center justify-center gap-3 text-slate-300">
          <RefreshCw className="w-7 h-7 animate-spin text-indigo-400" />
          <p className="text-sm font-semibold">Loading live tournament feed from upcquiz.com...</p>
        </div>
      ) : error && !data ? (
        <div className="rounded-2xl bg-[#111827] border border-rose-500/40 p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
          <h3 className="text-base font-extrabold text-white">Unable to Reach UPCI Live</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={() => fetchLive(currentPage, { manual: true })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Try Again
          </button>
        </div>
      ) : data && !data.hasLiveQuizzes && isHome ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 sm:p-14 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto">
            <Radio className="w-7 h-7 text-emerald-400" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-lg font-extrabold text-white">Connected to UPCI Live — Standby</h3>
            <p className="text-sm text-slate-400">
              There are no live quizzes posted on <strong className="text-slate-200">upcquiz.com</strong> right now.
              As soon as a tournament begins, live rooms and scores will appear automatically right here every 30 seconds — no need to leave Sword Drills.
            </p>
          </div>
          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2 inline-block">
              Last refresh note: {error}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Showing last fetched view. Refresh error: {error}</span>
            </div>
          )}
          <iframe
            title="UPCI Live Quizzes"
            srcDoc={data?.html || ''}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            className="w-full min-h-[72vh] rounded-2xl border border-slate-800 bg-[#0b0f19]"
          />
        </div>
      )}
    </div>
  );
}
