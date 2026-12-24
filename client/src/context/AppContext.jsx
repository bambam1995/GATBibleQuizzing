import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { apiFetch, getAuthToken, setAuthToken, clearAuthToken } from '../utils/api';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [authToken, setTokenState] = useState(() => getAuthToken());
  const [authLoading, setAuthLoading] = useState(() => Boolean(getAuthToken()));

  const [activeTab, setActiveTab] = useState('dashboard');
  const [resumeSessionId, setResumeSessionId] = useState(null);
  const [studyFocusVerseId, setStudyFocusVerseId] = useState(null);
  const [studyLevelPreset, setStudyLevelPreset] = useState(null); // null | { level: number, quizzerId: number | null }
  const [studyChapterPreset, setStudyChapterPreset] = useState(null); // null | { chapter: number, quizzerId: number | null, subTab: string }
  const [mockQuizQuestionSetId, setMockQuizQuestionSetId] = useState(null);
  const [selectedQuizzerId, setSelectedQuizzerId] = useState(null);
  const [reviewLaunchPreset, setReviewLaunchPreset] = useState(null);

  const [socketConnected, setSocketConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [channels, setChannels] = useState([]);
  const [unreadChannels, setUnreadChannels] = useState({});
  const [progressVersion, setProgressVersion] = useState(0);
  const [versesVersion, setVersesVersion] = useState(0);

  const socketRef = useRef(null);
  const currentUserRef = useRef(null);
  currentUserRef.current = currentUser;

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const mutedChannelIdsRef = useRef(new Set());

  const addToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type: 'info', ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.duration || 5000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshMe = useCallback(async () => {
    if (!getAuthToken()) return null;
    try {
      const me = await apiFetch('/api/auth/me');
      setCurrentUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const refreshUsers = useCallback(async () => {
    if (!getAuthToken()) return [];
    try {
      const list = await apiFetch('/api/users');
      setUsers(list);
      if (currentUserRef.current) {
        const fresh = list.find((u) => u.id === currentUserRef.current.id);
        if (fresh) setCurrentUser(fresh);
      }
      return list;
    } catch {
      return [];
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    const user = currentUserRef.current;
    if (!getAuthToken() || !user) {
      setActiveSessions([]);
      return;
    }
    try {
      const list = await apiFetch('/api/quoting-sessions');
      setActiveSessions(list);
    } catch {}
  }, []);

  const refreshNotifications = useCallback(async (userId) => {
    if (!userId || !getAuthToken()) return;
    try {
      const list = await apiFetch(`/api/notifications/${userId}`);
      setNotifications(list);
    } catch {}
  }, []);

  const refreshChannels = useCallback(async () => {
    if (!getAuthToken()) {
      setChannels([]);
      mutedChannelIdsRef.current = new Set();
      return [];
    }
    try {
      const list = await apiFetch('/api/channels');
      setChannels(list);
      mutedChannelIdsRef.current = new Set(
        list.filter((c) => c.notify_enabled === false).map((c) => c.id)
      );
      return list;
    } catch {
      return [];
    }
  }, []);

  const toggleChannelNotification = useCallback(async (channelId, nextEnabled) => {
    setChannels((prev) => {
      const updated = prev.map((c) =>
        c.id === channelId ? { ...c, notify_enabled: Boolean(nextEnabled) } : c
      );
      mutedChannelIdsRef.current = new Set(
        updated.filter((c) => c.notify_enabled === false).map((c) => c.id)
      );
      return updated;
    });

    try {
      const res = await apiFetch(`/api/channels/${channelId}/notifications`, {
        method: 'PATCH',
        body: JSON.stringify({ notify_enabled: Boolean(nextEnabled) })
      });
      return res;
    } catch (err) {
      await refreshChannels();
      throw err;
    }
  }, [refreshChannels]);

  // Parse deep link `/parent/quote?resume=<id>` on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resume = params.get('resume');
    if (resume) {
      setResumeSessionId(Number(resume));
    }
  }, []);

  // Restore session if token exists in localStorage
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    apiFetch('/api/auth/me')
      .then((user) => {
        setCurrentUser(user);
        setTokenState(token);
      })
      .catch(() => {
        clearAuthToken();
        setTokenState('');
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthLoading(false);
      });
  }, []);

  // Listen for 401 unauthorized events from apiFetch
  useEffect(() => {
    const onUnauthorized = () => {
      clearAuthToken();
      setTokenState('');
      setCurrentUser(null);
      setUsers([]);
      setNotifications([]);
      setActiveSessions([]);
      setChannels([]);
      mutedChannelIdsRef.current = new Set();
      setSelectedQuizzerId(null);
    };
    window.addEventListener('quizout:unauthorized', onUnauthorized);
    return () => window.removeEventListener('quizout:unauthorized', onUnauthorized);
  }, []);

  // Socket.io connection (only when authenticated with valid token)
  useEffect(() => {
    if (!authToken || !currentUser) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    const socket = io('/', {
      transports: ['websocket', 'polling'],
      auth: { token: authToken }
    });
    socketRef.current = socket;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('session:paused', (payload) => {
      setNotifications((prev) => [payload, ...prev.filter((n) => n.id !== payload.id)]);
      refreshSessions();
      addToast({
        type: 'warning',
        title: payload.title,
        body: payload.body,
        actionLabel: 'Resume Now',
        onAction: () => {
          setResumeSessionId(payload.session_id);
          setActiveTab('quoting');
        },
        duration: 9000
      });
    });

    socket.on('session:resumed', ({ sessionId }) => {
      setNotifications((prev) =>
        prev.map((n) => (n.session_id === sessionId ? { ...n, is_read: 1 } : n))
      );
      refreshSessions();
    });

    socket.on('sessions:changed', () => {
      refreshSessions();
    });

    socket.on('progress:updated', () => {
      setProgressVersion((v) => v + 1);
    });

    socket.on('verses:updated', () => {
      setVersesVersion((v) => v + 1);
    });

    socket.on('team:updated', () => {
      refreshMe();
      refreshUsers();
      refreshChannels();
    });

    socket.on('channels:updated', () => {
      refreshChannels();
    });

    socket.on('data:reloaded', () => {
      refreshMe();
      refreshUsers();
      refreshSessions();
      refreshChannels();
      setProgressVersion((v) => v + 1);
      setVersesVersion((v) => v + 1);
    });

    socket.on('chat:message', (msg) => {
      if (
        currentUserRef.current &&
        msg.sender_id !== currentUserRef.current.id &&
        activeTabRef.current !== 'channels' &&
        !mutedChannelIdsRef.current.has(msg.channel_id)
      ) {
        setUnreadChannels((prev) => ({
          ...prev,
          [msg.channel_id]: (prev[msg.channel_id] || 0) + 1
        }));
      }
    });

    socket.on('chat:notify', (payload) => {
      if (activeTabRef.current === 'channels') return;
      if (mutedChannelIdsRef.current.has(payload?.channel_id)) return;
      const isMentioned = Boolean(payload?.mentioned);
      addToast({
        type: isMentioned ? 'warning' : 'info',
        title: isMentioned
          ? `${payload.message?.sender_name || 'Someone'} mentioned you in ${payload.channel_name}`
          : `${payload.channel_name} • ${payload.message?.sender_name || 'Message'}`,
        body: String(payload.message?.content || '').slice(0, 110),
        actionLabel: 'Open Chat',
        onAction: () => setActiveTab('channels'),
        duration: isMentioned ? 8000 : 6000
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [authToken, currentUser?.id, addToast, refreshSessions, refreshUsers, refreshMe, refreshChannels]);

  // Load scoped users, notifications, channels, and sessions after sign-in
  useEffect(() => {
    if (!currentUser) return;
    refreshUsers();
    refreshNotifications(currentUser.id);
    refreshSessions();
    refreshChannels();

    if (resumeSessionId && ['parent', 'coach'].includes(currentUser.role)) {
      setActiveTab('quoting');
    } else if (currentUser.role === 'quizzer' && activeTab === 'quoting') {
      setActiveTab('dashboard');
    }
  }, [currentUser?.id, refreshUsers, refreshNotifications, refreshSessions]);

  // Keep selectedQuizzerId synced for Quizzer / Multi-Kid Parent / Coach
  useEffect(() => {
    if (!currentUser) {
      setSelectedQuizzerId(null);
      return;
    }
    if (currentUser.role === 'quizzer') {
      setSelectedQuizzerId(currentUser.id);
      return;
    }
    if (currentUser.role === 'parent') {
      const ids = currentUser.linked_quizzer_ids || [];
      if (ids.length > 0) {
        setSelectedQuizzerId((prev) => (prev && ids.includes(prev) ? prev : ids[0]));
      } else {
        setSelectedQuizzerId(null);
      }
      return;
    }
    // Coach
    const firstQuizzer = users.find((u) => u.role === 'quizzer');
    if (firstQuizzer) {
      setSelectedQuizzerId((prev) => prev || firstQuizzer.id);
    }
  }, [currentUser, users]);

  const applyAuthSession = useCallback((data) => {
    setAuthToken(data.token);
    setTokenState(data.token);
    setCurrentUser(data.user);
    setUnreadChannels({});
    setActiveTab('dashboard');
    return data.user;
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    return applyAuthSession(data);
  }, [applyAuthSession]);

  const registerTeam = useCallback(async (payload) => {
    const data = await apiFetch('/api/auth/register-team', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return applyAuthSession(data);
  }, [applyAuthSession]);

  const joinTeam = useCallback(async (payload) => {
    const data = await apiFetch('/api/auth/join-team', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return applyAuthSession(data);
  }, [applyAuthSession]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    clearAuthToken();
    setTokenState('');
    setCurrentUser(null);
    setUsers([]);
    setNotifications([]);
    setActiveSessions([]);
    setUnreadChannels({});
    setSelectedQuizzerId(null);
    setActiveTab('dashboard');
    window.history.replaceState({}, '', '/');
  }, []);

  const markNotificationsRead = useCallback(async (notificationId = null) => {
    if (!currentUser) return;
    await apiFetch(`/api/notifications/${currentUser.id}/read`, {
      method: 'POST',
      body: JSON.stringify({ notificationId })
    });
    setNotifications((prev) =>
      prev.map((n) => (!notificationId || n.id === notificationId ? { ...n, is_read: 1 } : n))
    );
  }, [currentUser]);

  const openQuotingSession = useCallback((sessionId) => {
    setResumeSessionId(sessionId);
    setActiveTab('quoting');
    if (sessionId) {
      window.history.replaceState({}, '', `/parent/quote?resume=${sessionId}`);
    }
  }, []);

  const openStudyForVerse = useCallback((verseId, quizzerId = null) => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setStudyFocusVerseId(Number(verseId));
    setActiveTab('study');
  }, []);

  const openStudyForLevel = useCallback((level, quizzerId = null) => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setStudyLevelPreset({ level: Number(level), quizzerId: quizzerId ? Number(quizzerId) : null });
    setActiveTab('study');
  }, []);

  const clearStudyLevelPreset = useCallback(() => {
    setStudyLevelPreset(null);
  }, []);

  const openStudyForChapter = useCallback((chapter, quizzerId = null, subTab = 'memorize') => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setStudyChapterPreset({
      chapter: Number(chapter),
      quizzerId: quizzerId ? Number(quizzerId) : null,
      subTab: subTab || 'memorize'
    });
    setActiveTab('study');
  }, []);

  const clearStudyChapterPreset = useCallback(() => {
    setStudyChapterPreset(null);
  }, []);

  const openMockQuizWithQuestionSet = useCallback((setId) => {
    setMockQuizQuestionSetId(Number(setId));
    setActiveTab('mockquiz');
  }, []);

  const clearMockQuizQuestionSetId = useCallback(() => {
    setMockQuizQuestionSetId(null);
  }, []);

  const clearReviewLaunchPreset = useCallback(() => {
    setReviewLaunchPreset(null);
  }, []);

  const launchReviewWithQuoting = useCallback((filter = 'review', quizzerId = null, level = 'all') => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setReviewLaunchPreset({
      target: 'quoting',
      filter,
      quizzerId: quizzerId ? Number(quizzerId) : null,
      level: level !== undefined && level !== null ? String(level) : 'all'
    });
    setActiveTab('quoting');
  }, []);

  const launchReviewWithGames = useCallback((filter = 'review', quizzerId = null) => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setReviewLaunchPreset({ target: 'games', filter, quizzerId: quizzerId ? Number(quizzerId) : null });
    setActiveTab('games');
  }, []);

  const launchAssignedGame = useCallback((task, quizzerId = null) => {
    if (quizzerId) setSelectedQuizzerId(Number(quizzerId));
    setReviewLaunchPreset({
      target: 'games',
      gameType: task.game_type,
      filter: task.scope?.scope || 'all',
      chapters: Array.isArray(task.scope?.chapters) ? task.scope.chapters.map(Number).filter(Boolean) : [],
      levels: Array.isArray(task.scope?.levels) ? task.scope.levels.map(Number).filter(Boolean) : [],
      assignedTaskId: task.id || null,
      assignedTaskTitle: task.title || null,
      quizzerId: quizzerId ? Number(quizzerId) : null
    });
    setActiveTab('games');
  }, []);

  const clearChannelUnread = useCallback((channelId) => {
    setUnreadChannels((prev) => {
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
  }, []);

  const totalUnreadChat = Object.values(unreadChannels).reduce((a, b) => a + b, 0);
  const unreadNotifCount = notifications.filter((n) => !n.is_read).length;

  const linkedQuizzers = currentUser?.linked_quizzers || [];
  const activeDivisions = currentUser?.team?.active_divisions || ['Beginner', 'Junior', 'Intermediate', 'Experienced'];

  return (
    <AppContext.Provider
      value={{
        users,
        currentUser,
        authLoading,
        login,
        registerTeam,
        joinTeam,
        logout,
        refreshMe,
        refreshUsers,
        activeTab,
        setActiveTab,
        resumeSessionId,
        setResumeSessionId,
        openQuotingSession,
        studyFocusVerseId,
        setStudyFocusVerseId,
        openStudyForVerse,
        studyLevelPreset,
        openStudyForLevel,
        clearStudyLevelPreset,
        studyChapterPreset,
        openStudyForChapter,
        clearStudyChapterPreset,
        mockQuizQuestionSetId,
        openMockQuizWithQuestionSet,
        clearMockQuizQuestionSetId,
        reviewLaunchPreset,
        clearReviewLaunchPreset,
        launchReviewWithQuoting,
        launchReviewWithGames,
        launchAssignedGame,
        socket: socketRef.current,
        socketConnected,
        notifications,
        unreadNotifCount,
        markNotificationsRead,
        activeSessions,
        refreshSessions,
        toasts,
        addToast,
        dismissToast,
        channels,
        refreshChannels,
        toggleChannelNotification,
        unreadChannels,
        totalUnreadChat,
        clearChannelUnread,
        progressVersion,
        versesVersion,
        linkedQuizzers,
        selectedQuizzerId,
        setSelectedQuizzerId,
        defaultQuizzerId: selectedQuizzerId,
        activeDivisions
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
