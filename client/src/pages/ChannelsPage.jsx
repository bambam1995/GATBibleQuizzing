import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  Hash,
  Pin,
  Send,
  Trash2,
  Shield,
  Plus,
  Pencil,
  Check,
  X,
  Users,
  Bell,
  BellOff,
  Smile,
  SmilePlus,
  AtSign
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime } from '../utils/api';

const QUICK_REACTIONS = ['👍', '❤️', '🙌', '🙏', '🔥', '😂', '🎉', '👏'];

const EMOJI_CATEGORIES = [
  {
    id: 'encouragement',
    label: 'Encourage',
    emojis: ['👍', '❤️', '🙌', '🙏', '🔥', '🎉', '👏', '💯', '⭐', '🏆', '💪', '🤝', '✨', '🫡']
  },
  {
    id: 'faces',
    label: 'Faces',
    emojis: ['😊', '😂', '🥹', '😍', '🤩', '😅', '😮', '😢', '🤔', '😎', '🥳', '😌', '😭', '😇']
  },
  {
    id: 'quiz',
    label: 'Quiz & Team',
    emojis: ['📖', '⛪', '🕊️', '⚡', '🎯', '✅', '⏰', '📅', '🚗', '🍕', '🥤', '🍪', '🏠', '📣']
  }
];

const ROLE_MENTIONS = [
  {
    token: '@coaches',
    role: 'coach',
    label: 'Coaches',
    desc: 'Tag all coaches in this channel',
    chipClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
  },
  {
    token: '@parents',
    role: 'parent',
    label: 'Parents',
    desc: 'Tag all parents in this channel',
    chipClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
  },
  {
    token: '@quizzers',
    role: 'quizzer',
    label: 'Quizzers',
    desc: 'Tag all quizzers in this channel',
    chipClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
  },
  {
    token: '@everyone',
    role: 'everyone',
    label: 'Everyone',
    desc: 'Tag everyone in this channel',
    chipClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40'
  }
];

const MENTION_TOKEN_CLASS = {
  coach: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/45',
  coaches: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/45',
  parent: 'bg-amber-500/20 text-amber-200 border-amber-500/45',
  parents: 'bg-amber-500/20 text-amber-200 border-amber-500/45',
  quizzer: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
  quizzers: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
  everyone: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/45',
  all: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/45'
};

