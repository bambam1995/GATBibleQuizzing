import React, { useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  BookOpen,
  Zap,
  Calendar,
  CalendarPlus,
  Target,
  Sliders,
  Plus,
  Trash2,
  Mic,
  CheckCircle2,
  AlertCircle,
  Clock,
  Users,
  KeyRound,
  UserPlus,
  Gamepad2,
  Building2,
  Copy,
  RefreshCw,
  Link2,
  X,
  ChevronDown,
  Smartphone,
  MapPin,
  ExternalLink
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime, MASTERY_META, formatVerseRef, getDeviceMapsUrl } from '../utils/api';
import { downloadTournamentIcs, getGoogleCalendarUrl } from '../utils/calendar';
import { getNeedToReviewVerses, getStudiedVerses, REVIEW_BADGE_CLASSES } from '../utils/review';
import MaterialImporterModal from '../components/MaterialImporterModal';
import DailyMemorizationCard from '../components/DailyMemorizationCard';

const ALL_DIVISIONS = ['Beginner', 'Junior', 'Intermediate', 'Experienced'];

export default function DashboardPage() {
  const {
    users,
    currentUser,
    refreshMe,
    refreshUsers,
    activeSessions,
    refreshSessions,
    openQuotingSession,
    setActiveTab,
    openStudyForVerse,
    openStudyForLevel,
    launchReviewWithQuoting,
    launchReviewWithGames,
    linkedQuizzers,
    selectedQuizzerId,
    setSelectedQuizzerId,
    defaultQuizzerId,
    activeDivisions,
    progressVersion,
    versesVersion,
    addToast
  } = useApp();

  const [progress, setProgress] = useState([]);
  const [teamMatrix, setTeamMatrix] = useState(null);
  const [tournaments, setTournaments] = useState([]);
  const [goals, setGoals] = useState([]);
  const [presets, setPresets] = useState([]);
  const [activeSeason, setActiveSeason] = useState(null);
  const [showImporter, setShowImporter] = useState(false);
  const [editingPreset, setEditingPreset] = useState(null);
  const [showNeedToReviewList, setShowNeedToReviewList] = useState(false);
  const [showNeedsAttention, setShowNeedsAttention] = useState(false);
  const [showCoachGoals, setShowCoachGoals] = useState(false);

  // Coach Dashboard focus & collapsible admin dropdowns (all collapsed by default)
  const [matrixDivFilter, setMatrixDivFilter] = useState('All');
  const [showTeamSetup, setShowTeamSetup] = useState(false);
  const [showTeamAccounts, setShowTeamAccounts] = useState(false);
  const [showWeeklyGoalsPanel, setShowWeeklyGoalsPanel] = useState(false);
  const [showRulePresetsPanel, setShowRulePresetsPanel] = useState(false);

  // Coach Team Setup State
  const [teamNameDraft, setTeamNameDraft] = useState(currentUser.team?.name || '');
  const [teamDivsDraft, setTeamDivsDraft] = useState(activeDivisions);
  const [savingTeam, setSavingTeam] = useState(false);

  // Parent Multi-Kid & Add Child Modal State
  const [showLinkKidsModal, setShowLinkKidsModal] = useState(false);
  const [manageKidsTab, setManageKidsTab] = useState('add');
  const [linkKidsDraft, setLinkKidsDraft] = useState([]);
  const [savingKidsLink, setSavingKidsLink] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [newChildForm, setNewChildForm] = useState({
    name: '',
    division: activeDivisions.includes('Beginner') ? 'Beginner' : (activeDivisions[0] || 'Beginner'),
    createLogin: false,
    username: '',
    password: ''
  });
  const [coachPlanQuizzer, setCoachPlanQuizzer] = useState(null);

  const [newGoal, setNewGoal] = useState({ title: '', verse_range: '', target_level: 3, due_date: '2027-01-28' });
  const [newUserForm, setNewUserForm] = useState({
    name: '',
    username: '',
    password: '',
    role: 'quizzer',
    division: activeDivisions[0] || 'Beginner',
    linked_quizzer_ids: []
  });
  const [resetPwUser, setResetPwUser] = useState(null);
  const [resetUsernameValue, setResetUsernameValue] = useState('');
  const [resetPwValue, setResetPwValue] = useState('');

  // Parent Child Login Setup State
  const [editingChildLoginId, setEditingChildLoginId] = useState(null);
  const [childLoginForm, setChildLoginForm] = useState({ username: '', password: '' });
  const [savingChildLogin, setSavingChildLogin] = useState(false);

  useEffect(() => {
    setTeamNameDraft(currentUser.team?.name || '');
    setTeamDivsDraft(currentUser.team?.active_divisions || ALL_DIVISIONS);
  }, [currentUser.team?.name, currentUser.team?.active_divisions]);

  const loadData = useCallback(async () => {
    try {
      const [tourneys, goalList, seasonsInfo] = await Promise.all([
        apiFetch('/api/tournaments'),
        apiFetch('/api/goals'),
        apiFetch('/api/material/seasons').catch(() => null)
      ]);
      setTournaments(tourneys);
      setGoals(goalList);
      setActiveSeason(seasonsInfo?.activeSeason || null);

      if (currentUser.role === 'coach') {
        const [matrix, presetList] = await Promise.all([
          apiFetch('/api/team-matrix'),
          apiFetch('/api/division-presets')
        ]);
        setTeamMatrix(matrix);
        setPresets(presetList);
      } else if (defaultQuizzerId) {
        const prog = await apiFetch(`/api/progress/${defaultQuizzerId}`);
        setProgress(prog);
      } else {
        setProgress([]);
      }
    } catch {}
  }, [currentUser.role, defaultQuizzerId]);

  useEffect(() => {
    loadData();
  }, [loadData, progressVersion, versesVersion]);

  const handleAddGoal = async (e) => {
    e.preventDefault();
    if (!newGoal.title || !newGoal.verse_range) return;
    try {
      await apiFetch('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ ...newGoal, assigned_by: currentUser.name })
      });
      setNewGoal({ title: '', verse_range: '', target_level: 3, due_date: '2027-01-28' });
      loadData();
      addToast({ type: 'success', title: 'Study Goal Assigned', body: newGoal.title });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', body: err.message });
    }
  };

  const handleDeleteGoal = async (id) => {
    await apiFetch(`/api/goals/${id}`, { method: 'DELETE' });
    loadData();
  };

  const handleSavePreset = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/division-presets/${editingPreset.id}`, {
        method: 'PUT',
        body: JSON.stringify(editingPreset)
      });
      setEditingPreset(null);
      loadData();
      addToast({ type: 'success', title: 'Division Rules Updated', body: `${editingPreset.name} preset saved.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...newUserForm,
          linked_quizzer_ids: newUserForm.role === 'parent' ? newUserForm.linked_quizzer_ids : []
        })
      });
      setNewUserForm({
        name: '',
        username: '',
        password: '',
        role: 'quizzer',
        division: activeDivisions[0] || 'Beginner',
        linked_quizzer_ids: []
      });
      await refreshUsers();
      loadData();
      addToast({ type: 'success', title: 'Account Created', body: `Added ${newUserForm.name} (@${newUserForm.username}).` });
    } catch (err) {
      addToast({ type: 'error', title: 'Create User Failed', body: err.message });
    }
  };

  const handleSaveTeamSettings = async (e) => {
    e.preventDefault();
    if (teamDivsDraft.length === 0) {
      addToast({ type: 'error', title: 'Division Required', body: 'Select at least one active division.' });
      return;
    }
    setSavingTeam(true);
    try {
      await apiFetch('/api/team', {
        method: 'PATCH',
        body: JSON.stringify({ name: teamNameDraft, active_divisions: teamDivsDraft })
      });
      await refreshMe();
      addToast({ type: 'success', title: 'Team Updated', body: 'Church name & active divisions saved.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setSavingTeam(false);
    }
  };

  const handleRotateCode = async (rotateJoin, rotateCoach) => {
    try {
      await apiFetch('/api/team/rotate-codes', {
        method: 'POST',
        body: JSON.stringify({ rotateJoin, rotateCoach })
      });
      await refreshMe();
      addToast({ type: 'info', title: 'Invite Code Rotated', body: 'Previous code is now retired.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Rotate Failed', body: err.message });
    }
  };

  const handleCopyCode = (code, label) => {
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    addToast({ type: 'success', title: `${label} Copied`, body: code, duration: 2200 });
  };

  const handleSaveParentLinks = async () => {
    setSavingKidsLink(true);
    try {
      await apiFetch(`/api/users/${currentUser.id}/linked-quizzers`, {
        method: 'PUT',
        body: JSON.stringify({ quizzer_ids: linkKidsDraft })
      });
      await refreshMe();
      setShowLinkKidsModal(false);
      addToast({ type: 'success', title: 'Linked Children Saved', body: 'Your Parent View has been updated.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingKidsLink(false);
    }
  };

  const handleAddChild = async (e) => {
    e.preventDefault();
    if (!newChildForm.name.trim()) return;
    setAddingChild(true);
    try {
      const res = await apiFetch('/api/parent/children', {
        method: 'POST',
        body: JSON.stringify({
          name: newChildForm.name.trim(),
          division: newChildForm.division,
          username: newChildForm.createLogin ? newChildForm.username.trim() : '',
          password: newChildForm.createLogin ? newChildForm.password : ''
        })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      if (res.child?.id) {
        setSelectedQuizzerId(res.child.id);
        setLinkKidsDraft((prev) => (prev.includes(res.child.id) ? prev : [...prev, res.child.id]));
      }
      setNewChildForm({
        name: '',
        division: activeDivisions.includes('Beginner') ? 'Beginner' : (activeDivisions[0] || 'Beginner'),
        createLogin: false,
        username: '',
        password: ''
      });
      setShowLinkKidsModal(false);
      addToast({
        type: 'success',
        title: `${res.child?.name || 'Child'} Added & Linked!`,
        body: res.hasOwnLogin
          ? 'Their iPad/phone login is ready to use!'
          : 'Coaches can now track their progress, and you can set up their iPad/phone login anytime under Child Logins.',
        duration: 4500
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Could Not Add Child', body: err.message });
    } finally {
      setAddingChild(false);
    }
  };

  const handleSaveChildLogin = async (e, childObj) => {
    e.preventDefault();
    const isUnclaimed = Boolean(childObj?.is_unclaimed) || Number(childObj?.has_own_login) === 0;
    const trimmedU = childLoginForm.username.trim();
    const rawP = childLoginForm.password;
    if (!trimmedU) {
      addToast({ type: 'error', title: 'Invalid Login', body: 'Enter a username.' });
      return;
    }
    if (isUnclaimed && rawP.length < 4) {
      addToast({ type: 'error', title: 'Invalid Login', body: 'Enter a password of at least 4 characters.' });
      return;
    }
    if (!isUnclaimed && rawP.length > 0 && rawP.length < 4) {
      addToast({ type: 'error', title: 'Invalid Password', body: 'Password must be at least 4 characters (or leave blank to keep).' });
      return;
    }
    setSavingChildLogin(true);
    try {
      const res = await apiFetch(`/api/parent/children/${childObj.id}/login`, {
        method: 'POST',
        body: JSON.stringify({
          username: trimmedU,
          password: rawP
        })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      setEditingChildLoginId(null);
      setChildLoginForm({ username: '', password: '' });
      addToast({
        type: 'success',
        title: `Login Saved for ${res.child?.name || 'Child'}!`,
        body: rawP
          ? `Username (@${res.child?.username}) and password are ready on their iPad/phone.`
          : `Username updated to @${res.child?.username}.`,
        duration: 5000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Could Not Save Login', body: err.message });
    } finally {
      setSavingChildLogin(false);
    }
  };

  const handleResetUserPassword = async (e) => {
    e.preventDefault();
    if (!resetPwUser) return;
    const trimmedU = resetUsernameValue.trim();
    if (!trimmedU && !resetPwValue) {
      addToast({ type: 'error', title: 'Nothing to Update', body: 'Enter a new username or password.' });
      return;
    }
    try {
      const res = await apiFetch(`/api/users/${resetPwUser.id}/credentials`, {
        method: 'PATCH',
        body: JSON.stringify({
          username: trimmedU,
          newPassword: resetPwValue
        })
      });
      await Promise.all([
        refreshUsers(),
        ...(resetPwUser.id === currentUser.id ? [refreshMe()] : [])
      ]);
      const msg = res.usernameChanged && res.passwordChanged
        ? `Updated username (@${res.user?.username}) and password for ${resetPwUser.name}.`
        : res.usernameChanged
        ? `Updated username to @${res.user?.username} for ${resetPwUser.name}.`
        : `Updated password for ${resetPwUser.name}.`;
      addToast({ type: 'success', title: 'Login Updated', body: msg });
      setResetPwUser(null);
      setResetUsernameValue('');
      setResetPwValue('');
    } catch (err) {
      addToast({ type: 'error', title: 'Reset Failed', body: err.message });
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Delete account for ${u.name} (@${u.username})?`)) return;
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      await refreshUsers();
      loadData();
      addToast({ type: 'info', title: 'Account Removed', body: u.name });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  // Compute personal/linked progress stats
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  progress.forEach((p) => {
    counts[p.mastery_level] = (counts[p.mastery_level] || 0) + 1;
  });
  const totalV = progress.length || 1;
  const quizReadyPct = Math.round((counts[4] / totalV) * 100);
  const allNeedsAttention = progress.filter((p) => p.mastery_level <= 2);
  const needsAttention = allNeedsAttention.slice(0, 8);
  const studiedVerses = getStudiedVerses(progress);
  const needToReview = getNeedToReviewVerses(progress);
  const nextTourney = tournaments[0];

  // Relevant active/paused quoting sessions for Parent (ALL linked kids) or Coach
  const parentLinkedIds = currentUser.linked_quizzer_ids || [];
  const visibleSessions =
    currentUser.role === 'parent'
      ? activeSessions.filter((s) => parentLinkedIds.includes(s.quizzer_id))
      : currentUser.role === 'coach'
      ? activeSessions
      : [];

  const activeChildObj = linkedQuizzers.find((q) => q.id === selectedQuizzerId) || linkedQuizzers[0] || null;

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight">
            Welcome back, {currentUser.name}
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            {currentUser.role === 'coach'
              ? `${currentUser.team?.name || 'Team'} • Active Divisions: ${activeDivisions.join(', ')}${activeSeason ? ` • Material: ${activeSeason.theme} (${activeSeason.totalVerses}v)` : ''}`
              : currentUser.role === 'parent'
              ? activeChildObj
                ? `Tracking ${activeChildObj.name} (${activeChildObj.division}) • ${linkedQuizzers.length} linked child(ren)`
                : 'Link your child(ren) below to track progress and synced quoting.'
              : `${currentUser.team?.name || 'Team'} • ${currentUser.division} Division`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {currentUser.role === 'coach' && (
            <button
              onClick={() => setShowImporter(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-lg shadow-indigo-500/20"
            >
              <BookOpen className="w-4 h-4" /> Season Material
            </button>
          )}
          {(currentUser.role === 'parent' || currentUser.role === 'coach') && (
            <button
              onClick={() => openQuotingSession(visibleSessions[0]?.id || null)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-bold text-amber-300"
            >
              <Mic className="w-4 h-4" /> Quote &amp; Level
            </button>
          )}
          {currentUser.role !== 'coach' && (
            <button
              onClick={() => setActiveTab('games')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-xs font-bold text-sky-300"
            >
              <Gamepad2 className="w-4 h-4" /> Review Games
            </button>
          )}
          <button
            onClick={() => setActiveTab('mockquiz')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300"
          >
            <Zap className="w-4 h-4" /> Mock Quiz
          </button>
        </div>
      </div>

      {/* PARENT MULTI-KID SWITCHER BAR */}
      {currentUser.role === 'parent' && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1">
              Viewing Child:
            </span>
            {linkedQuizzers.length === 0 ? (
              <span className="text-xs text-amber-300 font-semibold">
                No children added yet — add your child (no phone needed) or link an existing quizzer.
              </span>
            ) : (
              linkedQuizzers.map((q) => (
                <button
                  key={q.id}
                  onClick={() => setSelectedQuizzerId(q.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                    selectedQuizzerId === q.id
                      ? 'bg-indigo-600 border-indigo-400 text-white shadow'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {q.name} ({q.division})
                </button>
              ))
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {linkedQuizzers.length > 0 && (
              <button
                onClick={() => {
                  setManageKidsTab('manage');
                  setEditingChildLoginId(null);
                  setLinkKidsDraft(currentUser.linked_quizzer_ids || []);
                  setShowLinkKidsModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 text-xs font-bold"
              >
                <Smartphone className="w-3.5 h-3.5" /> Child Logins
              </button>
            )}
            <button
              onClick={() => {
                setManageKidsTab('add');
                setLinkKidsDraft(currentUser.linked_quizzer_ids || []);
                setShowLinkKidsModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
            >
              <UserPlus className="w-3.5 h-3.5" /> + Add Child
            </button>
            <button
              onClick={() => {
                setManageKidsTab('link');
                setLinkKidsDraft(currentUser.linked_quizzer_ids || []);
                setShowLinkKidsModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold"
            >
              <Link2 className="w-3.5 h-3.5" /> Link Existing
            </button>
          </div>
        </div>
      )}

      {/* PROMINENT SYNCED QUOTING SESSION HANDOFF BANNER (Parent & Coach View) */}
      {visibleSessions.length > 0 && (
        <div className="space-y-3">
          {visibleSessions.map((sess) => {
            const isPaused = sess.status === 'paused';
            const verseNum = Math.min(sess.current_index + 1, sess.total_verses || 1);
            return (
              <div
                key={sess.id}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl ${
                  isPaused
                    ? 'bg-gradient-to-r from-amber-500/15 via-[#1e293b] to-[#111827] border-amber-500/50'
                    : 'bg-gradient-to-r from-emerald-500/15 via-[#1e293b] to-[#111827] border-emerald-500/50'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                        isPaused
                          ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                          : 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                      }`}
                    >
                      {isPaused ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      {isPaused ? 'Paused Quoting Session' : 'Live Active Session'}
                    </span>
                    <span className="text-xs font-semibold text-slate-300">
                      {sess.quizzer_name} • {sess.material_scope}
                    </span>
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-white">
                    {formatVerseRef(sess.current_reference, sess.current_verse_number)}{' '}
                    <span className="text-sm font-semibold text-slate-400">
                      (Verse {verseNum} of {sess.total_verses})
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {isPaused ? 'Paused' : 'Updated'} by{' '}
                    <span className="text-slate-200 font-semibold">{sess.updated_by_name}</span>{' '}
                    {formatRelativeTime(sess.updated_at)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openQuotingSession(sess.id)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/20 shrink-0 transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Resume Session
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/quoting-sessions/${sess.id}`, { method: 'DELETE' });
                        refreshSessions();
                        addToast({ type: 'info', title: 'Session Removed' });
                      } catch (err) {
                        addToast({ type: 'error', title: 'Delete Failed', body: err.message });
                      }
                    }}
                    className="p-3 rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition"
                    title="Delete session"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* COACH VIEW: Progress Matrix First + Collapsed Admin Dropdowns */}
      {currentUser.role === 'coach' && teamMatrix && (() => {
        const filteredMatrixQuizzers =
          matrixDivFilter === 'All'
            ? teamMatrix.quizzers
            : teamMatrix.quizzers.filter((q) => q.division === matrixDivFilter);
        const availableMatrixDivs = Array.from(
          new Set(teamMatrix.quizzers.map((q) => q.division).filter(Boolean))
        );

        return (
          <>
            {/* 1. Primary Focus: Team Mastery Progress Matrix */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">Quizzer Progress Overview</h3>
                  <p className="text-xs text-slate-400">
                    Levels 1–4 breakdown across {teamMatrix.totalVerses} season verses — tap <strong className="text-amber-300">Quote &amp; Level</strong> to level any quizzer right away.
                  </p>
                </div>

                {availableMatrixDivs.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['All', ...availableMatrixDivs].map((div) => (
                      <button
                        key={div}
                        type="button"
                        onClick={() => setMatrixDivFilter(div)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          matrixDivFilter === div
                            ? 'bg-indigo-600/25 border-indigo-500/50 text-indigo-200'
                            : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {div === 'All' ? `All (${teamMatrix.quizzers.length})` : div}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-4">Quizzer</th>
                      <th className="py-2.5 px-3">Division</th>
                      <th className="py-2.5 px-2.5 text-rose-400">L1</th>
                      <th className="py-2.5 px-2.5 text-amber-400">L2</th>
                      <th className="py-2.5 px-2.5 text-sky-400">L3</th>
                      <th className="py-2.5 px-2.5 text-emerald-400">L4</th>
                      <th className="py-2.5 px-3 text-right">Readiness</th>
                      <th className="py-2.5 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {filteredMatrixQuizzers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-xs text-slate-500">
                          No quizzers in this division yet.
                        </td>
                      </tr>
                    ) : (
                      filteredMatrixQuizzers.map((q) => (
                        <tr key={q.id} className="hover:bg-slate-800/40">
                          <td className="py-3 pr-4 font-semibold text-white">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                                style={{ backgroundColor: q.avatar_color }}
                              >
                                {q.name.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="whitespace-nowrap">{q.name}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-400 whitespace-nowrap">{q.division}</td>
                          <td className="py-3 px-2.5 font-bold text-rose-300">{q.counts[1]}</td>
                          <td className="py-3 px-2.5 font-bold text-amber-300">{q.counts[2]}</td>
                          <td className="py-3 px-2.5 font-bold text-sky-300">{q.counts[3]}</td>
                          <td className="py-3 px-2.5 font-bold text-emerald-300">{q.counts[4]}</td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <div className="w-16 sm:w-20 h-2 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{ width: `${q.readinessPct}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold text-white w-9">{q.readinessPct}%</span>
                            </div>
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedQuizzerId(q.id);
                                  setActiveTab('quoting');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold"
                              >
                                <Mic className="w-3 h-3" /> Quote &amp; Level
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedQuizzerId(q.id);
                                  setActiveTab('progress');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold"
                              >
                                Progress
                              </button>
                              <button
                                type="button"
                                onClick={() => setCoachPlanQuizzer(q)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-bold"
                              >
                                Plan
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Collapsible Coach Admin Dropdowns */}
            <div className="space-y-3">
              {/* Team Setup & Join Codes */}
              <div className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-900/50 transition">
                  <button
                    type="button"
                    onClick={() => setShowTeamSetup((v) => !v)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-[200px]"
                  >
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${showTeamSetup ? 'rotate-180' : ''}`}
                    />
                    <Building2 className="w-4 h-4 text-indigo-400" />
                    <span className="text-sm font-bold text-white">Team Setup &amp; Join Codes</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-bold">
                      Join: {currentUser.team?.join_code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(currentUser.team?.join_code, 'Team Join Code')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                </div>

                {showTeamSetup && (
                  <div className="p-5 pt-2 border-t border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <form onSubmit={handleSaveTeamSettings} className="space-y-3">
                      <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Church Team &amp; Active Sub-Divisions
                      </div>
                      <input
                        type="text"
                        value={teamNameDraft}
                        onChange={(e) => setTeamNameDraft(e.target.value)}
                        placeholder="Church / Team Name"
                        className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold text-white"
                      />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {ALL_DIVISIONS.map((div) => {
                          const active = teamDivsDraft.includes(div);
                          return (
                            <button
                              key={div}
                              type="button"
                              onClick={() =>
                                setTeamDivsDraft((prev) =>
                                  prev.includes(div) ? prev.filter((d) => d !== div) : [...prev, div]
                                )
                              }
                              className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition ${
                                active
                                  ? 'bg-indigo-600/25 border-indigo-400 text-indigo-200'
                                  : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {active ? '✓ ' : ''}{div}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={savingTeam}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                      >
                        {savingTeam ? 'Saving...' : 'Save Team & Divisions'}
                      </button>
                    </form>

                    <div className="space-y-3">
                      <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-400" /> Shareable Team Onboarding Codes
                      </div>
                      <p className="text-xs text-slate-400">
                        Give the <strong>Team Join Code</strong> to quizzers and parents, or the <strong>Coach Code</strong> to assistant coaches.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2">
                          <div className="text-[11px] font-bold uppercase text-emerald-400">Team Join Code</div>
                          <div className="text-lg font-black font-mono text-white tracking-wider">
                            {currentUser.team?.join_code}
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyCode(currentUser.team?.join_code, 'Team Join Code')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRotateCode(true, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-400 hover:text-white"
                            >
                              <RefreshCw className="w-3 h-3" /> Rotate
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2">
                          <div className="text-[11px] font-bold uppercase text-indigo-400">Coach Invite Code</div>
                          <div className="text-lg font-black font-mono text-white tracking-wider">
                            {currentUser.team?.coach_code}
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyCode(currentUser.team?.coach_code, 'Coach Invite Code')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRotateCode(false, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-400 hover:text-white"
                            >
                              <RefreshCw className="w-3 h-3" /> Rotate
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Team Accounts & Passwords */}
              <div className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowTeamAccounts((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-slate-900/50 transition text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${showTeamAccounts ? 'rotate-180' : ''}`}
                    />
                    <Users className="w-4 h-4 text-indigo-400" />
                    <span className="text-sm font-bold text-white">Team Accounts &amp; Passwords</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold">
                    {users.length} accounts
                  </span>
                </button>

                {showTeamAccounts && (
                  <div className="p-5 pt-2 border-t border-slate-800 space-y-4">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                            <th className="py-2 pr-3">Name</th>
                            <th className="py-2 px-3">Username</th>
                            <th className="py-2 px-3">Role</th>
                            <th className="py-2 px-3">Division / Linked</th>
                            <th className="py-2 pl-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {users.map((u) => (
                            <tr key={u.id} className="hover:bg-slate-800/40">
                              <td className="py-2.5 pr-3 font-bold text-white">{u.name}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-300">@{u.username}</td>
                              <td className="py-2.5 px-3 capitalize text-slate-300">{u.role}</td>
                              <td className="py-2.5 px-3 text-slate-400">
                                {u.role === 'parent' ? `Parent of ${u.linked_quizzer_name || '—'}` : u.division}
                              </td>
                              <td className="py-2.5 pl-3 text-right space-x-2">
                                <button
                                  onClick={() => {
                                    setResetPwUser(u);
                                    setResetUsernameValue(u.username || '');
                                    setResetPwValue('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                                >
                                  <KeyRound className="w-3 h-3" /> Reset Login
                                </button>
                                {u.id !== currentUser.id && (
                                  <button
                                    onClick={() => handleDeleteUser(u)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                                    title="Delete user"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <form onSubmit={handleCreateUser} className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                        <input
                          type="text"
                          placeholder="Full Name"
                          value={newUserForm.name}
                          onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                          required
                        />
                        <input
                          type="text"
                          placeholder="Username"
                          value={newUserForm.username}
                          onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                          required
                        />
                        <input
                          type="password"
                          placeholder="Password (min 4)"
                          value={newUserForm.password}
                          onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                          required
                        />
                        <select
                          value={newUserForm.role}
                          onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                        >
                          <option value="quizzer">Quizzer</option>
                          <option value="parent">Parent</option>
                          <option value="coach">Coach</option>
                        </select>
                        {newUserForm.role !== 'parent' ? (
                          <select
                            value={newUserForm.division}
                            onChange={(e) => setNewUserForm({ ...newUserForm, division: e.target.value })}
                            className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-white"
                          >
                            {activeDivisions.map((d) => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        ) : (
                          <button
                            type="submit"
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                          >
                            <UserPlus className="w-3.5 h-3.5" /> Add Parent
                          </button>
                        )}
                      </div>

                      {newUserForm.role === 'parent' ? (
                        <div className="flex flex-wrap items-center gap-2 bg-[#0b0f19] border border-slate-800 rounded-xl p-2.5">
                          <span className="text-slate-400 font-semibold mr-1">Link Quizzers:</span>
                          {users.filter((x) => x.role === 'quizzer').map((q) => {
                            const checked = newUserForm.linked_quizzer_ids.includes(q.id);
                            return (
                              <label key={q.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer text-white">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setNewUserForm((prev) => ({
                                      ...prev,
                                      linked_quizzer_ids: checked
                                        ? prev.linked_quizzer_ids.filter((id) => id !== q.id)
                                        : [...prev.linked_quizzer_ids, q.id]
                                    }))
                                  }
                                  className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                                />
                                {q.name}
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                        >
                          <UserPlus className="w-3.5 h-3.5" /> Add User
                        </button>
                      )}
                    </form>
                  </div>
                )}
              </div>

              {/* Weekly Study Goals */}
              <div className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowWeeklyGoalsPanel((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-slate-900/50 transition text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${showWeeklyGoalsPanel ? 'rotate-180' : ''}`}
                    />
                    <Target className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-bold text-white">Weekly Study Goals</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold">
                    {goals.length} active
                  </span>
                </button>

                {showWeeklyGoalsPanel && (
                  <div className="p-5 pt-2 border-t border-slate-800 space-y-4">
                    <div className="space-y-2.5">
                      {goals.map((g) => (
                        <div
                          key={g.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-900/90 border border-slate-800"
                        >
                          <div>
                            <div className="text-sm font-bold text-white">{g.title}</div>
                            <div className="text-xs text-slate-400">
                              {g.verse_range} • Target Level {g.target_level} • Due {g.due_date}
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeleteGoal(g.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAddGoal} className="pt-2 border-t border-slate-800 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-400">Assign New Goal</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Goal title (e.g., Psalms Ch. 3)"
                          value={newGoal.title}
                          onChange={(e) => setNewGoal({ ...newGoal, title: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                          required
                        />
                        <input
                          type="text"
                          placeholder="Verses (e.g., Psalms 3:1–4)"
                          value={newGoal.verse_range}
                          onChange={(e) => setNewGoal({ ...newGoal, verse_range: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                          required
                        />
                      </div>
                      <div className="flex gap-2">
                        <select
                          value={newGoal.target_level}
                          onChange={(e) => setNewGoal({ ...newGoal, target_level: Number(e.target.value) })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                        >
                          <option value={2}>Target Level 2</option>
                          <option value={3}>Target Level 3</option>
                          <option value={4}>Target Level 4</option>
                        </select>
                        <input
                          type="date"
                          value={newGoal.due_date}
                          onChange={(e) => setNewGoal({ ...newGoal, due_date: e.target.value })}
                          className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white flex-1"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                        >
                          <Plus className="w-3.5 h-3.5" /> Assign
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>

              {/* UPCI Quiz Rule Presets */}
              <div className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRulePresetsPanel((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-slate-900/50 transition text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${showRulePresetsPanel ? 'rotate-180' : ''}`}
                    />
                    <Sliders className="w-4 h-4 text-sky-400" />
                    <span className="text-sm font-bold text-white">UPCI Quiz Rule Presets</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold">
                    Junior &amp; Senior
                  </span>
                </button>

                {showRulePresetsPanel && (
                  <div className="p-5 pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {presets.map((p) => (
                      <div key={p.id} className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-white">{p.name}</span>
                          <button
                            onClick={() => setEditingPreset({ ...p })}
                            className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                          >
                            Edit
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-400 space-y-0.5">
                          <div>{p.question_count} Questions • 10/20/30pt tiers (+{p.points_correct} / {p.points_error})</div>
                          <div>Error Penalty @{p.team_error_threshold} • Foul ({p.foul_penalty}) @{p.foul_threshold}</div>
                          <div>Quiz-Out: {p.quiz_out_correct} • Error-Out: {p.error_out_errors} • TO: {p.timeouts_per_team}×{p.timeout_duration_sec}s</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        );
      })()}

      {/* QUIZZER & PARENT VIEW: Daily Division Plan (80% Goal) + Mastery Breakdown */}
      {currentUser.role !== 'coach' && (
        <>
          <DailyMemorizationCard
            quizzerId={defaultQuizzerId}
            canManage={currentUser.role === 'parent'}
          />

          {/* 4-Level Stat Cards (Clickable — opens Study Hub filtered to that level) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[4, 3, 2, 1].map((lvl) => {
              const meta = MASTERY_META[lvl];
              const count = counts[lvl] || 0;
              const pct = Math.round((count / totalV) * 100);
              return (
                <button
                  key={lvl}
                  type="button"
                  disabled={count === 0}
                  onClick={() => openStudyForLevel(lvl, defaultQuizzerId)}
                  className="group rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-600 hover:bg-slate-900/90 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-slate-800 disabled:hover:bg-[#111827] p-4 flex flex-col justify-between text-left transition"
                >
                  <div className="flex items-center justify-between w-full">
                    <span className={`text-xs font-bold ${meta.color}`}>{meta.short}</span>
                    <span className="text-xs text-slate-500">{pct}%</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white mt-2">
                    {count}
                    <span className="text-xs font-normal text-slate-500 ml-1">/ {progress.length}</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full mt-3 overflow-hidden">
                    <div className={`h-full ${meta.bar}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className={`text-[10px] font-semibold mt-2 transition ${count > 0 ? 'text-slate-500 group-hover:text-indigo-300' : 'text-slate-600'}`}>
                    {count > 0 ? 'Tap to study →' : '0 verses'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Need to Review (Studied Verses) Card */}
          <div className="rounded-2xl bg-[#111827] border border-sky-500/35 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-sky-400" />
                  <h3 className="text-base font-bold text-white">Need to Review (Studied Verses)</h3>
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold">
                    {needToReview.length} due
                  </span>
                  <span className="text-xs text-slate-400">
                    • {studiedVerses.length} studied
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Refresh previously studied or recently missed verses by quoting them or playing review games.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={studiedVerses.length === 0}
                  onClick={() => launchReviewWithQuoting(needToReview.length > 0 ? 'review' : 'studied', defaultQuizzerId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-xs"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {needToReview.length > 0 ? `Quote to Review (${needToReview.length})` : `Quote All Studied (${studiedVerses.length})`}
                </button>
                <button
                  type="button"
                  disabled={studiedVerses.length === 0}
                  onClick={() => launchReviewWithGames(needToReview.length > 0 ? 'review' : 'studied', defaultQuizzerId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-extrabold text-xs"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  {needToReview.length > 0 ? 'Play Review Games' : 'Play Games on Studied'}
                </button>
              </div>
            </div>

            {studiedVerses.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-400">
                No verses studied yet — start a study session in Study Hub or Quote &amp; Level and your studied verses will queue here for spaced review.
              </div>
            ) : needToReview.length === 0 ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                All studied verses reviewed &amp; fresh! Keep it sharp with Quote All Studied or Review Games anytime.
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setShowNeedToReviewList((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition"
                >
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showNeedToReviewList ? 'rotate-180' : ''}`} />
                  {showNeedToReviewList ? 'Hide verses' : `Show verses (${needToReview.length})`}
                </button>

                {showNeedToReviewList && (
                  <div className="flex flex-wrap gap-2">
                    {needToReview.slice(0, 8).map((v) => {
                      const badgeCls = REVIEW_BADGE_CLASSES[v.reviewStatus.badge] || REVIEW_BADGE_CLASSES.slate;
                      return (
                        <button
                          key={v.verse_id}
                          type="button"
                          onClick={() => openStudyForVerse(v.verse_id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs transition"
                        >
                          <span className="font-extrabold text-white">{formatVerseRef(v)}</span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${badgeCls}`}>
                            {v.reviewStatus.reason}
                          </span>
                        </button>
                      );
                    })}
                    {needToReview.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('progress')}
                        className="px-3 py-1.5 rounded-xl bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-indigo-300"
                      >
                        +{needToReview.length - 8} more →
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Needs Attention (Collapsible Dropdown) */}
            <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-slate-800 p-5">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setShowNeedsAttention((o) => !o)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setShowNeedsAttention((o) => !o);
                  }
                }}
                className="flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${
                      showNeedsAttention ? 'rotate-180' : ''
                    }`}
                  />
                  <AlertCircle className="w-4 h-4 text-amber-400" />
                  <h3 className="text-base font-bold text-white">Needs Attention (Levels 1 & 2)</h3>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
                    {allNeedsAttention.length} verses
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTab('progress');
                  }}
                  className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                >
                  View Heatmap →
                </button>
              </div>
              {showNeedsAttention && (
                <div className="mt-4">
                  {allNeedsAttention.length === 0 ? (
                    <div className="p-6 text-center rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm font-semibold flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-4 h-4" /> All verses are Level 3 or higher! Awesome job!
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {needsAttention.map((v) => {
                        const meta = MASTERY_META[v.mastery_level];
                        return (
                          <div
                            key={v.verse_id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-white">{formatVerseRef(v)}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.bg} ${meta.border} ${meta.color}`}>
                                  {meta.short}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 truncate mt-1">{v.text}</p>
                            </div>
                            <button
                              onClick={() => openStudyForVerse(v.verse_id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-bold shrink-0"
                            >
                              <BookOpen className="w-3.5 h-3.5" /> Drill Now
                            </button>
                          </div>
                        );
                      })}
                      {allNeedsAttention.length > 8 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('progress')}
                          className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-indigo-300"
                        >
                          View all {allNeedsAttention.length} in Progress →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Upcoming Tournament & Weekly Goals */}
            <div className="space-y-5">
              {nextTourney && (
                <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" /> Next Tournament
                    </span>
                    <button
                      onClick={() => setActiveTab('schedule')}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      All →
                    </button>
                  </div>
                  <div className="text-base font-extrabold text-white">{nextTourney.name}</div>
                  <div className="text-xs text-slate-300">{nextTourney.date} • Arrival {nextTourney.arrival_time}</div>
                  {(() => {
                    const nextMapsUrl = getDeviceMapsUrl(nextTourney.location);
                    if (!nextMapsUrl) {
                      return <div className="text-xs text-slate-400">{nextTourney.location}</div>;
                    }
                    const isHttp = /^https?:\/\//i.test(nextMapsUrl);
                    return (
                      <a
                        href={nextMapsUrl}
                        {...(isHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        className="inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-rose-500/50 text-xs text-slate-200 hover:text-white transition"
                        title="Open location in your default Maps app"
                      >
                        <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        <span className="underline decoration-slate-600 underline-offset-2">{nextTourney.location}</span>
                        <ExternalLink className="w-3 h-3 text-rose-300 shrink-0 mt-0.5" />
                      </a>
                    );
                  })()}
                  <div className="inline-block px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold">
                    Coverage: {nextTourney.material_coverage}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        downloadTournamentIcs(nextTourney);
                        addToast({
                          type: 'success',
                          title: 'Calendar Invite Downloaded',
                          body: `Open the .ics file to add "${nextTourney.name}" to your calendar.`
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-bold text-sky-200 transition"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" /> Add to Calendar
                    </button>
                    {(() => {
                      const gcalUrl = getGoogleCalendarUrl(nextTourney);
                      if (!gcalUrl) return null;
                      return (
                        <a
                          href={gcalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition"
                        >
                          Google Cal <ExternalLink className="w-3 h-3" />
                        </a>
                      );
                    })()}
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowCoachGoals((o) => !o)}
                  className="w-full flex items-center justify-between gap-2 text-left"
                >
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5" /> Coach Study Goals
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold normal-case">
                      {goals.length} active
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${
                      showCoachGoals ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showCoachGoals && (goals.length === 0 ? (
                  <p className="text-xs text-slate-500">No active weekly goals yet.</p>
                ) : (
                  goals.map((g) => (
                    <div key={g.id} className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-xs font-bold text-white">{g.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {g.verse_range} • Goal: L{g.target_level} by {g.due_date}
                      </div>
                    </div>
                  ))
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Material Importer Modal (Coach Only) */}
      {currentUser.role === 'coach' && showImporter && (
        <MaterialImporterModal onClose={() => setShowImporter(false)} onImported={loadData} />
      )}

      {/* Edit Division Preset Modal (Coach Only) */}
      {currentUser.role === 'coach' && editingPreset && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePreset}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4"
          >
            <h3 className="font-bold text-white text-base">
              Edit {editingPreset.name} Division Rules
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                ['question_count', 'Questions / Round'],
                ['points_correct', 'Correct Points'],
                ['points_error', 'Error Penalty'],
                ['team_error_threshold', 'Team Error Threshold'],
                ['foul_penalty', 'Foul Penalty'],
                ['foul_threshold', 'Foul Threshold'],
                ['quiz_out_correct', 'Quiz-Out Corrects'],
                ['error_out_errors', 'Error-Out Errors'],
                ['third_quizzer_bonus', '3rd Quizzer Bonus'],
                ['answer_timer_sec', 'Answer Timer (s)']
              ].map(([key, label]) => (
                <label key={key} className="block">
                  <span className="text-slate-400">{label}</span>
                  <input
                    type="number"
                    value={editingPreset[key]}
                    onChange={(e) => setEditingPreset({ ...editingPreset, [key]: Number(e.target.value) })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPreset(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
              >
                Save Rules
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset User Username & Password Modal (Coach Only) */}
      {currentUser.role === 'coach' && resetPwUser && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetUserPassword}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div>
              <h3 className="font-bold text-white text-base">
                Reset Username &amp; Password — {resetPwUser.name}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Update the username, password, or both. Lowercase letters, numbers, dots, underscores, and hyphens.
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Username</label>
              <input
                type="text"
                placeholder="Username"
                value={resetUsernameValue}
                onChange={(e) => setResetUsernameValue(e.target.value)}
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-sm font-mono text-white"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">New Password (optional)</label>
              <input
                type="password"
                placeholder="Leave blank to keep current password (min 4)"
                value={resetPwValue}
                onChange={(e) => setResetPwValue(e.target.value)}
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
                minLength={4}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPwUser(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
              >
                Save Login
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Parent Add Child & Login Setup Modal */}
      {showLinkKidsModal && (() => {
        const teamQuizzers = users.filter((u) => u.role === 'quizzer');
        const newNameLower = newChildForm.name.trim().toLowerCase();
        const addDupMatch =
          newNameLower.length >= 2
            ? teamQuizzers.find((q) => String(q.name || '').trim().toLowerCase() === newNameLower)
            : null;
        const addDupIsLinked = addDupMatch ? linkedQuizzers.some((q) => q.id === addDupMatch.id) : false;

        return (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" /> My Children
              </h3>
              <button onClick={() => setShowLinkKidsModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#0b0f19] p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setManageKidsTab('manage')}
                className={`py-2 px-1 rounded-lg text-[11px] font-bold transition ${
                  manageKidsTab === 'manage' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                Kids &amp; Logins
              </button>
              <button
                type="button"
                onClick={() => setManageKidsTab('add')}
                className={`py-2 px-1 rounded-lg text-[11px] font-bold transition ${
                  manageKidsTab === 'add' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                + Add Child
              </button>
              <button
                type="button"
                onClick={() => setManageKidsTab('link')}
                className={`py-2 px-1 rounded-lg text-[11px] font-bold transition ${
                  manageKidsTab === 'link' ? 'bg-sky-600 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                Link Existing
              </button>
            </div>

            {manageKidsTab === 'manage' ? (
              <div className="space-y-4">
                {linkedQuizzers.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
                    No children linked yet. Use <strong className="text-emerald-300">+ Add Child</strong> or <strong className="text-sky-300">Link Existing</strong>.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {linkedQuizzers.map((q) => {
                      const isEditing = editingChildLoginId === q.id;
                      const isUnclaimed = Boolean(q.is_unclaimed) || Number(q.has_own_login) === 0;
                      return (
                        <div key={q.id} className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                                {q.name}
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                                  {q.division}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {isUnclaimed ? (
                                  <span className="text-amber-300 font-semibold">Parent-managed — no iPad/phone login yet</span>
                                ) : (
                                  <span>iPad/Phone login: <strong className="font-mono text-emerald-300">@{q.username}</strong></span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingChildLoginId(null);
                                } else {
                                  setEditingChildLoginId(q.id);
                                  setChildLoginForm({
                                    username: isUnclaimed ? '' : (q.username || ''),
                                    password: ''
                                  });
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-[11px] font-bold"
                            >
                              {isEditing ? 'Cancel' : isUnclaimed ? 'Set Up iPad/Phone Login' : 'Reset Username / PW'}
                            </button>
                          </div>

                          {isEditing && (
                            <form
                              onSubmit={(e) => handleSaveChildLogin(e, q)}
                              className="pt-2 border-t border-slate-800 space-y-2"
                            >
                              <p className="text-[11px] text-slate-400">
                                {isUnclaimed
                                  ? `Creates a login for ${q.name} on their own iPad/phone while keeping all of their leveled verses & progress.`
                                  : `Reset ${q.name}'s username, password, or both. Leave password blank to only change the username.`}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  placeholder="Child Username"
                                  value={childLoginForm.username}
                                  onChange={(e) => setChildLoginForm((p) => ({ ...p, username: e.target.value }))}
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                                  required
                                />
                                <input
                                  type="password"
                                  placeholder={isUnclaimed ? 'Password (min 4 chars)' : 'New password (blank = keep)'}
                                  value={childLoginForm.password}
                                  onChange={(e) => setChildLoginForm((p) => ({ ...p, password: e.target.value }))}
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                                  required={isUnclaimed}
                                  minLength={4}
                                />
                              </div>
                              <button
                                type="submit"
                                disabled={savingChildLogin}
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
                              >
                                {savingChildLogin ? 'Saving...' : 'Save Child Login'}
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : manageKidsTab === 'add' ? (
              <form onSubmit={handleAddChild} className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 leading-relaxed">
                  Child doesn't have a phone? Just enter their name and division. Coaches will immediately see their progress, and you can set up their iPad/phone login later without making a duplicate.
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Child's Full Name</label>
                  <input
                    type="text"
                    placeholder="e.g., Noah B."
                    value={newChildForm.name}
                    onChange={(e) => setNewChildForm({ ...newChildForm, name: e.target.value })}
                    className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                    required
                  />
                </div>

                {addDupMatch && (
                  <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 space-y-2">
                    <div>
                      <strong className="text-amber-300">{addDupMatch.name}</strong> ({addDupMatch.division}) already exists on your team!
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {addDupIsLinked ? (
                        <button
                          type="button"
                          onClick={() => {
                            setManageKidsTab('manage');
                            setEditingChildLoginId(addDupMatch.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold"
                        >
                          Set Up Login on {addDupMatch.name}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setManageKidsTab('link')}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"
                        >
                          Link Existing {addDupMatch.name}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Division</label>
                  <select
                    value={newChildForm.division}
                    onChange={(e) => setNewChildForm({ ...newChildForm, division: e.target.value })}
                    className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    {activeDivisions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={newChildForm.createLogin}
                    onChange={(e) => setNewChildForm({ ...newChildForm, createLogin: e.target.checked })}
                    className="rounded border-slate-600 text-indigo-500 bg-slate-900"
                  />
                  Optional: Give child their own login (if they have a phone/tablet)
                </label>

                {newChildForm.createLogin && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Child Username"
                      value={newChildForm.username}
                      onChange={(e) => setNewChildForm({ ...newChildForm, username: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      required
                    />
                    <input
                      type="password"
                      placeholder="Password (min 4 chars)"
                      value={newChildForm.password}
                      onChange={(e) => setNewChildForm({ ...newChildForm, password: e.target.value })}
                      className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      required
                      minLength={4}
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowLinkKidsModal(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingChild}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                  >
                    {addingChild ? 'Adding...' : 'Add Child & Link to My Account'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-xs text-slate-400 leading-relaxed">
                  If the other parent or coach already added your child, check their name below to sync quoting sessions across devices.
                </p>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {teamQuizzers.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
                      No quizzers on your team yet — switch to the <strong className="text-emerald-300">+ Add Child</strong> tab to add yours now.
                    </div>
                  ) : (
                    teamQuizzers.map((q) => {
                      const checked = linkKidsDraft.includes(q.id);
                      const isUnclaimed = Boolean(q.is_unclaimed) || Number(q.has_own_login) === 0;
                      return (
                        <label
                          key={q.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer text-xs"
                        >
                          <span className="flex items-center gap-2.5 font-bold text-white min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setLinkKidsDraft((prev) =>
                                  prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                                )
                              }
                              className="rounded border-slate-600 text-indigo-500 bg-slate-900 shrink-0"
                            />
                            <span className="truncate">{q.name}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300">
                              {isUnclaimed ? 'No login yet' : `@${q.username}`}
                            </span>
                            <span className="text-slate-400">{q.division}</span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLinkKidsModal(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingKidsLink}
                    onClick={handleSaveParentLinks}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                  >
                    {savingKidsLink ? 'Saving...' : 'Save Linked Kids'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        );
      })()}

      {/* Coach Quizzer Daily Plan Modal */}
      {coachPlanQuizzer && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto space-y-3">
            <div className="flex justify-end">
              <button
                onClick={() => setCoachPlanQuizzer(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center gap-1.5"
              >
                <X className="w-4 h-4" /> Close Plan
              </button>
            </div>
            <DailyMemorizationCard quizzerId={coachPlanQuizzer.id} canManage={true} />
          </div>
        </div>
      )}
    </div>
  );
}
