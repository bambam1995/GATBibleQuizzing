import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ChevronLeft,
  Volume2,
  VolumeX,
  Trophy,
  Star,
  CheckCircle2,
  Gamepad2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import VerseRushGame from '../components/games/VerseRushGame';
import VerseClimbGame from '../components/games/VerseClimbGame';
import BeatTheClockGame from '../components/games/BeatTheClockGame';
import VerseSnakeGame from '../components/games/VerseSnakeGame';

const GAME_CARDS = [
  {
    id: 'rush',
    emoji: '🌧️',
    title: 'Verse Rush',
    desc: 'Words fall. Tap the next word of the verse before it lands. Decoys fall too.',
    accent: 'from-sky-500/20 to-indigo-500/10 border-sky-500/40 hover:border-sky-400'
  },
  {
    id: 'climb',
    emoji: '⛰️',
    title: 'Verse Climb',
    desc: 'Climb your verses one stop at a time. Earn up to 3 stars each, beat a boss every 5–10 stops.',
    accent: 'from-amber-500/20 to-orange-500/10 border-amber-500/40 hover:border-amber-400'
  },
  {
    id: 'clock',
    emoji: '⏱️',
    title: 'Beat the Clock',
    desc: '60 seconds of rapid questions. Right answers add +3s, wrong ones take 5s away.',
    accent: 'from-rose-500/20 to-amber-500/10 border-rose-500/40 hover:border-rose-400'
  },
  {
    id: 'snake',
    emoji: '🐍',
    title: 'Verse Snake',
    desc: 'Steer the snake to eat the words in order. Wrong word costs a life.',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/40 hover:border-emerald-400'
  }
];

export default function GamesPage() {
  const { defaultQuizzerId, versesVersion, addToast } = useApp();

  const [activeGame, setActiveGame] = useState(null); // null | 'rush' | 'climb' | 'clock' | 'snake'
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scope, setScope] = useState('all'); // 'all' | 'reached' | chapter number
  const [verses, setVerses] = useState([]);
  const [progressRows, setProgressRows] = useState([]);
  const [summary, setSummary] = useState({
    bestByGame: {},
    recentScores: [],
    climbStops: [],
    totalClimbStars: 0,
    reviewedToday: 0,
    reachedVersesCount: 0
  });

  const loadAll = useCallback(async () => {
    try {
      const [vList, sum] = await Promise.all([
        apiFetch('/api/verses'),
        apiFetch(`/api/games/summary${defaultQuizzerId ? `?quizzerId=${defaultQuizzerId}` : ''}`)
      ]);
      setVerses(vList);
      setSummary(sum);
      if (defaultQuizzerId) {
        const prog = await apiFetch(`/api/progress/${defaultQuizzerId}`);
        setProgressRows(prog);
      }
    } catch {}
  }, [defaultQuizzerId]);

  useEffect(() => {
    loadAll();
  }, [loadAll, versesVersion]);

  const chapters = useMemo(
    () => [...new Set(verses.map((v) => v.chapter))].sort((a, b) => a - b),
    [verses]
  );

  const scopedVerses = useMemo(() => {
    if (scope === 'all') return verses;
    if (scope === 'reached') {
      const reachedIds = new Set(progressRows.filter((p) => p.mastery_level >= 2).map((p) => p.verse_id));
      const subset = verses.filter((v) => reachedIds.has(v.id));
      return subset.length >= 4 ? subset : verses;
    }
    const ch = Number(scope);
    const subset = verses.filter((v) => v.chapter === ch);
    return subset.length >= 1 ? subset : verses;
  }, [verses, progressRows, scope]);

  const handleFinishGame = async (payload) => {
    try {
      await apiFetch('/api/games/score', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadAll();
      if (payload.reviewed_verse_ids?.length > 0) {
        addToast({
          type: 'success',
          title: 'Game Score & Review Saved!',
          body: `Credited ${payload.reviewed_verse_ids.length} reviewed verse(s) toward today's goal.`,
          duration: 3500
        });
      }
    } catch {}
  };

  const handleSaveClimbStop = async (payload) => {
    try {
      await apiFetch('/api/games/climb/stop', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadAll();
    } catch {}
  };

  // Shared In-Game Top Bar (`‹ Games` + `🔊` sound toggle)
  if (activeGame) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <button
            onClick={() => {
              setActiveGame(null);
              loadAll();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
          >
            <ChevronLeft className="w-4 h-4" /> Games
          </button>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
            title={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            {soundEnabled ? 'Sound On' : 'Muted'}
          </button>
        </div>

        {activeGame === 'rush' && (
          <VerseRushGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
        {activeGame === 'climb' && (
          <VerseClimbGame
            verses={scopedVerses}
            climbStops={summary.climbStops}
            soundEnabled={soundEnabled}
            onSaveStop={handleSaveClimbStop}
          />
        )}
        {activeGame === 'clock' && (
          <BeatTheClockGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
        {activeGame === 'snake' && (
          <VerseSnakeGame verses={scopedVerses} soundEnabled={soundEnabled} onFinishGame={handleFinishGame} />
        )}
      </div>
    );
  }

  // Games Hub Screen
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Gamepad2 className="w-6 h-6 text-indigo-400" /> Review Games
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Every verse you finish in a game counts as reviewing it today ({scopedVerses.length} verses in active pool).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
          >
            <option value="all">All Material ({verses.length} verses)</option>
            <option value="reached">Reached Verses L2+ ({summary.reachedVersesCount})</option>
            {chapters.map((c) => (
              <option key={c} value={c}>Acts Chapter {c}</option>
            ))}
          </select>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-white"
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
        </div>
      </div>

      {/* Review & Achievement Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Reviewed Today
          </div>
          <div className="text-2xl font-black text-white mt-1">{summary.reviewedToday} verses</div>
        </div>
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
            <Star className="w-4 h-4 fill-amber-400" /> Verse Climb Stars
          </div>
          <div className="text-2xl font-black text-white mt-1">{summary.totalClimbStars} ★</div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#111827] border border-slate-800 p-4">
          <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
            <Trophy className="w-4 h-4" /> High Score (All Games)
          </div>
          <div className="text-2xl font-black text-white mt-1">
            {Math.max(0, ...Object.values(summary.bestByGame || {}).map((x) => x.best_score || 0))} pts
          </div>
        </div>
      </div>

      {/* 4 QuizOut-Style Game Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GAME_CARDS.map((g) => {
          const best = summary.bestByGame?.[g.id];
          return (
            <button
              key={g.id}
              onClick={() => setActiveGame(g.id)}
              className={`rounded-2xl bg-gradient-to-br ${g.accent} border bg-[#111827] p-6 text-left transition group flex flex-col justify-between gap-4 shadow-xl`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-3xl">{g.emoji}</span>
                  {best && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-xs font-bold text-amber-300">
                      Best: {best.best_score} pts
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-black text-white group-hover:translate-x-0.5 transition">
                  {g.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{g.desc}</p>
              </div>
              <div className="text-xs font-extrabold text-white/90 group-hover:text-white flex items-center justify-between pt-2 border-t border-white/10">
                <span>▶ Play Now</span>
                <span className="text-[11px] text-slate-400">{best ? `${best.plays} plays` : 'New'}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
