import React, { useState } from 'react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  Sparkles,
  LogIn,
  ChevronDown,
  ChevronUp,
  UserPlus,
  Building2,
  KeyRound,
  CheckCircle2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';

const ALL_DIVISIONS = ['Beginner', 'Junior', 'Intermediate', 'Experienced'];

const DEMO_ACCOUNTS = [
  { role: 'Coach View', username: 'coach', pass: 'coach123', badge: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30' },
  { role: 'Parent (Mom — 2 kids)', username: 'mom', pass: 'parent123', badge: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  { role: 'Parent (Dad — 2 kids)', username: 'dad', pass: 'parent123', badge: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  { role: 'Quizzer (Caleb)', username: 'caleb', pass: 'quiz123', badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' },
  { role: 'Quizzer (Hannah)', username: 'hannah', pass: 'quiz123', badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' }
];

export default function LoginScreen() {
  const { login, registerTeam, joinTeam } = useApp();
  const [mode, setMode] = useState('signin'); // 'signin' | 'join' | 'create'
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Sign In State
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  // Join Team State
  const [joinCode, setJoinCode] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupData, setLookupData] = useState(null);
  const [joinForm, setJoinForm] = useState({
    role: 'quizzer',
    division: 'Beginner',
    name: '',
    username: '',
    password: '',
    linked_quizzer_ids: []
  });

  // Create Team (Coach) State
  const [createForm, setCreateForm] = useState({
    teamName: '',
    activeDivisions: ['Beginner', 'Junior', 'Intermediate', 'Experienced'],
    name: '',
    username: '',
    password: ''
  });

  const handleSignIn = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupTeam = async () => {
    setError('');
    if (!joinCode.trim()) {
      setError('Enter the Team Code from your coach.');
      return;
    }
    setLookupBusy(true);
    try {
      const res = await apiFetch(`/api/teams/lookup?code=${encodeURIComponent(joinCode.trim())}`);
      setLookupData(res);
      setJoinForm((prev) => ({
        ...prev,
        role: res.codeType === 'coach' ? 'coach' : 'quizzer',
        division: res.team.active_divisions[0] || 'Beginner',
        linked_quizzer_ids: []
      }));
    } catch (err) {
      setLookupData(null);
      setError(err.message);
    } finally {
      setLookupBusy(false);
    }
  };

  const toggleJoinChild = (qid) => {
    setJoinForm((prev) => {
      const exists = prev.linked_quizzer_ids.includes(qid);
      return {
        ...prev,
        linked_quizzer_ids: exists
          ? prev.linked_quizzer_ids.filter((id) => id !== qid)
          : [...prev.linked_quizzer_ids, qid]
      };
    });
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    if (!lookupData) {
      setError('Verify your Team Code first.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await joinTeam({
        code: joinCode.trim(),
        ...joinForm
      });
    } catch (err) {
      setError(err.message || 'Could not join team.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCreateDivision = (div) => {
    setCreateForm((prev) => {
      const exists = prev.activeDivisions.includes(div);
      const next = exists
        ? prev.activeDivisions.filter((d) => d !== div)
        : [...prev.activeDivisions, div];
      return { ...prev, activeDivisions: next };
    });
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (createForm.activeDivisions.length === 0) {
      setError('Select at least one division your church fields.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await registerTeam(createForm);
    } catch (err) {
      setError(err.message || 'Could not create church team.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg space-y-5">
        <div className="text-center">
          <img
            src="/icon-512.png?v=2"
            alt="Sword Drills"
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl mx-auto shadow-2xl shadow-indigo-950/60 border border-slate-700/70 mb-3 object-cover"
          />
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold tracking-wide uppercase mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            UPCI Bible Quizzing Team Hub
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Sword <span className="text-indigo-400">Drills</span>
          </h1>
          <p className="text-slate-400 mt-1 text-sm">
            Sign in, join your church team with a code, or set up a new church team as Coach.
          </p>
        </div>

        {/* 3-Mode Selector */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#111827] border border-slate-800 rounded-2xl p-1.5">
          {[
            { id: 'signin', label: 'Sign In', icon: LogIn },
            { id: 'join', label: 'Join Team', icon: UserPlus },
            { id: 'create', label: 'Create Team', icon: Building2 }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError('');
                }}
                className={`py-2.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  mode === tab.id
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-300">
            {error}
          </div>
        )}

        {/* TAB 1: SIGN IN */}
        {mode === 'signin' && (
          <>
            <form
              onSubmit={handleSignIn}
              className="rounded-2xl bg-[#111827] border border-slate-800 p-6 shadow-2xl space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g., coach, mom, caleb"
                    className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-200"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-extrabold text-sm shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2 transition"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>

            {/* Collapsible Demo Credentials Helper */}
            <div className="rounded-2xl bg-[#111827]/70 border border-slate-800/80 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDemo((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-400 hover:text-slate-200"
              >
                <span>Team Demo Credentials (Team Code: GAT-2026)</span>
                {showDemo ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showDemo && (
                <div className="px-4 pb-4 space-y-2 border-t border-slate-800/70 pt-3">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword(acc.pass);
                        setError('');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs transition"
                    >
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${acc.badge}`}>
                        {acc.role}
                      </span>
                      <span className="font-mono text-slate-300">
                        {acc.username} / {acc.pass}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 2: JOIN TEAM WITH CODE */}
        {mode === 'join' && (
          <form
            onSubmit={handleJoinSubmit}
            className="rounded-2xl bg-[#111827] border border-slate-800 p-6 shadow-2xl space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Team Join Code (or Coach Invite Code)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value.toUpperCase());
                      setLookupData(null);
                    }}
                    placeholder="e.g., GAT-2026"
                    className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl pl-10 pr-3 py-2.5 text-sm font-mono uppercase text-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={lookupBusy}
                  onClick={handleLookupTeam}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white shrink-0"
                >
                  {lookupBusy ? '...' : 'Verify Code'}
                </button>
              </div>
            </div>

            {lookupData && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {lookupData.team.name}
                    </div>
                    <div className="text-[11px] text-emerald-200/80 mt-0.5">
                      Active Divisions: {lookupData.team.active_divisions.join(', ')}
                    </div>
                  </div>
                  {lookupData.codeType === 'coach' && (
                    <span className="px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 text-[10px] font-bold">
                      COACH INVITE
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">I am joining as a:</label>
                  <div className={`grid ${lookupData.codeType === 'coach' ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                    {[
                      { id: 'quizzer', label: 'Quizzer' },
                      { id: 'parent', label: 'Parent' },
                      ...(lookupData.codeType === 'coach' ? [{ id: 'coach', label: 'Coach' }] : [])
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setJoinForm({ ...joinForm, role: r.id })}
                        className={`py-2 rounded-xl text-xs font-bold border transition ${
                          joinForm.role === r.id
                            ? 'bg-indigo-600 border-indigo-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                {joinForm.role === 'quizzer' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">My Division</label>
                    <select
                      value={joinForm.division}
                      onChange={(e) => setJoinForm({ ...joinForm, division: e.target.value })}
                      className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
                    >
                      {lookupData.team.active_divisions.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                )}

                {joinForm.role === 'parent' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      Link Your Quizzer(s) — select one or multiple kids
                    </label>
                    {lookupData.quizzers.length === 0 ? (
                      <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 leading-relaxed">
                        No quizzers on this team yet. <span className="text-emerald-300 font-semibold">Child doesn&apos;t have a phone or account yet?</span> Finish signing up and tap <strong className="text-white">+ Add Child</strong> on your Parent Dashboard.
                      </div>
                    ) : (
                      <>
                        <div className="max-h-36 overflow-y-auto space-y-1.5 bg-[#0b0f19] border border-slate-800 rounded-xl p-2.5">
                          {lookupData.quizzers.map((q) => {
                            const checked = joinForm.linked_quizzer_ids.includes(q.id);
                            return (
                              <label
                                key={q.id}
                                className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-slate-800/70 cursor-pointer text-xs"
                              >
                                <span className="flex items-center gap-2 text-white font-semibold">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleJoinChild(q.id)}
                                    className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                                  />
                                  {q.name}
                                </span>
                                <span className="text-[11px] text-slate-400">{q.division}</span>
                              </label>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          Child not listed or doesn&apos;t have a phone? Finish signing up and tap <strong className="text-emerald-300">+ Add Child</strong> on your Parent Dashboard.
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Your Full Name"
                    value={joinForm.name}
                    onChange={(e) => setJoinForm({ ...joinForm, name: e.target.value })}
                    className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Choose Username"
                    value={joinForm.username}
                    onChange={(e) => setJoinForm({ ...joinForm, username: e.target.value })}
                    className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                    required
                  />
                </div>
                <input
                  type="password"
                  placeholder="Create Password (min 4 characters)"
                  value={joinForm.password}
                  onChange={(e) => setJoinForm({ ...joinForm, password: e.target.value })}
                  className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  required
                  minLength={4}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm shadow-lg"
                >
                  {submitting ? 'Joining Team...' : 'Join Team & Sign In'}
                </button>
              </div>
            )}
          </form>
        )}

        {/* TAB 3: CREATE CHURCH / TEAM (COACH SETUP) */}
        {mode === 'create' && (
          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl bg-[#111827] border border-slate-800 p-6 shadow-2xl space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Church / Team Name
              </label>
              <input
                type="text"
                value={createForm.teamName}
                onChange={(e) => setCreateForm({ ...createForm, teamName: e.target.value })}
                placeholder="e.g., First Pentecostal Church Quizzing"
                className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Active Divisions Your Church Fields
              </label>
              <p className="text-[11px] text-slate-400 mb-2">
                Only select the divisions you run (e.g., Beginner only, or all 4). You can change this anytime.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {ALL_DIVISIONS.map((div) => {
                  const selected = createForm.activeDivisions.includes(div);
                  return (
                    <button
                      key={div}
                      type="button"
                      onClick={() => toggleCreateDivision(div)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-between transition ${
                        selected
                          ? 'bg-indigo-600/25 border-indigo-400 text-indigo-200'
                          : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <span>{div}</span>
                      {selected && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-300" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <input
                type="text"
                placeholder="Coach Name (e.g., Coach Mark)"
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                required
              />
              <input
                type="text"
                placeholder="Coach Username"
                value={createForm.username}
                onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                required
              />
            </div>

            <input
              type="password"
              placeholder="Coach Password (min 4 characters)"
              value={createForm.password}
              onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
              className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
              required
              minLength={4}
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-sm shadow-lg"
            >
              {submitting ? 'Creating Team...' : 'Create Church Team & Generate Codes'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
