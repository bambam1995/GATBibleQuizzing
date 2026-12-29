import React, { useMemo, useState } from 'react';
import { X, Trophy, Trash2, FolderOpen, History } from 'lucide-react';
import { computeTournamentLeaderboard } from '../../utils/matchCalculations';

export default function MatchHistoryPanel({
  open,
  onClose,
  matches = [],
  activeMatchId,
  onOpenMatch,
  onDeleteMatch
}) {
  const [tab, setTab] = useState('matches'); // 'matches' | 'mvp'
  const { rankedPlayers, rankedTeams } = useMemo(
    () => computeTournamentLeaderboard(matches),
    [matches]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-black text-white">Saved Matches &amp; Tournament MVP</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pt-3 flex gap-2 border-b border-slate-800">
          <button
            type="button"
            onClick={() => setTab('matches')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition inline-flex items-center gap-1.5 ${
              tab === 'matches'
                ? 'border-indigo-400 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" /> Saved Matches ({matches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('mvp')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition inline-flex items-center gap-1.5 ${
              tab === 'mvp'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" /> High-Scorers &amp; Standings
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'matches' ? (
            matches.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No saved matches yet. Start a match to begin tracking tournament scores!
              </div>
            ) : (
              matches.map((m) => {
                const isActive = m.id === activeMatchId;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      isActive
                        ? 'bg-indigo-500/10 border-indigo-500/40'
                        : 'bg-[#0b0f19] border-slate-800'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-white">
                          {m.red_team_name} ({m.red_score}) vs {m.blue_team_name} ({m.blue_score})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            m.status === 'completed'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                          }`}
                        >
                          {m.status === 'completed' ? 'Completed' : `Live • Q${m.current_question}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {m.division} • {String(m.created_at || '').slice(0, 10)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenMatch(m.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                      >
                        <FolderOpen className="w-3.5 h-3.5" /> Open
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete match "${m.red_team_name} vs ${m.blue_team_name}"?`)) {
                            onDeleteMatch(m.id);
                          }
                        }}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300"
                        title="Delete match"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            <div className="space-y-5">
              {/* Individual High-Scorers */}
              <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Top Individual Scorers ({rankedPlayers.length})
                </h4>
                {rankedPlayers.length === 0 ? (
                  <p className="text-xs text-slate-500">Record answers in a match to populate the leaderboard.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-xs">
                      <thead className="bg-[#0b0f19] text-slate-400">
                        <tr>
                          <th className="px-3 py-2 text-left">#</th>
                          <th className="px-3 py-2 text-left">Quizzer</th>
                          <th className="px-3 py-2 text-center">M</th>
                          <th className="px-3 py-2 text-center">✓ / ✗</th>
                          <th className="px-3 py-2 text-center">QO</th>
                          <th className="px-3 py-2 text-right">Pts</th>
                          <th className="px-3 py-2 text-right">Avg</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {rankedPlayers.map((p, idx) => (
                          <tr key={p.key} className="hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-black text-amber-300">{idx + 1}</td>
                            <td className="px-3 py-2 font-bold text-white">
                              {p.name}
                              <span className="block text-[10px] font-normal text-slate-400">{p.teamName}</span>
                            </td>
                            <td className="px-3 py-2 text-center text-slate-300">{p.matches}</td>
                            <td className="px-3 py-2 text-center">
                              <span className="text-emerald-300 font-bold">{p.correct}</span> /{' '}
                              <span className="text-rose-300 font-bold">{p.errors}</span>
                            </td>
                            <td className="px-3 py-2 text-center text-amber-300 font-bold">{p.quizOuts}</td>
                            <td className="px-3 py-2 text-right font-black text-white tabular-nums">{p.totalPoints}</td>
                            <td className="px-3 py-2 text-right text-slate-400 tabular-nums">{p.avgPoints}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Team Standings */}
              {rankedTeams.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-sky-300">Team Record</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {rankedTeams.map((t) => (
                      <div key={t.name} className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-white">{t.name}</div>
                          <div className="text-[11px] text-slate-400">{t.matches} matches • {t.pointsFor} total pts</div>
                        </div>
                        <div className="font-black text-emerald-300">
                          {t.wins}W–{t.losses}L{t.ties ? `–${t.ties}T` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
