import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ClipboardList,
  Upload,
  FileText,
  Download,
  Trash2,
  Pencil,
  Play,
  Zap,
  Search,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  Eye,
  EyeOff,
  ExternalLink,
  AlertTriangle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, getAuthToken } from '../utils/api';

const CATEGORIES = ['Question Set', 'Practice Quiz', 'Tournament Quiz', 'Study Sheet'];
const QUESTION_TYPES = ['Question', 'Quote', 'According-To', 'Completion', 'Reference', 'Situation', '2-Part', '3-Part', 'Bonus/Rebound'];

const FORMAT_BADGE = {
  pdf: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  docx: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  doc: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  rtf: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  manual: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
};

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function titleFromFilename(name) {
  return String(name || '')
    .replace(/\.(pdf|docx|doc|rtf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function QuestionSetsPage() {
  const {
    currentUser,
    socket,
    activeDivisions,
    openMockQuizWithQuestionSet,
    addToast
  } = useApp();

  const canUpload = currentUser?.role === 'coach' || currentUser?.role === 'parent';

  const [sets, setSets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Upload / Add Modal
  const [showUpload, setShowUpload] = useState(false);
  const [uploadMode, setUploadMode] = useState('file'); // 'file' | 'manual'
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'Question Set',
    division: 'All',
    notes: '',
    manual_text: ''
  });
  const [uploading, setUploading] = useState(false);

  // Quiz Drill Modal
  const [drillSet, setDrillSet] = useState(null);
  const [drillQuestions, setDrillQuestions] = useState([]);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillShowAnswer, setDrillShowAnswer] = useState(false);
  const [drillView, setDrillView] = useState('cards'); // 'cards' | 'raw'

  // Edit Modal
  const [editSet, setEditSet] = useState(null);
  const [editMode, setEditMode] = useState('questions'); // 'questions' | 'raw'
  const [editForm, setEditForm] = useState({ title: '', category: 'Question Set', division: 'All', notes: '', manual_text: '' });
  const [editQuestions, setEditQuestions] = useState([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadSets = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/question-sets');
      setSets(Array.isArray(data) ? data : []);
    } catch (err) {
      addToast({ type: 'error', title: 'Could not load question sets', body: err.message });
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadSets();
  }, [loadSets]);

  useEffect(() => {
    if (!socket) return;
    socket.on('question-sets:updated', loadSets);
    return () => socket.off('question-sets:updated', loadSets);
  }, [socket, loadSets]);

  const filteredSets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sets.filter((s) => {
      if (divisionFilter !== 'All' && s.division !== 'All' && s.division !== divisionFilter) return false;
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (q) {
        return (
          s.title.toLowerCase().includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          (s.filename || '').toLowerCase().includes(q) ||
          (s.uploaded_by_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sets, search, divisionFilter, categoryFilter]);

  const openUploadModal = () => {
    setSelectedFile(null);
    setUploadMode('file');
    setUploadForm({
      title: '',
      category: 'Question Set',
      division: 'All',
      notes: '',
      manual_text: ''
    });
    setShowUpload(true);
  };

  const handleFilePick = (file) => {
    if (!file) return;
    if (!/\.(pdf|doc|docx|rtf)$/i.test(file.name)) {
      addToast({
        type: 'error',
        title: 'Unsupported File',
        body: 'Please select a .pdf, .doc, .docx, or .rtf file.'
      });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      addToast({ type: 'error', title: 'File Too Large', body: 'Maximum upload size is 12 MB.' });
      return;
    }
    setSelectedFile(file);
    setUploadForm((prev) => ({
      ...prev,
      title: prev.title.trim() ? prev.title : titleFromFilename(file.name)
    }));
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadForm.title.trim()) {
      addToast({ type: 'error', title: 'Title Required', body: 'Enter a title for this question set or quiz.' });
      return;
    }

    setUploading(true);
    try {
      let body = {
        title: uploadForm.title.trim(),
        category: uploadForm.category,
        division: uploadForm.division,
        notes: uploadForm.notes.trim()
      };

      if (uploadMode === 'file') {
        if (!selectedFile) {
          addToast({ type: 'error', title: 'Select a File', body: 'Choose a PDF, DOC, DOCX, or RTF file to upload.' });
          setUploading(false);
          return;
        }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(selectedFile);
        });
        body.filename = selectedFile.name;
        body.mime_type = selectedFile.type;
        body.content_base64 = dataUrl;
      } else {
        if (!uploadForm.manual_text.trim()) {
          addToast({ type: 'error', title: 'Questions Required', body: 'Paste or type at least one question.' });
          setUploading(false);
          return;
        }
        body.manual_text = uploadForm.manual_text.trim();
      }

      const created = await apiFetch('/api/question-sets', {
        method: 'POST',
        body: JSON.stringify(body)
      });

      setShowUpload(false);
      await loadSets();

      if (created.parseWarning) {
        addToast({
          type: 'warning',
          title: 'File Saved (Manual Parsing Note)',
          body: created.parseWarning,
          duration: 8000
        });
      } else {
        addToast({
          type: 'success',
          title: 'Question Set Added!',
          body: `"${created.title}" saved with ${created.question_count} parsed question${created.question_count === 1 ? '' : 's'}.`
        });
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Upload Failed', body: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = (setItem, inline = false) => {
    const token = getAuthToken();
    const url = `/api/question-sets/${setItem.id}/download${inline ? '?inline=1' : ''}${token ? `${inline ? '&' : '?'}token=${encodeURIComponent(token)}` : ''}`;
    if (inline) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  };

  const openDrill = async (setItem) => {
    try {
      const full = await apiFetch(`/api/question-sets/${setItem.id}`);
      setDrillSet(full);
      const qList = Array.isArray(full.questions) ? full.questions : [];
      setDrillQuestions(qList);
      setDrillIdx(0);
      setDrillShowAnswer(false);
      setDrillView(qList.length > 0 ? 'cards' : 'raw');
    } catch (err) {
      addToast({ type: 'error', title: 'Could not open set', body: err.message });
    }
  };

  const handleShuffleDrill = () => {
    setDrillQuestions((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setDrillIdx(0);
    setDrillShowAnswer(false);
  };

  const openEdit = async (setItem) => {
    try {
      const full = await apiFetch(`/api/question-sets/${setItem.id}`);
      setEditSet(full);
      setEditForm({
        title: full.title,
        category: full.category,
        division: full.division,
        notes: full.notes || '',
        manual_text: full.extracted_text || ''
      });
      setEditQuestions(Array.isArray(full.questions) ? full.questions : []);
      setEditMode(Array.isArray(full.questions) && full.questions.length > 0 ? 'questions' : 'raw');
    } catch (err) {
      addToast({ type: 'error', title: 'Could not open editor', body: err.message });
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editSet) return;
    setSavingEdit(true);
    try {
      const payload = {
        title: editForm.title.trim(),
        category: editForm.category,
        division: editForm.division,
        notes: editForm.notes.trim()
      };
      if (editMode === 'raw') {
        payload.manual_text = editForm.manual_text;
      } else {
        payload.questions = editQuestions;
      }
      const updated = await apiFetch(`/api/question-sets/${editSet.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      setEditSet(null);
      await loadSets();
      addToast({
        type: 'success',
        title: 'Question Set Updated',
        body: `"${updated.title}" saved (${updated.question_count} questions).`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (setItem) => {
    if (!window.confirm(`Delete "${setItem.title}"? This will remove the file and its parsed questions.`)) return;
    try {
      await apiFetch(`/api/question-sets/${setItem.id}`, { method: 'DELETE' });
      await loadSets();
      addToast({ type: 'info', title: 'Question Set Deleted', body: setItem.title });
    } catch (err) {
      addToast({ type: 'error', title: 'Delete Failed', body: err.message });
    }
  };

  const canManageSet = (setItem) =>
    currentUser?.role === 'coach' ||
    (currentUser?.role === 'parent' && Number(setItem.uploaded_by_id) === Number(currentUser.id));

  const activeDrillQ = drillQuestions[drillIdx] || null;
  const divisionOptions = ['All', ...(activeDivisions || ['Beginner', 'Junior', 'Intermediate', 'Experienced'])];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-indigo-400" />
            Question Sets &amp; Quizzes
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Upload PDF, DOC, DOCX, or RTF question sets &amp; practice quizzes — auto-parsed for Quiz Drill and Mock Quiz.
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={openUploadModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-lg shadow-indigo-500/20 shrink-0"
          >
            <Upload className="w-4 h-4" /> Upload File / Add Quiz
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, notes, uploader, or filename..."
              className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {divisionOptions.map((div) => (
            <button
              key={div}
              type="button"
              onClick={() => setDivisionFilter(div)}
              className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                divisionFilter === div
                  ? 'bg-indigo-600/25 border-indigo-500/60 text-indigo-200'
                  : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {div === 'All' ? 'All Divisions' : div}
            </button>
          ))}
        </div>
      </div>

      {/* Question Sets Grid */}
      {loading ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center text-xs text-slate-400">
          Loading question sets...
        </div>
      ) : filteredSets.length === 0 ? (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-10 text-center space-y-3">
          <FileText className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-white">No question sets or quizzes yet</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {canUpload
              ? 'Upload any PDF, Word (.doc / .docx), or RTF question file — or paste questions — to practice interactively and load straight into Mock Quiz.'
              : 'Your coach or parents haven\'t uploaded any question sets yet.'}
          </p>
          {canUpload && (
            <button
              type="button"
              onClick={openUploadModal}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
            >
              Upload Your First Set
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSets.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-5 flex flex-col justify-between gap-4 transition"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${
                        FORMAT_BADGE[s.format] || FORMAT_BADGE.manual
                      }`}
                    >
                      {s.format}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold">
                      {s.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 text-[10px] font-bold">
                      {s.division}
                    </span>
                  </div>

                  {canManageSet(s) && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                        title="Edit metadata or questions"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400"
                        title="Delete question set"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-white">{s.title}</h3>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    <strong className="text-emerald-300">{s.question_count}</strong> parsed question{s.question_count === 1 ? '' : 's'}
                    {' • '}
                    {formatBytes(s.size_bytes)}
                    {' • '}
                    Uploaded by <span className="text-slate-300 font-semibold">{s.uploaded_by_name}</span>
                  </div>
                </div>

                {s.notes && (
                  <p className="text-xs text-slate-300 bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2">
                    {s.notes}
                  </p>
                )}

                <div className="text-[11px] text-slate-500 truncate">{s.filename}</div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => openDrill(s)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {s.question_count > 0 ? 'Quiz Drill' : 'Open Text'}
                </button>

                {s.question_count > 0 && (
                  <button
                    type="button"
                    onClick={() => openMockQuizWithQuestionSet(s.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-xs font-bold text-indigo-200"
                  >
                    <Zap className="w-3.5 h-3.5" /> Run in Mock Quiz
                  </button>
                )}

                {s.format === 'pdf' && (
                  <button
                    type="button"
                    onClick={() => handleDownload(s, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View PDF
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDownload(s, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* UPLOAD / ADD MODAL */}
      {showUpload && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-indigo-400" /> Upload Question Set or Quiz
              </h3>
              <button type="button" onClick={() => setShowUpload(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-1.5 bg-[#0b0f19] border border-slate-800 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setUploadMode('file')}
                  className={`py-2 rounded-lg font-bold transition ${
                    uploadMode === 'file' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Upload PDF / DOC / DOCX / RTF
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('manual')}
                  className={`py-2 rounded-lg font-bold transition ${
                    uploadMode === 'manual' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Paste / Type Questions
                </button>
              </div>

              {uploadMode === 'file' ? (
                <label className="block border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-2xl p-5 text-center cursor-pointer bg-[#0b0f19] transition">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.rtf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf"
                    onChange={(e) => handleFilePick(e.target.files?.[0])}
                    className="hidden"
                  />
                  <FileText className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
                  {selectedFile ? (
                    <div className="space-y-1">
                      <div className="font-bold text-white">{selectedFile.name}</div>
                      <div className="text-[11px] text-emerald-300">
                        Ready • {formatBytes(selectedFile.size)} (tap to change)
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="font-bold text-slate-200">Tap to choose a file</div>
                      <div className="text-[11px] text-slate-500">
                        Supports .pdf, .doc, .docx, and .rtf (max 12 MB)
                      </div>
                    </div>
                  )}
                </label>
              ) : (
                <label className="block">
                  <span className="text-slate-400 font-semibold">Paste Questions &amp; Answers</span>
                  <textarea
                    rows={7}
                    value={uploadForm.manual_text}
                    onChange={(e) => setUploadForm({ ...uploadForm, manual_text: e.target.value })}
                    placeholder={`1. Quote Psalms 23:1 (10 pts)\nA: The LORD is my shepherd; I shall not want.\n\n2. According to Psalms 3:3, what is the LORD for me?\nA: A shield, my glory, and the lifter up of mine head. (Psalms 3:3)`}
                    className="mt-1.5 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-indigo-500"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-slate-400 font-semibold">Title *</span>
                <input
                  required
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                  placeholder="e.g., Psalms 3–14 Practice Quiz #1"
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-400 font-semibold">Category</span>
                  <select
                    value={uploadForm.category}
                    onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-slate-400 font-semibold">Division</span>
                  <select
                    value={uploadForm.division}
                    onChange={(e) => setUploadForm({ ...uploadForm, division: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {divisionOptions.map((d) => (
                      <option key={d} value={d}>{d === 'All' ? 'All Divisions' : d}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-slate-400 font-semibold">Notes (optional)</span>
                <textarea
                  rows={2}
                  value={uploadForm.notes}
                  onChange={(e) => setUploadForm({ ...uploadForm, notes: e.target.value })}
                  placeholder="Optional instructions, material range, or tournament info..."
                  className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0f172a] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                {uploading ? 'Uploading & Parsing...' : 'Upload & Parse'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QUIZ DRILL MODAL */}
      {drillSet && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-extrabold text-white truncate">{drillSet.title}</h3>
                <div className="text-[11px] text-slate-400">
                  {drillQuestions.length} question{drillQuestions.length === 1 ? '' : 's'} • {drillSet.division} • {drillSet.format.toUpperCase()}
                </div>
              </div>
              <button type="button" onClick={() => setDrillSet(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-800 bg-[#0f172a] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex bg-[#0b0f19] border border-slate-800 rounded-lg p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => setDrillView('cards')}
                  className={`px-3 py-1 rounded-md font-bold ${drillView === 'cards' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
                >
                  Flash-Quiz Cards
                </button>
                <button
                  type="button"
                  onClick={() => setDrillView('raw')}
                  className={`px-3 py-1 rounded-md font-bold ${drillView === 'raw' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
                >
                  Extracted Text
                </button>
              </div>
              <div className="flex items-center gap-2">
                {drillView === 'cards' && drillQuestions.length > 1 && (
                  <button
                    type="button"
                    onClick={handleShuffleDrill}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                  >
                    <Shuffle className="w-3.5 h-3.5" /> Shuffle
                  </button>
                )}
                {drillQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = drillSet.id;
                      setDrillSet(null);
                      openMockQuizWithQuestionSet(id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
                  >
                    <Zap className="w-3.5 h-3.5" /> Mock Quiz
                  </button>
                )}
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {drillView === 'cards' ? (
                activeDrillQ ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-300">
                        Question {drillIdx + 1} of {drillQuestions.length} (#{activeDrillQ.number})
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-bold text-[10px]">
                          {activeDrillQ.type}
                        </span>
                        {activeDrillQ.points && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[10px]">
                            {activeDrillQ.points} pts
                          </span>
                        )}
                        {activeDrillQ.reference && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[10px]">
                            {activeDrillQ.reference}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 text-base sm:text-lg font-bold text-white leading-relaxed">
                      {activeDrillQ.question}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDrillShowAnswer((v) => !v)}
                      className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-extrabold text-indigo-200 inline-flex items-center justify-center gap-2"
                    >
                      {drillShowAnswer ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      {drillShowAnswer ? 'Hide Answer' : 'Show Answer'}
                    </button>

                    {drillShowAnswer && (
                      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Answer</div>
                        <div className="text-sm sm:text-base text-slate-100 leading-relaxed">
                          {activeDrillQ.answer || 'No separate answer line parsed — check Extracted Text or the original file.'}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDrillIdx((i) => (i - 1 + drillQuestions.length) % drillQuestions.length);
                          setDrillShowAnswer(false);
                        }}
                        className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1"
                      >
                        <ChevronLeft className="w-4 h-4" /> Previous
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrillIdx((i) => (i + 1) % drillQuestions.length);
                          setDrillShowAnswer(false);
                        }}
                        className="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white inline-flex items-center justify-center gap-1"
                      >
                        Next <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-6 text-center space-y-2 text-xs text-slate-400">
                    <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                    <div className="font-bold text-white">No numbered questions auto-detected</div>
                    <p>Switch to Extracted Text, download the original file, or click Edit to paste questions manually.</p>
                  </div>
                )
              ) : (
                <pre className="whitespace-pre-wrap text-xs text-slate-200 bg-[#0b0f19] border border-slate-800 rounded-xl p-4 leading-relaxed font-sans max-h-[55vh] overflow-y-auto">
                  {drillSet.extracted_text || 'No plain text was extracted from this file. Use Download / View PDF to inspect the original file.'}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDIT QUESTIONS & METADATA MODAL */}
      {editSet && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-white">Edit Question Set</h3>
              <button type="button" onClick={() => setEditSet(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-3 block">
                  <span className="text-slate-400 font-semibold">Title *</span>
                  <input
                    required
                    value={editForm.title}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400 font-semibold">Category</span>
                  <select
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-400 font-semibold">Division</span>
                  <select
                    value={editForm.division}
                    onChange={(e) => setEditForm({ ...editForm, division: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {divisionOptions.map((d) => <option key={d} value={d}>{d === 'All' ? 'All Divisions' : d}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-400 font-semibold">Notes</span>
                  <input
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    className="mt-1 w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                <div className="inline-flex bg-[#0b0f19] border border-slate-800 rounded-lg p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setEditMode('questions')}
                    className={`px-3 py-1.5 rounded-md font-bold ${editMode === 'questions' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
                  >
                    Questions ({editQuestions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditMode('raw')}
                    className={`px-3 py-1.5 rounded-md font-bold ${editMode === 'raw' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
                  >
                    Re-parse Raw Text
                  </button>
                </div>

                {editMode === 'questions' && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditQuestions((prev) => [
                        ...prev,
                        {
                          id: `q-${Date.now()}`,
                          number: prev.length + 1,
                          type: 'Question',
                          points: 20,
                          question: '',
                          answer: '',
                          reference: ''
                        }
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Question
                  </button>
                )}
              </div>

              {editMode === 'raw' ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-400">
                    Saving in this mode re-parses the text below into numbered quiz questions (`1. ...` / `A: ...`).
                  </p>
                  <textarea
                    rows={10}
                    value={editForm.manual_text}
                    onChange={(e) => setEditForm({ ...editForm, manual_text: e.target.value })}
                    className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2.5 text-white font-mono text-[11px]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {editQuestions.map((q, idx) => (
                    <div key={q.id || idx} className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-indigo-300">Question #{idx + 1}</span>
                        <div className="flex items-center gap-2">
                          <select
                            value={q.type || 'Question'}
                            onChange={(e) =>
                              setEditQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, type: e.target.value } : it)))
                            }
                            className="bg-[#111827] border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                          >
                            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                          <select
                            value={q.points || ''}
                            onChange={(e) =>
                              setEditQuestions((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, points: e.target.value ? Number(e.target.value) : null } : it))
                              )
                            }
                            className="bg-[#111827] border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                          >
                            <option value="">Pts</option>
                            <option value="10">10 pt</option>
                            <option value="20">20 pt</option>
                            <option value="30">30 pt</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setEditQuestions((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-400"
                            title="Remove question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        value={q.question}
                        onChange={(e) =>
                          setEditQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, question: e.target.value } : it)))
                        }
                        placeholder="Question text"
                        className="w-full bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          value={q.answer || ''}
                          onChange={(e) =>
                            setEditQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, answer: e.target.value } : it)))
                          }
                          placeholder="Answer"
                          className="sm:col-span-2 bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                        <input
                          value={q.reference || ''}
                          onChange={(e) =>
                            setEditQuestions((prev) => prev.map((it, i) => (i === idx ? { ...it, reference: e.target.value } : it)))
                          }
                          placeholder="Reference (e.g. Psalms 3:1)"
                          className="bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0f172a] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditSet(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