function renderMessageContent(text) {
  const source = String(text || '');
  const regex = /(^|[\s(])(@(?:coaches|coach|parents|parent|quizzers|quizzer|everyone|all))\b/gi;
  const parts = [];
  let lastIndex = 0;
  let match;
  let keyIdx = 0;

  while ((match = regex.exec(source)) !== null) {
    const prefix = match[1] || '';
    const token = match[2];
    const matchStart = match.index;
    const tokenStart = matchStart + prefix.length;

    if (tokenStart > lastIndex) {
      parts.push(source.slice(lastIndex, tokenStart));
    }

    const key = token.slice(1).toLowerCase();
    const chipClass = MENTION_TOKEN_CLASS[key] || MENTION_TOKEN_CLASS.everyone;
    parts.push(
      <span
        key={`m-${keyIdx++}`}
        className={`inline-flex items-center px-1.5 py-0.2 rounded-md border text-xs font-bold mx-0.5 ${chipClass}`}
      >
        {token}
      </span>
    );
    lastIndex = tokenStart + token.length;
  }

  if (lastIndex < source.length) {
    parts.push(source.slice(lastIndex));
  }
  return parts.length > 0 ? parts : source;
}

function isMessageMentioningMe(content, userRole, allowedRoles = []) {
  if (!userRole || (allowedRoles.length > 0 && !allowedRoles.includes(userRole))) {
    return false;
  }
  const source = String(content || '');
  const regex = /(?:^|[\s(])@(coaches|coach|parents|parent|quizzers|quizzer|everyone|all)\b/gi;
  let match;
  while ((match = regex.exec(source)) !== null) {
    const token = match[1].toLowerCase();
    if (token === 'everyone' || token === 'all') return true;
    if (userRole === 'coach' && (token === 'coach' || token === 'coaches')) return true;
    if (userRole === 'parent' && (token === 'parent' || token === 'parents')) return true;
    if (userRole === 'quizzer' && (token === 'quizzer' || token === 'quizzers')) return true;
  }
  return false;
}

const ROLE_BADGE = {
  coach: 'bg-indigo-500/25 text-indigo-300 border-indigo-500/40',
  parent: 'bg-amber-500/25 text-amber-300 border-amber-500/40',
  quizzer: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
};

const ROLE_LABELS = {
  coach: 'Coaches',
  parent: 'Parents',
  quizzer: 'Quizzers'
};

const AUDIENCE_PRESETS = [
  { id: 'everyone', label: 'Everyone (All Team + Parents)', roles: ['coach', 'parent', 'quizzer'] },
  { id: 'parents', label: 'Parents & Coaches', roles: ['coach', 'parent'] },
  { id: 'quizzers', label: 'Quizzers & Coaches', roles: ['coach', 'quizzer'] },
  { id: 'coaches', label: 'Coaches Only', roles: ['coach'] }
];

export default function ChannelsPage() {
  const {
    currentUser,
    realUser,
    socket,
    channels,
    refreshChannels,
    toggleChannelNotification,
    unreadChannels,
    clearChannelUnread,
    addToast
  } = useApp();
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef(null);
  const composerRef = useRef(null);
  const composerContainerRef = useRef(null);
  const messageAreaRef = useRef(null);

  // Emoji picker, reaction picker & @ mention state
  const [showComposerEmojis, setShowComposerEmojis] = useState(false);
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null);
  const [expandedReactionPicker, setExpandedReactionPicker] = useState(false);
  const [reactionEmojiCatIdx, setReactionEmojiCatIdx] = useState(0);
  const [mentionQuery, setMentionQuery] = useState(null); // null | { start, end, query }
  const [mentionActiveIdx, setMentionActiveIdx] = useState(0);

  // Inline message edit state
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const myUserId = Number(realUser?.id || currentUser.id);

  // Create / Edit Channel Modal State (Coach Only)
  const [channelModal, setChannelModal] = useState(null); // null | { mode: 'create' | 'edit', id?: number, name: string, description: string, allowed_roles: string[] }
  const [channelBusy, setChannelBusy] = useState(false);
  const [channelError, setChannelError] = useState('');

  const loadChannels = useCallback(async () => {
    await refreshChannels();
  }, [refreshChannels]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (channels.length > 0 && !channels.some((c) => c.id === activeChannelId)) {
      setActiveChannelId(channels[0].id);
    }
  }, [channels, activeChannelId]);

  useEffect(() => {
    if (!activeChannelId) return;
    setShowComposerEmojis(false);
    setReactionPickerMsgId(null);
    setExpandedReactionPicker(false);
    setMentionQuery(null);
    setEditingMsgId(null);
    setEditDraft('');
    clearChannelUnread(activeChannelId);
    apiFetch(`/api/channels/${activeChannelId}/messages`).then((msgs) => {
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    });
  }, [activeChannelId, clearChannelUnread]);

  useEffect(() => {
    const onDocPointerDown = (e) => {
      if (
        composerContainerRef.current &&
        !composerContainerRef.current.contains(e.target)
      ) {
        setShowComposerEmojis(false);
        setMentionQuery(null);
      }
      if (
        messageAreaRef.current &&
        !e.target.closest('[data-reaction-popover]')
      ) {
        setReactionPickerMsgId(null);
        setExpandedReactionPicker(false);
      }
    };
    const onDocKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowComposerEmojis(false);
        setReactionPickerMsgId(null);
        setExpandedReactionPicker(false);
        setMentionQuery(null);
        setEditingMsgId(null);
        setEditDraft('');
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onNew = (msg) => {
      if (msg.channel_id === activeChannelId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
    };
    const onUpdated = (msg) => {
      if (msg.channel_id === activeChannelId) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
      }
    };
    const onDeleted = ({ id, channel_id }) => {
      if (channel_id === activeChannelId) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
      }
    };
    const onChannelsUpdated = () => {
      loadChannels();
    };

    socket.on('chat:message', onNew);
    socket.on('chat:updated', onUpdated);
    socket.on('chat:deleted', onDeleted);
    socket.on('channels:updated', onChannelsUpdated);
    return () => {
      socket.off('chat:message', onNew);
      socket.off('chat:updated', onUpdated);
      socket.off('chat:deleted', onDeleted);
      socket.off('channels:updated', onChannelsUpdated);
    };
  }, [socket, activeChannelId, loadChannels]);

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const pinnedMessages = messages.filter((m) => m.is_pinned);

  const availableMentions = useMemo(() => {
    const allowed = activeChannel?.allowed_roles?.length
      ? activeChannel.allowed_roles
      : ['coach', 'parent', 'quizzer'];
    const items = ROLE_MENTIONS.filter((m) => m.role !== 'everyone' && allowed.includes(m.role));
    if (allowed.length > 1) {
      const everyoneItem = ROLE_MENTIONS.find((m) => m.role === 'everyone');
      if (everyoneItem) items.push(everyoneItem);
    }
    return items;
  }, [activeChannel]);

  const filteredMentions = useMemo(() => {
    if (!mentionQuery) return [];
    const q = mentionQuery.query.toLowerCase();
    return availableMentions.filter(
      (m) =>
        !q ||
        m.token.toLowerCase().includes(`@${q}`) ||
        m.label.toLowerCase().includes(q)
    );
  }, [mentionQuery, availableMentions]);

  const detectMentionAtCursor = (value, cursorPos) => {
    const pos = typeof cursorPos === 'number' ? cursorPos : value.length;
    const before = value.slice(0, pos);
    const match = before.match(/(?:^|[\s(])@([a-z]*)$/i);
    if (!match) {
      setMentionQuery(null);
      return;
    }
    const query = match[1] || '';
    const atStart = pos - query.length - 1;
    setMentionQuery({ start: atStart, end: pos, query });
    setMentionActiveIdx(0);
  };

  const insertMentionToken = (token) => {
    const el = composerRef.current;
    const text = draft;
    let nextValue;
    let nextCursor;

    if (mentionQuery) {
      const before = text.slice(0, mentionQuery.start);
      const after = text.slice(mentionQuery.end);
      const spacer = after.startsWith(' ') ? '' : ' ';
      nextValue = `${before}${token}${spacer}${after}`;
      nextCursor = before.length + token.length + 1;
    } else {
      const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
      const before = text.slice(0, pos);
      const after = text.slice(pos);
      const needsLead = before.length > 0 && !/[\s(]$/.test(before) ? ' ' : '';
      const spacer = after.startsWith(' ') ? '' : ' ';
      nextValue = `${before}${needsLead}${token}${spacer}${after}`;
      nextCursor = before.length + needsLead.length + token.length + 1;
    }

    setDraft(nextValue);
    setMentionQuery(null);
    setMentionActiveIdx(0);
    setTimeout(() => {
      if (composerRef.current) {
        composerRef.current.focus();
        composerRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    }, 0);
  };

  const insertEmojiIntoDraft = (emoji) => {
    const el = composerRef.current;
    const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : draft.length;
    const endPos = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : pos;
    const nextValue = `${draft.slice(0, pos)}${emoji}${draft.slice(endPos)}`;
    const nextCursor = pos + emoji.length;
    setDraft(nextValue);
    setTimeout(() => {
      if (composerRef.current) {
        composerRef.current.focus();
        composerRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    }, 0);
  };

  const handleTriggerMentionButton = () => {
    setShowComposerEmojis(false);
    if (mentionQuery) {
      setMentionQuery(null);
      return;
    }
    const el = composerRef.current;
    const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : draft.length;
    const before = draft.slice(0, pos);
    const after = draft.slice(pos);
    const needsLead = before.length > 0 && !/[\s(]$/.test(before) ? ' ' : '';
    const nextValue = `${before}${needsLead}@${after}`;
    const nextCursor = before.length + needsLead.length + 1;
    setDraft(nextValue);
    setMentionQuery({ start: nextCursor - 1, end: nextCursor, query: '' });
    setMentionActiveIdx(0);
    setTimeout(() => {
      if (composerRef.current) {
        composerRef.current.focus();
        composerRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    }, 0);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !activeChannelId) return;
    const content = draft.trim();
    setDraft('');
    setShowComposerEmojis(false);
    setMentionQuery(null);
    await apiFetch(`/api/channels/${activeChannelId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        sender_id: currentUser.id,
        sender_name: currentUser.name,
        sender_role: currentUser.role,
        content
      })
    });
  };

  const handlePin = async (id) => {
    await apiFetch(`/api/messages/${id}/pin`, { method: 'PATCH' });
  };

  const handleDelete = async (id) => {
    await apiFetch(`/api/messages/${id}`, { method: 'DELETE' });
  };

  const startEditingMessage = (m) => {
    setEditingMsgId(m.id);
    setEditDraft(m.content || '');
    setReactionPickerMsgId(null);
    setExpandedReactionPicker(false);
  };

  const cancelEditingMessage = () => {
    setEditingMsgId(null);
    setEditDraft('');
  };

  const handleSaveEdit = async (msgId) => {
    const trimmed = editDraft.trim();
    if (!trimmed) {
      addToast({ type: 'error', title: 'Empty Message', body: 'Message content cannot be empty.' });
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await apiFetch(`/api/messages/${msgId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: trimmed })
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingMsgId(null);
      setEditDraft('');
    } catch (err) {
      addToast({ type: 'error', title: 'Edit Failed', body: err.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleReaction = async (messageId, emoji) => {
    setReactionPickerMsgId(null);
    setExpandedReactionPicker(false);
    try {
      const res = await apiFetch(`/api/messages/${messageId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji })
      });
      if (res?.message) {
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Reaction Failed', body: err.message });
    }
  };

  const openCreateModal = () => {
    setChannelError('');
    setChannelModal({
      mode: 'create',
      name: '',
      description: '',
      allowed_roles: ['coach', 'parent', 'quizzer']
    });
  };

  const openEditModal = (ch) => {
    setChannelError('');
    setChannelModal({
      mode: 'edit',
      id: ch.id,
      name: ch.name.replace(/^#/, ''),
      description: ch.description || '',
      allowed_roles: ch.allowed_roles?.length ? ch.allowed_roles : ['coach']
    });
  };

  const toggleModalRole = (role) => {
    if (role === 'coach') return;
    setChannelModal((prev) => {
      const exists = prev.allowed_roles.includes(role);
      const next = exists
        ? prev.allowed_roles.filter((r) => r !== role)
        : [...prev.allowed_roles, role];
      return { ...prev, allowed_roles: next };
    });
  };

  const handleSaveChannel = async (e) => {
    e.preventDefault();
    if (!channelModal?.name.trim()) {
      setChannelError('Enter a channel name.');
      return;
    }
    setChannelError('');
    setChannelBusy(true);
    try {
      if (channelModal.mode === 'create') {
        const created = await apiFetch('/api/channels', {
          method: 'POST',
          body: JSON.stringify({
            name: channelModal.name.trim(),
            description: channelModal.description.trim(),
            allowed_roles: channelModal.allowed_roles
          })
        });
        await loadChannels();
        setActiveChannelId(created.id);
        addToast({
          type: 'success',
          title: 'Channel Created',
          body: `${created.name} is now live for selected roles.`
        });
      } else {
        const updated = await apiFetch(`/api/channels/${channelModal.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: channelModal.name.trim(),
            description: channelModal.description.trim(),
            allowed_roles: channelModal.allowed_roles
          })
        });
        await loadChannels();
        addToast({
          type: 'success',
          title: 'Channel Updated',
          body: `${updated.name} settings saved.`
        });
      }
      setChannelModal(null);
    } catch (err) {
      setChannelError(err.message);
    } finally {
      setChannelBusy(false);
    }
  };

  const handleDeleteChannel = async (ch) => {
    if (channels.length <= 1) return;
    if (!window.confirm(`Delete channel ${ch.name} and all its messages?`)) return;
    try {
      await apiFetch(`/api/channels/${ch.id}`, { method: 'DELETE' });
      const remaining = channels.filter((c) => c.id !== ch.id);
      if (remaining.length > 0) setActiveChannelId(remaining[0].id);
      await loadChannels();
      addToast({ type: 'info', title: 'Channel Deleted', body: `Removed ${ch.name}.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const handleToggleNotif = async (ch) => {
    const nextEnabled = ch.notify_enabled === false;
    try {
      await toggleChannelNotification(ch.id, nextEnabled);
      addToast({
        type: 'info',
        title: `${ch.name} Alerts ${nextEnabled ? 'On' : 'Muted'}`,
        body: nextEnabled
          ? 'You will receive alerts and unread badges for new messages here.'
          : 'Muted — you can still read this channel anytime without notifications.',
        duration: 3000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 h-[calc(100vh-9.5rem)] md:h-[calc(100vh-6.5rem)]">
      {/* Channel List */}
      <div className="md:col-span-1 rounded-2xl bg-[#111827] border border-slate-800 p-3 flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto shrink-0">
        <div className="hidden md:flex items-center justify-between px-2 py-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Team Channels
          </span>
          {currentUser.role === 'coach' && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold"
              title="Create new channel"
            >
              <Plus className="w-3 h-3" /> New
            </button>
          )}
        </div>

        {currentUser.role === 'coach' && (
          <button
            type="button"
            onClick={openCreateModal}
            className="md:hidden inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> New Channel
          </button>
        )}

        {channels.map((ch) => {
          const active = ch.id === activeChannelId;
          const unread = unreadChannels[ch.id] || 0;
          return (
            <button
              key={ch.id}
              onClick={() => setActiveChannelId(ch.id)}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap md:whitespace-normal text-left shrink-0 md:shrink ${
                active
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Hash className="w-3.5 h-3.5 shrink-0" />
                {ch.name.replace(/^#/, '')}
              </span>
              <span className="flex items-center gap-1 shrink-0">
                {ch.notify_enabled === false && (
                  <BellOff className="w-3 h-3 text-slate-500" title="Notifications muted" />
                )}
                {unread > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">
                    {unread}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Chat Thread */}
      <div className="md:col-span-3 rounded-2xl bg-[#111827] border border-slate-800 flex flex-col overflow-hidden">
        {activeChannel && (
          <div className="px-4 py-3 border-b border-slate-800 bg-[#0f172a] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-sm text-white">{activeChannel.name}</span>
                <div className="flex flex-wrap items-center gap-1">
                  {(activeChannel.allowed_roles || []).map((r) => (
                    <span
                      key={r}
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        ROLE_BADGE[r] || ROLE_BADGE.quizzer
                      }`}
                    >
                      {ROLE_LABELS[r] || r}
                    </span>
                  ))}
                </div>
              </div>
              {activeChannel.description && (
                <div className="text-[11px] text-slate-400 mt-0.5">{activeChannel.description}</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleToggleNotif(activeChannel)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                  activeChannel.notify_enabled !== false
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
                title={
                  activeChannel.notify_enabled !== false
                    ? 'Click to mute notifications for this channel'
                    : 'Click to turn on notifications for this channel'
                }
              >
                {activeChannel.notify_enabled !== false ? (
                  <>
                    <Bell className="w-3.5 h-3.5" /> Alerts On
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5" /> Muted
                  </>
                )}
              </button>

              {currentUser.role === 'coach' && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditModal(activeChannel)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                    title="Edit channel & audience"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  {channels.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteChannel(activeChannel)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700"
                      title="Delete channel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    <Shield className="w-3 h-3" /> Moderator
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Pinned Announcements Strip */}
        {pinnedMessages.length > 0 && (
          <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/25 space-y-1">
            {pinnedMessages.map((pm) => (
              <div key={pm.id} className="flex items-start gap-2 text-xs text-amber-200">
                <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold mr-1.5">{pm.sender_name}:</span>
                  <span>{renderMessageContent(pm.content)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div ref={messageAreaRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-10">
              No messages in this channel yet. Say hello!
            </div>
          ) : (
            messages.map((m) => {
              const mentionsMe = isMessageMentioningMe(
                m.content,
                currentUser.role,
                activeChannel?.allowed_roles
              );
              const reactions = m.reactions || [];
              const pickerOpen = reactionPickerMsgId === m.id;

              return (
                <div
                  key={m.id}
                  className={`group relative rounded-xl p-3 border transition ${
                    m.is_pinned
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : mentionsMe
                      ? 'bg-indigo-500/[0.08] border-indigo-500/35'
                      : 'bg-slate-900/70 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-white">{m.sender_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          ROLE_BADGE[m.sender_role] || ROLE_BADGE.quizzer
                        }`}
                      >
                        {m.sender_role}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {formatRelativeTime(m.created_at)}
                      </span>
                      {m.edited_at && (
                        <span
                          className="text-[10px] text-slate-500 italic"
                          title={`Edited ${formatRelativeTime(m.edited_at)}`}
                        >
                          (edited)
                        </span>
                      )}
                      {m.is_pinned ? (
                        <span className="text-[10px] text-amber-400 font-bold flex items-center gap-0.5">
                          <Pin className="w-3 h-3" /> Pinned
                        </span>
                      ) : null}
                      {mentionsMe && (
                        <span className="text-[10px] text-indigo-300 bg-indigo-500/20 border border-indigo-500/35 px-1.5 py-0.5 rounded-full font-bold">
                          @Mentioned
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition">
                      <div className="relative" data-reaction-popover>
                        <button
                          type="button"
                          onClick={() => {
                            setReactionPickerMsgId((prev) => (prev === m.id ? null : m.id));
                            setExpandedReactionPicker(false);
                          }}
                          className={`p-1 rounded-lg hover:bg-slate-800 transition ${
                            pickerOpen ? 'bg-slate-800 text-indigo-300' : 'text-slate-400 hover:text-indigo-300'
                          }`}
                          title="Add reaction"
                        >
                          <SmilePlus className="w-3.5 h-3.5" />
                        </button>

                        {pickerOpen && (
                          <div
                            data-reaction-popover
                            className="absolute right-0 top-7 z-30 bg-[#0f172a] border border-slate-700 rounded-xl shadow-2xl p-1.5 min-w-[235px]"
                          >
                            <div className="flex items-center gap-1">
                              {QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => handleToggleReaction(m.id, emoji)}
                                  className="w-7 h-7 rounded-lg hover:bg-slate-800 flex items-center justify-center text-base transition active:scale-90"
                                >
                                  {emoji}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setExpandedReactionPicker((v) => !v)}
                                className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs font-bold"
                                title="More emojis"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {expandedReactionPicker && (
                              <div className="mt-2 pt-2 border-t border-slate-800 w-64">
                                <div className="flex items-center gap-1 mb-1.5">
                                  {EMOJI_CATEGORIES.map((cat, idx) => (
                                    <button
                                      key={cat.id}
                                      type="button"
                                      onClick={() => setReactionEmojiCatIdx(idx)}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition ${
                                        reactionEmojiCatIdx === idx
                                          ? 'bg-indigo-600 text-white'
                                          : 'text-slate-400 hover:bg-slate-800'
                                      }`}
                                    >
                                      {cat.label}
                                    </button>
                                  ))}
                                </div>
                                <div className="grid grid-cols-7 gap-1">
                                  {EMOJI_CATEGORIES[reactionEmojiCatIdx].emojis.map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleToggleReaction(m.id, emoji)}
                                      className="h-7 rounded-lg hover:bg-slate-800 flex items-center justify-center text-base transition active:scale-90"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {Number(m.sender_id) === myUserId && editingMsgId !== m.id && (
                        <button
                          type="button"
                          onClick={() => startEditingMessage(m)}
                          className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-sky-300"
                          title="Edit message"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {currentUser.role === 'coach' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePin(m.id)}
                            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-300"
                            title={m.is_pinned ? 'Unpin' : 'Pin announcement'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m.id)}
                            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-400"
                            title="Delete message"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {editingMsgId === m.id ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSaveEdit(m.id);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEditingMessage();
                          }
                        }}
                        rows={Math.min(6, Math.max(2, editDraft.split('\n').length))}
                        autoFocus
                        disabled={savingEdit}
                        className="w-full bg-[#0b0f19] border border-indigo-500/60 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-400 resize-y"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleSaveEdit(m.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-bold text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> {savingEdit ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={cancelEditingMessage}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <span className="hidden sm:inline text-[10px] text-slate-500">
                          Enter to save • Shift+Enter for new line • Esc to cancel
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-200 mt-1.5 whitespace-pre-wrap leading-relaxed">
                      {renderMessageContent(m.content)}
                    </p>
                  )}

                  {reactions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {reactions.map((r) => {
                        const iReacted = r.user_ids.includes(currentUser.id);
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => handleToggleReaction(m.id, r.emoji)}
                            title={r.user_names.join(', ')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border transition active:scale-95 ${
                              iReacted
                                ? 'bg-indigo-600/25 border-indigo-500/60 text-indigo-200'
                                : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="text-[11px]">{r.count}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        data-reaction-popover
                        onClick={() => {
                          setReactionPickerMsgId((prev) => (prev === m.id ? null : m.id));
                          setExpandedReactionPicker(false);
                        }}
                        className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-800/60 hover:bg-slate-800 border border-slate-700/80 text-slate-400 hover:text-slate-200 transition"
                        title="Add reaction"
                      >
                        <SmilePlus className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div ref={composerContainerRef} className="relative border-t border-slate-800 bg-[#0f172a]">
          {/* @ Role Mention Autocomplete Popover */}
          {mentionQuery && filteredMentions.length > 0 && (
            <div className="absolute left-3 right-3 sm:right-auto sm:w-80 bottom-full mb-2 z-30 bg-[#111827] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-3 py-1.5 border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Tag a Role</span>
                <span className="text-slate-500">Tap or Enter</span>
              </div>
              <div className="p-1.5 space-y-0.5">
                {filteredMentions.map((item, idx) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => insertMentionToken(item.token)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition ${
                      idx === mentionActiveIdx
                        ? 'bg-indigo-600/25 border border-indigo-500/40'
                        : 'hover:bg-slate-800/80 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold border ${item.chipClass}`}
                      >
                        {item.token}
                      </span>
                      <span className="text-xs font-semibold text-white">{item.label}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 truncate">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Composer Emoji Picker Popover */}
          {showComposerEmojis && (
            <div className="absolute left-3 bottom-full mb-2 z-30 bg-[#111827] border border-slate-700 rounded-2xl shadow-2xl p-3 w-72 sm:w-80">
              <div className="flex items-center justify-between gap-1 mb-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-1">
                  {EMOJI_CATEGORIES.map((cat, idx) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setEmojiCategoryIdx(idx)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        emojiCategoryIdx === idx
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowComposerEmojis(false)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {EMOJI_CATEGORIES[emojiCategoryIdx].emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => insertEmojiIntoDraft(emoji)}
                    className="h-9 rounded-lg hover:bg-slate-800 flex items-center justify-center text-xl transition active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleSend} className="p-3 flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleTriggerMentionButton}
              className={`p-2.5 rounded-xl border transition shrink-0 ${
                mentionQuery
                  ? 'bg-indigo-600/25 border-indigo-500/50 text-indigo-300'
                  : 'bg-[#0b0f19] border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'
              }`}
              title="Mention @coaches, @parents, @quizzers"
            >
              <AtSign className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMentionQuery(null);
                setShowComposerEmojis((v) => !v);
              }}
              className={`p-2.5 rounded-xl border transition shrink-0 ${
                showComposerEmojis
                  ? 'bg-indigo-600/25 border-indigo-500/50 text-indigo-300'
                  : 'bg-[#0b0f19] border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'
              }`}
              title="Insert emoji"
            >
              <Smile className="w-4 h-4" />
            </button>
            <input
              ref={composerRef}
              type="text"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                detectMentionAtCursor(e.target.value, e.target.selectionStart);
              }}
              onClick={(e) => detectMentionAtCursor(e.target.value, e.target.selectionStart)}
              onKeyUp={(e) => {
                if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
                  detectMentionAtCursor(e.target.value, e.target.selectionStart);
                }
              }}
              onKeyDown={(e) => {
                if (mentionQuery && filteredMentions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setMentionActiveIdx((i) => (i + 1) % filteredMentions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setMentionActiveIdx((i) => (i - 1 + filteredMentions.length) % filteredMentions.length);
                    return;
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    insertMentionToken(filteredMentions[mentionActiveIdx]?.token || filteredMentions[0].token);
                    return;
                  }
                }
              }}
              placeholder={`Message ${activeChannel?.name || 'channel'}... (type @ to tag roles)`}
              className="flex-1 min-w-0 bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-4 h-4" /> <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>

      {/* Create / Edit Channel Modal (Coach Only) */}
      {channelModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveChannel}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hash className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-white">
                  {channelModal.mode === 'create' ? 'Create Team Channel' : 'Edit Channel'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChannelModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Channel Name</label>
                <div className="relative">
                  <Hash className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={channelModal.name}
                    onChange={(e) => setChannelModal((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., beginner-parents or practice-updates"
                    className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl pl-9 pr-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Description</label>
                <input
                  type="text"
                  value={channelModal.description}
                  onChange={(e) => setChannelModal((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional topic or purpose for this channel"
                  className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  <Users className="w-3.5 h-3.5 text-indigo-400" /> Who Can Access This Channel
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {AUDIENCE_PRESETS.map((preset) => {
                    const active =
                      preset.roles.length === channelModal.allowed_roles.length &&
                      preset.roles.every((r) => channelModal.allowed_roles.includes(r));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setChannelModal((p) => ({ ...p, allowed_roles: preset.roles }))}
                        className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold text-left transition ${
                          active
                            ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                            : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                    <input type="checkbox" checked disabled className="rounded bg-slate-800 border-slate-600" />
                    Coaches (always included)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={channelModal.allowed_roles.includes('parent')}
                      onChange={() => toggleModalRole('parent')}
                      className="rounded bg-slate-800 border-slate-600 text-amber-500"
                    />
                    Parents
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={channelModal.allowed_roles.includes('quizzer')}
                      onChange={() => toggleModalRole('quizzer')}
                      className="rounded bg-slate-800 border-slate-600 text-emerald-500"
                    />
                    Quizzers
                  </label>
                </div>
              </div>

              {channelError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                  {channelError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end gap-2 bg-[#0f172a]">
              <button
                type="button"
                onClick={() => setChannelModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={channelBusy || !channelModal.name.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                {channelBusy
                  ? 'Saving...'
                  : channelModal.mode === 'create'
                  ? 'Create Channel'
                  : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
