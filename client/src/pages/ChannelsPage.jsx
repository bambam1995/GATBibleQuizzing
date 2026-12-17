import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Hash, Pin, Send, Trash2, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatRelativeTime } from '../utils/api';

const ROLE_BADGE = {
  coach: 'bg-indigo-500/25 text-indigo-300 border-indigo-500/40',
  parent: 'bg-amber-500/25 text-amber-300 border-amber-500/40',
  quizzer: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
};

export default function ChannelsPage() {
  const { currentUser, socket, unreadChannels, clearChannelUnread } = useApp();
  const [channels, setChannels] = useState([]);
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef(null);

  const loadChannels = useCallback(async () => {
    const list = await apiFetch(`/api/channels?role=${currentUser.role}`);
    setChannels(list);
    if (list.length > 0 && !list.some((c) => c.id === activeChannelId)) {
      setActiveChannelId(list[0].id);
    }
  }, [currentUser.role, activeChannelId]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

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

    socket.on('chat:message', onNew);
    socket.on('chat:updated', onUpdated);
    socket.on('chat:deleted', onDeleted);
    return () => {
      socket.off('chat:message', onNew);
      socket.off('chat:updated', onUpdated);
      socket.off('chat:deleted', onDeleted);
    };
  }, [socket, activeChannelId]);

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

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const pinnedMessages = messages.filter((m) => m.is_pinned);

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 h-[calc(100vh-9.5rem)] md:h-[calc(100vh-6.5rem)]">
      {/* Channel List */}
      <div className="md:col-span-1 rounded-2xl bg-[#111827] border border-slate-800 p-3 flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto shrink-0">
        <div className="hidden md:block text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2 py-1">
          Team Channels
        </div>
        {channels.map((ch) => {
          const active = ch.id === activeChannelId;
          const unread = unreadChannels[ch.id] || 0;
          return (
            <button
              key={ch.id}
              onClick={() => setActiveChannelId(ch.id)}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap md:whitespace-normal text-left ${
                active
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Hash className="w-3.5 h-3.5 shrink-0" />
                {ch.name.replace(/^#/, '')}
              </span>
              {unread > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">
                  {unread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Chat Thread */}
      <div className="md:col-span-3 rounded-2xl bg-[#111827] border border-slate-800 flex flex-col overflow-hidden">
        {activeChannel && (
          <div className="px-4 py-3 border-b border-slate-800 bg-[#0f172a] flex items-center justify-between">
            <div>
              <div className="font-extrabold text-sm text-white">{activeChannel.name}</div>
              <div className="text-[11px] text-slate-400">{activeChannel.description}</div>
            </div>
            {currentUser.role === 'coach' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                <Shield className="w-3 h-3" /> Moderator
              </span>
            )}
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
    </div>
  );
}
