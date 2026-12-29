import React, { useMemo } from 'react';
import { Printer } from 'lucide-react';
import { buildScoresheetMatrix } from '../../utils/matchCalculations';

export default function ScoresheetGrid({ match, onPrint }) {
  const { columns, cellsByCol, runningScores, colNotes } = useMemo(
    () => buildScoresheetMatrix(match),
    [match]
  );

  if (!match) return null;

  const renderTeamBlock = (side, teamName, accentHdr, accentRow) => {
    const slots = (match.roster?.[side] || []).filter((s) => {
      if (s.seat <= 3) return true;
      const hasActivity = s.correct > 0 || s.errors > 0 || s.fouls > 0;
      const isNamed = !/^(Red|Blue) Sub \d+$/i.test(String(s.name || ''));
      return hasActivity || isNamed || Boolean(s.quizzer_id);
    });

    const meta = match.meta || {};
    const denied = side === 'red' ? meta.red_denied_contests || 0 : meta.blue_denied_contests || 0;
    const withdrawn = side === 'red' ? meta.red_withdrawn_contests || 0 : meta.blue_withdrawn_contests || 0;

    return (
      <>
        <tr className={`${accentHdr} print:bg-slate-200`}>
          <td
            colSpan={columns.length + 5}
            className="px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-white print:text-black border-t border-slate-700 print:border-slate-400"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{teamName}</span>
              <span className="font-semibold text-[10px] opacity-90 normal-case">
                On-Time: {meta[`${side}_on_time`] ? '+10 ✓' : '—'} • Contests: D {denied}/2, W {withdrawn}/4 • TOs left:{' '}
                {side === 'red' ? match.red_timeouts_left : match.blue_timeouts_left} • Sub TO:{' '}
                {meta[`${side}_sub_to_left`] ?? 1}
              </span>
            </div>
          </td>
        </tr>
        {slots.map((s) => {
          const playerKey = `${side}:${s.quizzer_id ? `id-${s.quizzer_id}` : s.name}`;
          return (
            <tr
              key={`${side}-${s.seat}`}
              className="border-t border-slate-800/80 print:border-slate-300 text-[11px] hover:bg-slate-800/30"
            >
              <td className="sticky left-0 z-10 bg-[#111827] print:bg-white px-2.5 py-1.5 font-bold text-slate-100 print:text-black whitespace-nowrap border-r border-slate-800 print:border-slate-300 min-w-[140px]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-400 print:text-slate-600">
                    {s.seat <= 3 ? `#${s.seat}` : 'B'}
                  </span>
                  <span className="truncate max-w-[92px]">{s.name}</span>
                  {s.is_captain && (
                    <span className="px-1 rounded bg-amber-500/25 text-amber-300 print:text-black text-[9px] font-black border border-amber-500/40 print:border-slate-400">
                      C
                    </span>
                  )}
                  {s.quizzed_out && (
                    <span className="px-1 rounded bg-emerald-500/25 text-emerald-300 print:text-black text-[9px] font-black">
                      QO
                    </span>
                  )}
                  {s.errored_out && (
                    <span className="px-1 rounded bg-rose-500/25 text-rose-300 print:text-black text-[9px] font-black">
                      EO
                    </span>
                  )}
                  {s.fouled_out && (
                    <span className="px-1 rounded bg-amber-500/25 text-amber-300 print:text-black text-[9px] font-black">
                      FO
                    </span>
                  )}
                </div>
              </td>
              {columns.map((col) => {
                const marks = cellsByCol[col.q]?.[playerKey] || [];
                const isCurrent = Number(match.current_question) === col.q && match.status !== 'completed';
                return (
                  <td
                    key={col.q}
                    className={`px-1 py-1 text-center font-mono text-[10px] border-r border-slate-800/60 print:border-slate-300 min-w-[34px] ${
                      isCurrent ? 'bg-indigo-500/15 print:bg-slate-100' : ''
                    }`}
                  >
                    {marks.map((mk, idx) => (
                      <div
                        key={idx}
                        className={`font-bold leading-tight ${
                          mk.includes('+')
                            ? 'text-emerald-300 print:text-black'
                            : mk.startsWith('E')
                            ? 'text-rose-300 print:text-black'
                            : 'text-amber-300 print:text-black'
                        }`}
                      >
                        {mk}
                      </div>
                    ))}
                  </td>
                );
              })}
              <td className="px-2 py-1 text-center font-bold text-emerald-300 print:text-black border-r border-slate-800/60 print:border-slate-300">
                {s.correct}
              </td>
              <td className="px-2 py-1 text-center font-bold text-rose-300 print:text-black border-r border-slate-800/60 print:border-slate-300">
                {s.errors}
              </td>
              <td className="px-2 py-1 text-center font-bold text-amber-300 print:text-black border-r border-slate-800/60 print:border-slate-300">
                {s.fouls}
              </td>
              <td className="px-2.5 py-1 text-right font-black text-white print:text-black tabular-nums">
                {s.points}
              </td>
            </tr>
          );
        })}
        {/* Running Score Row */}
        <tr className={`${accentRow} print:bg-slate-100 border-t border-slate-700 print:border-slate-400 text-[10px] font-black`}>
          <td className="sticky left-0 z-10 bg-[#0f172a] print:bg-slate-100 px-2.5 py-1.5 text-slate-300 print:text-black border-r border-slate-800 print:border-slate-300">
            Running Total
          </td>
          {columns.map((col) => {
            const val = runningScores[col.q]?.[side];
            return (
              <td
                key={col.q}
                className="px-1 py-1 text-center font-mono text-slate-200 print:text-black border-r border-slate-800/60 print:border-slate-300"
              >
                {val !== undefined ? val : ''}
              </td>
            );
          })}
          <td colSpan={3} className="px-2 py-1 text-right text-slate-400 print:text-black border-r border-slate-800/60 print:border-slate-300">
            TOTAL
          </td>
          <td className="px-2.5 py-1 text-right text-sm text-white print:text-black tabular-nums">
            {side === 'red' ? match.red_score : match.blue_score}
          </td>
        </tr>
      </>
    );
  };

  return (
    <div className="rounded-2xl bg-[#111827] print:bg-white border border-slate-800 print:border-slate-400 overflow-hidden shadow-xl print:shadow-none">
      <div className="px-4 py-3 border-b border-slate-800 print:border-slate-400 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-white print:text-black">
            Official UPCI Scoresheet — {match.division}
          </h3>
          <p className="text-[11px] text-slate-400 print:text-slate-600">
            {match.red_team_name} ({match.red_score}) vs {match.blue_team_name} ({match.blue_score}) • ★ = Quiz-Out Bonus (+10) • R+ = Reread • NR = No Jump • C = Captain
          </p>
        </div>
        {onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
          >
            <Printer className="w-3.5 h-3.5" /> Print Sheet
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-[#0b0f19] print:bg-slate-200 text-[10px] font-bold text-slate-300 print:text-black">
              <th className="sticky left-0 z-10 bg-[#0b0f19] print:bg-slate-200 px-2.5 py-2 text-left border-r border-slate-800 print:border-slate-400">
                Seat / Quizzer
              </th>
              {columns.map((col) => {
                const isCurrent = Number(match.current_question) === col.q && match.status !== 'completed';
                const tierCls = col.isOvertime
                  ? 'text-amber-300'
                  : col.points === 30
                  ? 'text-rose-300'
                  : col.points === 20
                  ? 'text-sky-300'
                  : 'text-emerald-300';
                return (
                  <th
                    key={col.q}
                    className={`px-1 py-1.5 text-center border-r border-slate-800/60 print:border-slate-300 ${
                      isCurrent ? 'bg-indigo-600/35 text-white ring-1 ring-inset ring-indigo-400' : ''
                    }`}
                  >
                    <div className="leading-none">{col.isOvertime ? `OT${col.q}` : col.q}</div>
                    <div className={`text-[9px] font-normal mt-0.5 print:text-slate-700 ${tierCls}`}>
                      {col.points}
                    </div>
                  </th>
                );
              })}
              <th className="px-2 py-2 text-center border-r border-slate-800/60 print:border-slate-300 text-emerald-300 print:text-black">✓</th>
              <th className="px-2 py-2 text-center border-r border-slate-800/60 print:border-slate-300 text-rose-300 print:text-black">✗</th>
              <th className="px-2 py-2 text-center border-r border-slate-800/60 print:border-slate-300 text-amber-300 print:text-black">F</th>
              <th className="px-2.5 py-2 text-right text-white print:text-black">Pts</th>
            </tr>
          </thead>
          <tbody>
            {renderTeamBlock('red', match.red_team_name, 'bg-rose-900/40', 'bg-rose-950/30')}
            {renderTeamBlock('blue', match.blue_team_name, 'bg-sky-900/40', 'bg-sky-950/30')}
            {/* Match Notes Row */}
            <tr className="bg-[#0b0f19]/80 print:bg-slate-50 border-t border-slate-800 print:border-slate-400 text-[9px] text-slate-400 print:text-slate-700">
              <td className="sticky left-0 z-10 bg-[#0b0f19] print:bg-slate-50 px-2.5 py-1.5 font-bold border-r border-slate-800 print:border-slate-300">
                Calls / Notes
              </td>
              {columns.map((col) => {
                const notes = colNotes[col.q] || [];
                return (
                  <td key={col.q} className="px-1 py-1 text-center border-r border-slate-800/60 print:border-slate-300 leading-tight">
                    {notes.join(', ')}
                  </td>
                );
              })}
              <td colSpan={4} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
