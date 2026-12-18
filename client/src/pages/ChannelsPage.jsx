import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Hash, Pin, Send, Trash2, Shield, Plus, Pencil, X, Users, Bell, BellOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime } from '../utils/api';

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
    clearChannelUnread(activeChannelId);
    apiFetch(`/api/channels/${activeChannelId}/messages`).then((msgs) => {
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    });
  }, [activeChannelId, clearChannelUnread]);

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

  const handleSend = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !activeChannelId) return;
    const content = draft.trim();
    setDraft('');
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

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const pinnedMessages = messages.filter((m) => m.is_pinned);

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
                  <span>{pm.content}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-10">
              No messages in this channel yet. Say hello!
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`group rounded-xl p-3 border transition ${
                  m.is_pinned
                    ? 'bg-amber-500/10 border-amber-500/30'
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
                    {m.is_pinned ? (
                      <span className="text-[10px] text-amber-400 font-bold flex items-center gap-0.5">
                        <Pin className="w-3 h-3" /> Pinned
                      </span>
                    ) : null}
                  </div>

                  {currentUser.role === 'coach' && (
                    <div className="flex items-center gap-1 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition">
                      <button
                        onClick={() => handlePin(m.id)}
                        className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-300"
                        title={m.is_pinned ? 'Unpin' : 'Pin announcement'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(m.id)}
                        className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-400"
                        title="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-sm text-slate-200 mt-1.5 whitespace-pre-wrap leading-relaxed">
                  {m.content}
                </p>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="p-3 border-t border-slate-800 bg-[#0f172a] flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message ${activeChannel?.name || 'channel'}...`}
            className="flex-1 bg-[#0b0f19] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold text-xs inline-flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" /> Send
          </button>
        </form>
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
