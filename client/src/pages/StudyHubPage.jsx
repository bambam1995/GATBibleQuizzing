import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  BookOpen,
  Volume2,
  Square,
  Sparkles,
  Search,
  Eye,
  EyeOff,
  Layers,
  ListChecks,
  RotateCw,
  Check,
  X,
  Repeat,
  ChevronLeft,
  ChevronRight,
  Mic,
  Play,
  Save,
  AlertTriangle,
  Link2,
  Pencil,
  Eraser,
  Headphones,
  Users,
  FolderOpen,
  Folder,
  ChevronDown,
  List,
  ExternalLink,
  Scale,
  Download,
  Star
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, getAuthToken, MASTERY_META, MEMORIZATION_METHODS, formatVerseRef } from '../utils/api';

const STUDY_LEVEL_OPTIONS = [
  {
    level: 1,
    short: 'L1',
    label: 'Exposed',
    hint: 'First time / rough',
    cls: 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200',
    activeCls: 'border-rose-400 bg-rose-500/25 text-white ring-1 ring-rose-400'
  },
  {
    level: 2,
    short: 'L2',
    label: 'Familiar',
    hint: 'Needs prompts',
    cls: 'border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200',
    activeCls: 'border-amber-400 bg-amber-500/25 text-white ring-1 ring-amber-400'
  },
  {
    level: 3,
    short: 'L3',
    label: 'Recitable',
    hint: 'Full verse, pauses',
    cls: 'border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200',
    activeCls: 'border-sky-400 bg-sky-500/25 text-white ring-1 ring-sky-400'
  },
  {
    level: 4,
    short: 'L4',
    label: 'Quiz-Ready',
    hint: 'Automatic',
    cls: 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200',
    activeCls: 'border-emerald-400 bg-emerald-500/25 text-white ring-1 ring-emerald-400'
  }
];

function cleanTokenClient(token) {
  return String(token || '')
    .replace(/[.,;:!?"()—–-]/g, '')
    .replace(/^'+|'+$/g, '')
    .trim()
    .toLowerCase();
}

function renderSingleWordHighlight(text, targetLower, badgeClass = 'bg-amber-500/30 text-amber-200 px-1 rounded font-bold') {
  if (!text || !targetLower) return text;
  return text.split(/(\s+)/).map((token, idx) => {
    const clean = cleanTokenClient(token);
    if (clean === targetLower) {
      return (
        <mark key={idx} className={badgeClass}>
          {token}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function splitIntoNaturalPhrases(text) {
  if (!text) return [];
  // Split first on natural clause punctuation while keeping punctuation attached
  const rawSegments = text
    .split(/(?<=[,;:.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const phrases = [];
  for (const seg of rawSegments) {
    const words = seg.split(/\s+/);
    if (words.length <= 7) {
      phrases.push(seg);
    } else {
      for (let i = 0; i < words.length; i += 5) {
        phrases.push(words.slice(i, i + 5).join(' '));
      }
    }
  }
  return phrases;
}

function verifyExactVerse(expectedText, typedText) {
  const expectedTokens = (expectedText || '').trim().split(/\s+/).filter(Boolean);
  const typedTokens = (typedText || '').trim().split(/\s+/).filter(Boolean);

  const stripPunct = (w) => w.replace(/[.,;:!?"'()—–-]/g, '').toLowerCase();

  let exactMatches = 0;
  const results = expectedTokens.map((exp, idx) => {
    const got = typedTokens[idx] || '';
    if (exp === got) {
      exactMatches++;
      return { expected: exp, got, status: 'exact' };
    }
    if (got && stripPunct(exp) === stripPunct(got)) {
      return { expected: exp, got, status: 'punct' };
    }
    return { expected: exp, got, status: 'miss' };
  });

  const extraTokens = typedTokens.slice(expectedTokens.length);
  const accuracy = expectedTokens.length
    ? Math.round((exactMatches / expectedTokens.length) * 100)
    : 0;

  return { results, extraTokens, accuracy, exactMatches, total: expectedTokens.length };
}

export default function StudyHubPage() {
  const {
    currentUser,
    refreshMe,
    refreshUsers,
    activeDivisions,
    linkedQuizzers,
    defaultQuizzerId,
    studyFocusVerseId,
    setStudyFocusVerseId,
    studyLevelPreset,
    clearStudyLevelPreset,
    studyChapterPreset,
    clearStudyChapterPreset,
    launchReviewWithQuoting,
    launchAssignedGame,
    progressVersion,
    versesVersion,
    addToast
  } = useApp();
  const isBeginnerQuizzer =
    currentUser?.role === 'quizzer' &&
    String(currentUser?.division || '').trim().toLowerCase() === 'beginner';

  const activeChildObj = useMemo(
    () => (linkedQuizzers || []).find((q) => q.id === defaultQuizzerId) || null,
    [linkedQuizzers, defaultQuizzerId]
  );

  const [subTab, setSubTab] = useState('reader'); // 'reader' | 'memorize' | 'quickref'
  const [divisionScope, setDivisionScope] = useState(() => {
    if (currentUser?.role === 'quizzer' && currentUser?.division) return currentUser.division;
    if (currentUser?.role === 'parent' && activeChildObj?.division) return activeChildObj.division;
    return 'All';
  });

  useEffect(() => {
    if (currentUser?.role === 'quizzer' && currentUser?.division) {
      setDivisionScope(currentUser.division);
    } else if (currentUser?.role === 'parent' && activeChildObj?.division) {
      setDivisionScope(activeChildObj.division);
    }
  }, [currentUser?.role, currentUser?.division, activeChildObj?.division]);
  const [verses, setVerses] = useState([]);
  const [quickRef, setQuickRef] = useState({
    numbers: [],
    people: [],
    places: [],
    lists: [],
    questions: [],
    quotes: [],
    exclamations: []
  });
  const [concordance, setConcordance] = useState({
    totalVerses: 0,
    counts: { oneX: 0, twoX: 0, threeX: 0 },
    oneX: [],
    twoX: [],
    threeX: [],
    byVerse: {}
  });
  const [uniqueBeginnings, setUniqueBeginnings] = useState({ totalVerses: 0, items: [] });
  const [poiData, setPoiData] = useState({ seasons: [], generalRules: [], categories: [], entries: [], documents: [] });
  const [quickRefFilter, setQuickRefFilter] = useState('oneX');
  const [concordanceSearch, setConcordanceSearch] = useState('');
  const [showAllConcordance, setShowAllConcordance] = useState(false);
  const [chartViewMode, setChartViewMode] = useState('folders'); // 'folders' | 'list'
  const [expandedFolders, setExpandedFolders] = useState({});
  const [ubLetterFilter, setUbLetterFilter] = useState('ALL');

  // Reader filters & 1x / 2x / 3x toggles
  const [chapterFilter, setChapterFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all'); // 'all' | 1 | 2 | 3 | 4
  const [progressMap, setProgressMap] = useState(() => new Map());
  const [search, setSearch] = useState('');
  const [showVerseNums, setShowVerseNums] = useState(true);
  const [show1x, setShow1x] = useState(false);
  const [show2x, setShow2x] = useState(false);
  const [show3x, setShow3x] = useState(false);
  const [xrefWord, setXrefWord] = useState(null);

  // Audio / TTS
  const [speakingId, setSpeakingId] = useState(null);
  const [speechRate, setSpeechRate] = useState(0.95);
  const [audioLoop, setAudioLoop] = useState(false);
  const loopRef = useRef(false);
  loopRef.current = audioLoop;

  const prefTargetUser =
    currentUser?.role === 'parent' && activeChildObj ? activeChildObj : currentUser;
  const savedDefaultMethod = prefTargetUser?.default_mem_method || 'phrase-chain';

  // Memorization Methods State (5 core methods + Flashcards)
  const [memMethod, setMemMethod] = useState(() => savedDefaultMethod);
  const [savingDefaultMethod, setSavingDefaultMethod] = useState(false);
  const lastPrefOwnerKeyRef = useRef(`${prefTargetUser?.id || ''}:${savedDefaultMethod}`);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    const nextKey = `${prefTargetUser?.id || ''}:${savedDefaultMethod}`;
    if (lastPrefOwnerKeyRef.current !== nextKey) {
      lastPrefOwnerKeyRef.current = nextKey;
      setMemMethod(savedDefaultMethod);
    }
  }, [prefTargetUser?.id, savedDefaultMethod]);

  const handleSetDefaultMethod = async (methodId) => {
    if (!prefTargetUser?.id) return;
    setSavingDefaultMethod(true);
    try {
      await apiFetch(`/api/users/${prefTargetUser.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ default_mem_method: methodId })
      });
      await Promise.all([refreshMe(), refreshUsers()]);
      const meta = MEMORIZATION_METHODS.find((m) => m.id === methodId);
      addToast({
        type: 'success',
        title: 'Default Method Saved',
        body: `${currentUser?.role === 'parent' && activeChildObj ? `${activeChildObj.name} will` : 'Study Hub will'} now open to ${meta?.shortLabel || methodId} by default.`,
        duration: 3000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingDefaultMethod(false);
    }
  };

  // 1. Phrase-Chaining (10x–15x)
  const [phraseStage, setPhraseStage] = useState(1);
  const [phraseReps, setPhraseReps] = useState(0);
  const [targetReps, setTargetReps] = useState(10);
  const [peeking, setPeeking] = useState(false);

  // 2. Whole-Verse Drilling
  const [wholeReps, setWholeReps] = useState(0);
  const [wholeStep, setWholeStep] = useState('read'); // 'read' | 'recall' | 'verify'
  const [wholeTyped, setWholeTyped] = useState('');
  const [wholeVerifyResult, setWholeVerifyResult] = useState(null);

  // 3. Write-and-Erase / First-Letter
  const [writeSubMode, setWriteSubMode] = useState('write'); // 'write' | 'erase' | 'first-letter'
  const [writeInput, setWriteInput] = useState('');
  const [showWriteGuide, setShowWriteGuide] = useState(true);
  const [maskPercent, setMaskPercent] = useState(50);
  const [revealedWords, setRevealedWords] = useState({});

  // 4. Audio & Partner Call-and-Response
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState('');
  const [loopRecording, setLoopRecording] = useState(false);
  const [micError, setMicError] = useState('');
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioElemRef = useRef(null);

  const [chapterLoopRunning, setChapterLoopRunning] = useState(false);
  const [pauseBetweenSec, setPauseBetweenSec] = useState(3);
  const chapterLoopRef = useRef(false);
  chapterLoopRef.current = chapterLoopRunning;

  const [partnerActive, setPartnerActive] = useState(false);
  const [partnerIdx, setPartnerIdx] = useState(0);
  const [partnerWaitSec, setPartnerWaitSec] = useState(4);
  const [partnerCountdown, setPartnerCountdown] = useState(0);
  const partnerTimerRef = useRef(null);

  // 5. Context-First Pass
  const [contextData, setContextData] = useState(null);
  const [contextForm, setContextForm] = useState({
    who_text: '',
    what_text: '',
    where_text: '',
    when_text: '',
    why_text: '',
    hooks_text: ''
  });
  const [savingContext, setSavingContext] = useState(false);

  // Flashcards quick flip
  const [cardFlipped, setCardFlipped] = useState(false);
  const [savingLevel, setSavingLevel] = useState(false);

  const effectiveQuizzerId =
    defaultQuizzerId || (currentUser?.role === 'quizzer' ? currentUser.id : null);

  useEffect(() => {
    if (!effectiveQuizzerId) {
      setProgressMap(new Map());
      return;
    }
    apiFetch(`/api/progress/${effectiveQuizzerId}`)
      .then((rows) => {
        const nextMap = new Map();
        for (const r of Array.isArray(rows) ? rows : []) {
          nextMap.set(Number(r.verse_id), Number(r.mastery_level || 1));
        }
        setProgressMap(nextMap);
      })
      .catch(() => setProgressMap(new Map()));
  }, [effectiveQuizzerId, progressVersion, versesVersion]);

  useEffect(() => {
    if (!studyLevelPreset) return;
    setLevelFilter(Number(studyLevelPreset.level));
    setChapterFilter('all');
    setSearch('');
    setSelectedIdx(0);
    setSubTab('reader');
    clearStudyLevelPreset();
  }, [studyLevelPreset, clearStudyLevelPreset]);

  useEffect(() => {
    if (!studyChapterPreset) return;
    setChapterFilter(String(studyChapterPreset.chapter));
    setLevelFilter('all');
    setSearch('');
    setSelectedIdx(0);
    setSubTab(studyChapterPreset.subTab || 'memorize');
    clearStudyChapterPreset();
    window.scrollTo(0, 0);
  }, [studyChapterPreset, clearStudyChapterPreset]);

  const studyFocusVerseIdRef = useRef(studyFocusVerseId);
  studyFocusVerseIdRef.current = studyFocusVerseId;

  useEffect(() => {
    let cancelled = false;
    const divParam = encodeURIComponent(divisionScope);
    Promise.all([
      apiFetch(`/api/verses?division=${divParam}`),
      apiFetch(`/api/quick-reference?division=${divParam}`),
      apiFetch(`/api/concordance?division=${divParam}`),
      apiFetch(`/api/unique-beginnings?division=${divParam}`)
    ]).then(([v, qr, conc, ub]) => {
      if (cancelled) return;
      setVerses(v);
      setQuickRef({
        numbers: [],
        people: [],
        places: [],
        lists: [],
        questions: [],
        quotes: [],
        exclamations: [],
        ...qr
      });
      setConcordance(conc);
      setUniqueBeginnings(ub || { totalVerses: v.length, items: [] });

      const targetFocusId = studyFocusVerseIdRef.current;
      if (targetFocusId) {
        const idx = v.findIndex((x) => Number(x.id) === Number(targetFocusId));
        if (idx >= 0) {
          setLevelFilter('all');
          setChapterFilter('all');
          setSearch('');
          setSelectedIdx(idx);
          setSubTab('memorize');
          setStudyFocusVerseId(null);
          window.scrollTo(0, 0);
          return;
        }
        if (divisionScope !== 'All') {
          setDivisionScope('All');
          return;
        }
        setStudyFocusVerseId(null);
        setSelectedIdx(0);
        return;
      }
      setSelectedIdx(0);
    });
    return () => {
      cancelled = true;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      clearInterval(partnerTimerRef.current);
    };
  }, [versesVersion, divisionScope]);

  useEffect(() => {
    if (!studyFocusVerseId || verses.length === 0) return;
    const idx = verses.findIndex((x) => Number(x.id) === Number(studyFocusVerseId));
    if (idx >= 0) {
      setLevelFilter('all');
      setChapterFilter('all');
      setSearch('');
      setSelectedIdx(idx);
      setSubTab('memorize');
      setStudyFocusVerseId(null);
      window.scrollTo(0, 0);
    } else if (divisionScope !== 'All') {
      setDivisionScope('All');
    } else {
      setStudyFocusVerseId(null);
    }
  }, [studyFocusVerseId, verses, divisionScope, setStudyFocusVerseId]);

  const isSeniorTrack = ['Intermediate', 'Experienced', 'Senior', 'All'].includes(divisionScope);
  const isExperiencedTrack = ['Experienced', 'Senior', 'All'].includes(divisionScope);

  useEffect(() => {
    if (!isSeniorTrack && ['questions', 'quotes', 'exclamations'].includes(quickRefFilter)) {
      setQuickRefFilter('uniqueBeginnings');
    }
    if (!isExperiencedTrack && quickRefFilter === 'poi') {
      setQuickRefFilter('uniqueBeginnings');
    }
  }, [isSeniorTrack, isExperiencedTrack, quickRefFilter]);

  useEffect(() => {
    if (!isExperiencedTrack) {
      setPoiData({ seasons: [], generalRules: [], categories: [], entries: [], documents: [] });
      return;
    }
    apiFetch('/api/poi')
      .then((data) => {
        setPoiData(
          data || { seasons: [], generalRules: [], categories: [], entries: [], documents: [] }
        );
      })
      .catch(() => {});
  }, [isExperiencedTrack]);

  const poiByRefMap = useMemo(() => {
    const map = new Map();
    for (const entry of poiData.entries || []) {
      const ref = String(entry.reference || '').trim().toLowerCase();
      if (!ref) continue;
      if (!map.has(ref)) map.set(ref, []);
      map.get(ref).push(entry);
    }
    return map;
  }, [poiData.entries]);

  const wordEntryMap = useMemo(() => {
    const map = new Map();
    for (const item of concordance.oneX || []) map.set(item.word, item);
    for (const item of concordance.twoX || []) map.set(item.word, item);
    for (const item of concordance.threeX || []) map.set(item.word, item);
    return map;
  }, [concordance]);

  const openCrossRef = (wordLower) => {
    const entry = wordEntryMap.get(wordLower);
    if (entry) setXrefWord(entry);
  };

  const levelCounts = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const v of verses) {
      const lvl = progressMap.get(v.id) ?? 1;
      c[lvl] = (c[lvl] || 0) + 1;
    }
    return c;
  }, [verses, progressMap]);

  const allChapters = useMemo(
    () => [...new Set(verses.map((v) => v.chapter))].sort((a, b) => a - b),
    [verses]
  );

  const chapterCounts = useMemo(() => {
    const map = new Map();
    for (const v of verses) {
      map.set(v.chapter, (map.get(v.chapter) || 0) + 1);
    }
    return map;
  }, [verses]);

  const uniqueBooksInSet = useMemo(() => [...new Set(verses.map((v) => v.book))], [verses]);
  const chapterBookPrefix = uniqueBooksInSet.length === 1 ? `${uniqueBooksInSet[0]} ` : 'Chapter ';

  const studyVerses = useMemo(() => {
    let list = verses;
    if (chapterFilter !== 'all') {
      const ch = Number(chapterFilter);
      list = list.filter((v) => v.chapter === ch);
    }
    if (levelFilter !== 'all' && progressMap.size > 0) {
      const target = Number(levelFilter);
      list = list.filter((v) => (progressMap.get(v.id) ?? 1) === target);
    }
    return list;
  }, [verses, chapterFilter, levelFilter, progressMap]);

  useEffect(() => {
    setSelectedIdx((prev) => (prev >= studyVerses.length ? 0 : prev));
  }, [studyVerses.length, levelFilter, chapterFilter]);

  const jumpToMemorizeVerseId = (verseId) => {
    const filteredIdx = studyVerses.findIndex((x) => x.id === verseId);
    if (filteredIdx >= 0) {
      setSelectedIdx(filteredIdx);
      setSubTab('memorize');
      setXrefWord(null);
      return;
    }
    const allIdx = verses.findIndex((x) => x.id === verseId);
    if (allIdx >= 0) {
      setLevelFilter('all');
      setChapterFilter('all');
      setSelectedIdx(allIdx);
      setSubTab('memorize');
      setXrefWord(null);
    }
  };

  const chapters = useMemo(
    () => [...new Set(studyVerses.map((v) => v.chapter))].sort((a, b) => a - b),
    [studyVerses]
  );

  const filteredVerses = useMemo(() => {
    return studyVerses.filter((v) => {
      if (chapterFilter !== 'all' && v.chapter !== Number(chapterFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return v.text.toLowerCase().includes(q) || formatVerseRef(v).toLowerCase().includes(q);
      }
      return true;
    });
  }, [studyVerses, chapterFilter, search]);

  const currentVerse = studyVerses[selectedIdx] || studyVerses[0] || null;
  const phrases = useMemo(() => splitIntoNaturalPhrases(currentVerse?.text || ''), [currentVerse?.text]);
  const words = useMemo(() => (currentVerse ? currentVerse.text.split(/\s+/) : []), [currentVerse]);

  // Reset per-verse memorization UI when verse or method changes
  useEffect(() => {
    setPhraseStage(1);
    setPhraseReps(0);
    setPeeking(false);
    setWholeReps(0);
    setWholeStep('read');
    setWholeTyped('');
    setWholeVerifyResult(null);
    setWriteInput('');
    setRevealedWords({});
    setCardFlipped(false);
    setPartnerActive(false);
    setPartnerIdx(0);
    setPartnerCountdown(0);
    clearInterval(partnerTimerRef.current);
  }, [selectedIdx, memMethod]);

  // Load Context-First Pass data when verse is selected in Memorize or Context method
  useEffect(() => {
    if (!currentVerse || memMethod !== 'context-first') return;
    apiFetch(`/api/verses/${currentVerse.id}/context?division=${encodeURIComponent(divisionScope || 'All')}`)
      .then((data) => {
        setContextData(data);
        setContextForm({
          who_text: data.notes?.who_text || '',
          what_text: data.notes?.what_text || '',
          where_text: data.notes?.where_text || '',
          when_text: data.notes?.when_text || '',
          why_text: data.notes?.why_text || '',
          hooks_text: data.notes?.hooks_text || ''
        });
      })
      .catch(() => {});
  }, [currentVerse?.id, memMethod]);

  const stopSpeech = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingId(null);
    setChapterLoopRunning(false);
  };

  const speakVerse = (verse) => {
    if (!('speechSynthesis' in window)) {
      addToast({ type: 'error', title: 'TTS Unavailable', body: 'Your browser does not support Web Speech API.' });
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(`${verse.reference}. ${verse.text}`);
    utter.rate = speechRate;
    utter.onend = () => {
      if (loopRef.current) {
        setTimeout(() => speakVerse(verse), pauseBetweenSec * 1000);
      } else {
        setSpeakingId(null);
      }
    };
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(verse.id);
    window.speechSynthesis.speak(utter);
  };

  const startCarRideChapterLoop = () => {
    if (!('speechSynthesis' in window) || !currentVerse) return;
    const chVerses = verses.filter((v) => v.chapter === currentVerse.chapter);
    if (chVerses.length === 0) return;

    window.speechSynthesis.cancel();
    setChapterLoopRunning(true);
    chapterLoopRef.current = true;

    let idx = Math.max(0, chVerses.findIndex((v) => v.id === currentVerse.id));
    const speakNext = () => {
      if (!chapterLoopRef.current) return;
      const v = chVerses[idx % chVerses.length];
      setSpeakingId(v.id);
      const utter = new SpeechSynthesisUtterance(`${v.reference}. ${v.text}`);
      utter.rate = speechRate;
      utter.onend = () => {
        if (!chapterLoopRef.current) return;
        idx++;
        setTimeout(speakNext, pauseBetweenSec * 1000);
      };
      utter.onerror = () => setChapterLoopRunning(false);
      window.speechSynthesis.speak(utter);
    };
    speakNext();
  };

  // Partner Call-and-Response ("Repeat After Me")
  const runPartnerPhrase = (idx) => {
    if (!('speechSynthesis' in window) || idx >= phrases.length) {
      setPartnerActive(false);
      setPartnerCountdown(0);
      return;
    }
    clearInterval(partnerTimerRef.current);
    window.speechSynthesis.cancel();
    setPartnerIdx(idx);
    setPartnerCountdown(0);

    const textToSpeak = idx === 0 ? `${currentVerse.reference}. ${phrases[idx]}` : phrases[idx];
    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.rate = speechRate;
    utter.onend = () => {
      let left = partnerWaitSec;
      setPartnerCountdown(left);
      partnerTimerRef.current = setInterval(() => {
        left -= 1;
        setPartnerCountdown(left);
        if (left <= 0) {
          clearInterval(partnerTimerRef.current);
          if (idx + 1 < phrases.length) {
            runPartnerPhrase(idx + 1);
          } else {
            setPartnerActive(false);
          }
        }
      }, 1000);
    };
    window.speechSynthesis.speak(utter);
  };

  const togglePartnerDrill = () => {
    if (partnerActive) {
      setPartnerActive(false);
      setPartnerCountdown(0);
      clearInterval(partnerTimerRef.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } else {
      setPartnerActive(true);
      runPartnerPhrase(0);
    }
  };

  // Self-Recording Studio (MediaRecorder)
  const toggleRecording = async () => {
    setMicError('');
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone recording requires HTTPS or localhost.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'];
      const chosenMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? candidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
          : '';
      const mr = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blobType = mr.mimeType || chosenMime || 'audio/mp4';
        const blob = new Blob(chunksRef.current, { type: blobType });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (err) {
      setMicError(err.message || 'Could not access microphone.');
    }
  };

  const uniqueBegByVerseId = useMemo(() => {
    const map = new Map();
    for (const item of uniqueBeginnings?.items || []) {
      map.set(Number(item.verse_id), Number(item.wordCount) || 0);
    }
    return map;
  }, [uniqueBeginnings]);

  const renderHighlightedText = (verse) => {
    const bucket = concordance.byVerse?.[verse.id];
    const oneSet = show1x ? new Set(bucket?.oneX || []) : new Set();
    const twoSet = show2x ? new Set(bucket?.twoX || []) : new Set();
    const threeSet = show3x ? new Set(bucket?.threeX || []) : new Set();
    const ubCount = uniqueBegByVerseId.get(Number(verse.id)) || 0;

    if (ubCount === 0 && oneSet.size === 0 && twoSet.size === 0 && threeSet.size === 0) {
      return verse.text;
    }

    let wordIdx = 0;
    return verse.text.split(/(\s+)/).map((token, idx) => {
      if (!token) return null;
      if (/^\s+$/.test(token)) {
        if (wordIdx > 0 && wordIdx < ubCount) {
          return (
            <span key={idx} className="underline decoration-amber-400 decoration-2 underline-offset-4">
              {token}
            </span>
          );
        }
        return <React.Fragment key={idx}>{token}</React.Fragment>;
      }

      const isUniqueStart = wordIdx < ubCount;
      wordIdx += 1;

      const clean = cleanTokenClient(token);
      let freq = 0;
      let style = '';
      if (clean) {
        if (oneSet.has(clean)) {
          freq = 1;
          style = 'bg-amber-500/25 text-amber-200 border-amber-500/40 hover:bg-amber-500/40';
        } else if (twoSet.has(clean)) {
          freq = 2;
          style = 'bg-sky-500/25 text-sky-200 border-sky-500/40 hover:bg-sky-500/40';
        } else if (threeSet.has(clean)) {
          freq = 3;
          style = 'bg-violet-500/25 text-violet-200 border-violet-500/40 hover:bg-violet-500/40';
        }
      }

      if (freq > 0) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => openCrossRef(clean)}
            className={`inline px-1 rounded border font-semibold transition cursor-pointer ${style}${
              isUniqueStart ? ' underline decoration-amber-400 decoration-2 underline-offset-4' : ''
            }`}
            title={`${freq}x word in ${divisionScope} material — click for cross-references${
              isUniqueStart ? ` (also part of unique beginning)` : ''
            }`}
          >
            {token}
          </button>
        );
      }

      if (isUniqueStart) {
        return (
          <span
            key={idx}
            className="text-amber-100 font-semibold underline decoration-amber-400 decoration-2 underline-offset-4"
            title={`Unique beginning (${ubCount} ${ubCount === 1 ? 'word' : 'words'} in ${divisionScope} material)`}
          >
            {token}
          </span>
        );
      }

      return <React.Fragment key={idx}>{token}</React.Fragment>;
    });
  };

  // Deterministic pseudo-random word mask for Write-and-Erase
  const hiddenSet = useMemo(() => {
    if (!currentVerse) return new Set();
    const set = new Set();
    const total = words.length;
    const countToHide = Math.round((maskPercent / 100) * total);
    const indices = words.map((_, i) => i);
    let seed = currentVerse.id * 9301 + 49297;
    for (let i = indices.length - 1; i > 0; i--) {
      seed = (seed * 9301 + 49297) % 233280;
      const j = seed % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    indices.slice(0, countToHide).forEach((i) => set.add(i));
    return set;
  }, [currentVerse, maskPercent, words.length]);

  const recordStudyReview = async (grade = 'got_it') => {
    if (!currentVerse || !defaultQuizzerId) return;
    try {
      const res = await apiFetch('/api/progress/update', {
        method: 'POST',
        body: JSON.stringify({
          quizzer_id: defaultQuizzerId,
          verse_id: currentVerse.id,
          self_grade: grade
        })
      });
      addToast({
        type: grade === 'missed' ? 'warning' : 'success',
        title: `${formatVerseRef(currentVerse)} Recorded`,
        body: `Review logged — stays at ${MASTERY_META[res.newLevel]?.short || `L${res.newLevel}`}`,
        duration: 3000
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    }
  };

  const recordStudyLevel = async (level, { advanceNext = false, completeAssignment = true } = {}) => {
    if (!currentVerse || !effectiveQuizzerId || savingLevel) return;
    setSavingLevel(true);
    try {
      const res = await apiFetch('/api/progress/update', {
        method: 'POST',
        body: JSON.stringify({
          quizzer_id: effectiveQuizzerId,
          verse_id: currentVerse.id,
          mastery_level: Number(level),
          complete_assignment: completeAssignment
        })
      });
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(currentVerse.id, res.newLevel);
        return next;
      });
      addToast({
        type: 'success',
        title: `${formatVerseRef(currentVerse)} Saved`,
        body: `Mastery set to ${MASTERY_META[res.newLevel]?.label || `Level ${res.newLevel}`}`,
        duration: 3000
      });
      if (advanceNext) {
        setSelectedIdx((i) => (i + 1) % Math.max(1, studyVerses.length));
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', body: err.message });
    } finally {
      setSavingLevel(false);
    }
  };

  // Method 1: Phrase-Chaining rep handler (lets user pick L1–L4 instead of auto-bumping)
  const handlePhraseRep = () => {
    const nextRep = phraseReps + 1;
    if (nextRep >= targetReps) {
      if (phraseStage < phrases.length) {
        setPhraseStage((s) => s + 1);
        setPhraseReps(0);
        addToast({
          type: 'info',
          title: `Phrase ${phraseStage} Locked!`,
          body: `Adding Phrase ${phraseStage + 1} to the chain.`,
          duration: 2500
        });
      } else {
        setPhraseReps(targetReps);
      }
    } else {
      setPhraseReps(nextRep);
    }
  };

  // Method 2: Whole-Verse Verification
  const handleVerifyWholeVerse = () => {
    if (!currentVerse) return;
    const res = verifyExactVerse(currentVerse.text, wholeTyped);
    setWholeVerifyResult(res);
    setWholeStep('verify');
  };

  // Method 5: Save Context Notes
  const handleSaveContext = async (e) => {
    e.preventDefault();
    if (!currentVerse) return;
    setSavingContext(true);
    try {
      await apiFetch(`/api/verses/${currentVerse.id}/context`, {
        method: 'PUT',
        body: JSON.stringify(contextForm)
      });
      addToast({ type: 'success', title: 'Context Hooks Saved', body: `${formatVerseRef(currentVerse)} 5W notes saved.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Save Failed', body: err.message });
    } finally {
      setSavingContext(false);
    }
  };

  const writeTypedWords = writeInput.trim() ? writeInput.trim().split(/\s+/) : [];

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Sub-Navigation Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto bg-[#111827] border border-slate-800 rounded-xl p-1 gap-1">
          {[
            { id: 'reader', label: 'Verse Reader', short: 'Reader', icon: BookOpen },
            { id: 'memorize', label: '5 Memorization Methods', short: 'Memorize', icon: Layers },
            { id: 'quickref', label: 'Chart Work & 1x/2x/3x', short: 'Charts', icon: ListChecks }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                  subTab === t.id
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Audio Speed & Loop Controls */}
        <div className="flex items-center justify-end gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-400 bg-[#111827] border border-slate-800 px-2.5 py-1.5 rounded-lg">
            <span>Speed</span>
            <select
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="bg-transparent text-white font-semibold focus:outline-none"
            >
              <option value={0.75} className="bg-slate-900">0.75x</option>
              <option value={0.95} className="bg-slate-900">1.0x</option>
              <option value={1.15} className="bg-slate-900">1.15x</option>
              <option value={1.35} className="bg-slate-900">1.35x</option>
            </select>
          </label>
          <button
            onClick={() => setAudioLoop((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold ${
              audioLoop
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-[#111827] border-slate-800 text-slate-400'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" /> Loop
          </button>
        </div>
      </div>

      {/* Division Scope Selector (Coaches can switch divisions; Quizzers/Parents see their division only) */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap min-w-0 max-w-full">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
            Scope:
          </span>
          {currentUser?.role === 'coach' ? (
            ['All', ...(activeDivisions || ['Beginner', 'Junior', 'Intermediate', 'Experienced'])].map((div) => (
              <button
                key={div}
                type="button"
                onClick={() => {
                  setDivisionScope(div);
                  setChapterFilter('all');
                  setShowAllConcordance(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition shrink-0 ${
                  divisionScope === div
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {div === 'All' ? 'All Material' : div}
              </button>
            ))
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs font-bold shrink-0">
              {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division Material`}
            </span>
          )}
        </div>
        <div className={`${subTab === 'memorize' ? 'hidden sm:flex' : 'flex'} flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] font-semibold`}>
          <span className="text-slate-400">{verses.length} verses</span>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
            1x: {concordance.counts?.oneX || 0}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">
            2x: {concordance.counts?.twoX || 0}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/30">
            3x: {concordance.counts?.threeX || 0}
          </span>
        </div>
      </div>

      {/* Study by Chapter Selector (applies to both Reader & Memorize tabs) */}
      {allChapters.length > 0 && subTab !== 'quickref' && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              Chapter:
            </span>
            <select
              value={chapterFilter}
              onChange={(e) => {
                setChapterFilter(e.target.value);
                setSelectedIdx(0);
              }}
              className="flex-1 sm:flex-none min-w-0 bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-white"
            >
              <option value="all">All Chapters ({verses.length}v)</option>
              {allChapters.map((c) => (
                <option key={c} value={String(c)}>
                  {chapterBookPrefix}{c} ({chapterCounts.get(c) || 0}v)
                </option>
              ))}
            </select>
            {chapterFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setChapterFilter('all');
                  setSelectedIdx(0);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 shrink-0"
              >
                All
              </button>
            )}
          </div>
          {chapterFilter !== 'all' && (
            <span className="text-[11px] font-semibold text-emerald-300 hidden sm:inline">
              Studying {chapterBookPrefix}{chapterFilter} ({studyVerses.length} verse{studyVerses.length === 1 ? '' : 's'})
            </span>
          )}
        </div>
      )}

      {/* Active Chapter Focus Banner */}
      {chapterFilter !== 'all' && subTab !== 'quickref' && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="text-sm font-extrabold text-emerald-200">
              Studying {chapterBookPrefix}{chapterFilter} — {studyVerses.length} verse{studyVerses.length === 1 ? '' : 's'}
            </div>
            <div className="text-xs text-emerald-100/75 mt-0.5">
              Reader and Memorization tools are focused on Chapter {chapterFilter}.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {subTab === 'reader' && studyVerses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedIdx(0);
                  setSubTab('memorize');
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
              >
                Memorize Ch. {chapterFilter}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                launchAssignedGame(
                  {
                    game_type: 'uniquebeg',
                    scope: {
                      scope: 'all',
                      chapters: [Number(chapterFilter)],
                      levels: levelFilter !== 'all' ? [Number(levelFilter)] : []
                    }
                  },
                  effectiveQuizzerId
                )
              }
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
            >
              Play Ch. {chapterFilter} Unique Beginnings
            </button>
            <button
              type="button"
              onClick={() => {
                setChapterFilter('all');
                setSelectedIdx(0);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold"
            >
              Show All
            </button>
          </div>
        </div>
      )}

      {/* Mastery Level Filter Strip */}
      {progressMap.size > 0 && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 px-3 py-2 sm:px-4 sm:py-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
            Level Filter:
          </span>
          <button
            type="button"
            onClick={() => {
              setLevelFilter('all');
              setChapterFilter('all');
              setSelectedIdx(0);
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition shrink-0 ${
              levelFilter === 'all'
                ? 'bg-sky-500/20 text-sky-200 border-sky-500/50'
                : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            All ({verses.length})
          </button>
          {[4, 3, 2, 1].map((lvl) => {
            const meta = MASTERY_META[lvl];
            const active = Number(levelFilter) === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setLevelFilter(lvl);
                  setChapterFilter('all');
                  setSelectedIdx(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition shrink-0 ${
                  active
                    ? `${meta.bg} ${meta.border} ${meta.color}`
                    : 'bg-[#0b0f19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {meta.short} ({levelCounts[lvl] || 0})
              </button>
            );
          })}
        </div>
      )}

      {/* Active Level Focus Banner */}
      {progressMap.size > 0 && levelFilter !== 'all' && (() => {
        const meta = MASTERY_META[Number(levelFilter)];
        const count = studyVerses.length;
        return (
          <div className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${meta ? `${meta.bg} ${meta.border} ${meta.color}` : 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'}`}>
            <div>
              <div className="text-sm font-extrabold">
                {meta?.label || `Level ${levelFilter}`} — {count} scripture{count === 1 ? '' : 's'}
              </div>
              <div className="text-xs opacity-80 mt-0.5">
                Showing only verses currently at this level so you can focus study right where it&apos;s needed.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {count > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIdx(0);
                      setSubTab('memorize');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-950/70 hover:bg-slate-950 border border-current/30 text-xs font-bold"
                  >
                    Memorize These ({count})
                  </button>
                  {effectiveQuizzerId && (
                    <button
                      type="button"
                      onClick={() => launchReviewWithQuoting('all', effectiveQuizzerId, levelFilter)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold"
                    >
                      <Mic className="w-3.5 h-3.5" /> Quote These ({count})
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setLevelFilter('all');
                  setChapterFilter('all');
                  setSelectedIdx(0);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold"
              >
                Show All
              </button>
            </div>
          </div>
        );
      })()}

      {/* TAB 1: VERSE READER & REFERENCE LOOKUP */}
      {subTab === 'reader' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
            <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search keyword or reference (e.g., Pentecost, 2:38)..."
                className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={chapterFilter}
                onChange={(e) => setChapterFilter(e.target.value)}
                className="flex-1 sm:flex-none bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="all">All Chapters</option>
                {chapters.map((c) => (
                  <option key={c} value={c}>Chapter {c}</option>
                ))}
              </select>

              <button
                onClick={() => setShowVerseNums((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shrink-0 ${
                  showVerseNums
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {showVerseNums ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                Verse #s
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShow1x((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold ${
                    show1x
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-500'
                  }`}
                >
                  <Sparkles className="w-3 h-3" /> 1x
                </button>
                <button
                  type="button"
                  onClick={() => setShow2x((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold ${
                    show2x
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                      : 'bg-slate-900 border-slate-700 text-slate-500'
                  }`}
                >
                  2x
                </button>
                <button
                  type="button"
                  onClick={() => setShow3x((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold ${
                    show3x
                      ? 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                      : 'bg-slate-900 border-slate-700 text-slate-500'
                  }`}
                >
                  3x
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {filteredVerses.map((v) => {
              const isSpeaking = speakingId === v.id;
              return (
                <div
                  key={v.id}
                  className="rounded-2xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-4 sm:p-5 transition"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {showVerseNums && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-xs font-extrabold">
                          {formatVerseRef(v)}
                        </span>
                      )}
                      {progressMap.size > 0 && (() => {
                        const lvl = progressMap.get(v.id) ?? 1;
                        const meta = MASTERY_META[lvl];
                        return meta ? (
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.bg} ${meta.border} ${meta.color}`}>
                            L{lvl}
                          </span>
                        ) : null;
                      })()}
                      {isExperiencedTrack && poiByRefMap.has(String(v.reference || '').toLowerCase()) && (
                        <span
                          className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-extrabold"
                          title="Has UPCI Points of Interpretation ruling"
                        >
                          PoI
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500">{v.division_tag}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => (isSpeaking ? stopSpeech() : speakVerse(v))}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                          isSpeaking
                            ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        {isSpeaking ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                        {isSpeaking ? 'Stop' : 'Read Aloud'}
                      </button>
                      <button
                        onClick={() => {
                          const idx = studyVerses.findIndex((x) => x.id === v.id);
                          if (idx >= 0) setSelectedIdx(idx);
                          setSubTab('memorize');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-semibold"
                      >
                        Memorize
                      </button>
                    </div>
                  </div>
                  <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                    {renderHighlightedText(v)}
                  </p>
                  {isExperiencedTrack && (() => {
                    const versePois = poiByRefMap.get(String(v.reference || '').toLowerCase()) || [];
                    if (!versePois.length) return null;
                    return (
                      <div className="mt-3 rounded-xl bg-amber-950/25 border border-amber-500/35 p-3 space-y-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                          <Scale className="w-3 h-3" /> Points of Interpretation
                        </div>
                        {versePois.map((p) => (
                          <div key={p.id} className="text-xs text-amber-100/95 leading-relaxed">
                            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/20 border border-amber-500/35 text-[10px] font-bold text-amber-200">
                              {p.category}
                            </span>
                            <strong className="text-white">{p.title}:</strong> {p.ruling}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  {(() => {
                    const b = concordance.byVerse?.[v.id];
                    if (!b) return null;
                    const oneList = show1x ? b.oneX : [];
                    const twoList = show2x ? b.twoX : [];
                    const threeList = show3x ? b.threeX : [];
                    if (!oneList.length && !twoList.length && !threeList.length) return null;
                    return (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {oneList.map((w) => (
                          <button
                            key={`1-${w}`}
                            type="button"
                            onClick={() => openCrossRef(w)}
                            className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold hover:bg-amber-500/25"
                            title="1x unique word"
                          >
                            1x: {wordEntryMap.get(w)?.display || w}
                          </button>
                        ))}
                        {twoList.map((w) => (
                          <button
                            key={`2-${w}`}
                            type="button"
                            onClick={() => openCrossRef(w)}
                            className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-semibold hover:bg-sky-500/25"
                            title="2x cross-reference — tap to view both verses"
                          >
                            2x: {wordEntryMap.get(w)?.display || w}
                          </button>
                        ))}
                        {threeList.map((w) => (
                          <button
                            key={`3-${w}`}
                            type="button"
                            onClick={() => openCrossRef(w)}
                            className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[11px] font-semibold hover:bg-violet-500/25"
                            title="3x cross-reference — tap to view all 3 occurrences"
                          >
                            3x: {wordEntryMap.get(w)?.display || w}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2 EMPTY STATE WHEN FILTERED LEVEL HAS 0 VERSES */}
      {subTab === 'memorize' && !currentVerse && levelFilter !== 'all' && (
        <div className="rounded-2xl bg-[#111827] border border-slate-800 p-8 text-center space-y-3">
          <div className="text-sm font-bold text-white">No verses currently at Level {levelFilter}</div>
          <p className="text-xs text-slate-400">Pick another level above or switch back to all verses.</p>
          <button
            type="button"
            onClick={() => {
              setLevelFilter('all');
              setSelectedIdx(0);
            }}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
          >
            Show All Verses
          </button>
        </div>
      )}

      {/* TAB 2: ALL 5 REQUESTED MEMORIZATION METHODS (+ FLASHCARDS) */}
      {subTab === 'memorize' && currentVerse && (
        <div className="space-y-4">
          {/* Method Selector + Verse Picker (Compact 2-Row on Mobile, Full Pills on Desktop) */}
          <div className="md:hidden rounded-2xl bg-[#111827] border border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIdx((i) => (i - 1 + studyVerses.length) % Math.max(1, studyVerses.length))}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white shrink-0"
                aria-label="Previous verse"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                className="flex-1 min-w-0 min-h-[40px] bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
              >
                {studyVerses.map((v, i) => (
                  <option key={v.id} value={i}>
                    {formatVerseRef(v)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSelectedIdx((i) => (i + 1) % Math.max(1, studyVerses.length))}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white shrink-0"
                aria-label="Next verse"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={memMethod}
                onChange={(e) => setMemMethod(e.target.value)}
                className="flex-1 min-w-0 min-h-[40px] bg-[#0b0f19] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
              >
                {MEMORIZATION_METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}{m.id === savedDefaultMethod ? ' ★' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={savingDefaultMethod || memMethod === savedDefaultMethod}
                onClick={() => handleSetDefaultMethod(memMethod)}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1 shrink-0 transition ${
                  memMethod === savedDefaultMethod
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                } disabled:opacity-90`}
                title={memMethod === savedDefaultMethod ? 'This is your default method' : 'Save as default method'}
              >
                <Star className={`w-3.5 h-3.5 ${memMethod === savedDefaultMethod ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
                {memMethod === savedDefaultMethod ? 'Default' : 'Set Default'}
              </button>
            </div>
          </div>

          <div className="hidden md:flex rounded-2xl bg-[#111827] border border-slate-800 p-4 flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {MEMORIZATION_METHODS.map((m) => {
                const isDefault = m.id === savedDefaultMethod;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMemMethod(m.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      memMethod === m.id
                        ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {isDefault && <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />}
                    {m.label}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={savingDefaultMethod || memMethod === savedDefaultMethod}
                onClick={() => handleSetDefaultMethod(memMethod)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                  memMethod === savedDefaultMethod
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-[#0b0f19] hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                } disabled:opacity-90`}
                title={memMethod === savedDefaultMethod ? 'Saved as default method' : 'Make this the default method when Study Hub opens'}
              >
                <Star className={`w-3.5 h-3.5 ${memMethod === savedDefaultMethod ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
                {memMethod === savedDefaultMethod ? 'Default' : 'Set as Default'}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedIdx((i) => (i - 1 + studyVerses.length) % Math.max(1, studyVerses.length))}
                className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                className="bg-[#0b0f19] border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
              >
                {studyVerses.map((v, i) => (
                  <option key={v.id} value={i}>
                    {formatVerseRef(v)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSelectedIdx((i) => (i + 1) % Math.max(1, studyVerses.length))}
                className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Memorization Canvas */}
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-sm font-extrabold">
                {formatVerseRef(currentVerse)}
              </span>
              <button
                onClick={() => (speakingId === currentVerse.id ? stopSpeech() : speakVerse(currentVerse))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
              >
                {speakingId === currentVerse.id ? <Square className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-sky-400" />}
                {speakingId === currentVerse.id ? 'Stop Audio' : 'Listen'}
              </button>
            </div>

            {/* Quick 1x / 2x / 3x Cross-Ref Strip for Current Verse */}
            {(() => {
              const cb = concordance.byVerse?.[currentVerse.id];
              if (!cb || (!cb.oneX.length && !cb.twoX.length && !cb.threeX.length)) return null;
              return (
                <div className="rounded-xl bg-[#0b0f19] border border-slate-800 p-2.5 sm:p-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
                    {divisionScope} Word Refs:
                  </span>
                  {cb.oneX.map((w) => (
                    <button
                      key={`m1-${w}`}
                      type="button"
                      onClick={() => openCrossRef(w)}
                      className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold hover:bg-amber-500/25 shrink-0"
                    >
                      1x: {wordEntryMap.get(w)?.display || w}
                    </button>
                  ))}
                  {cb.twoX.map((w) => (
                    <button
                      key={`m2-${w}`}
                      type="button"
                      onClick={() => openCrossRef(w)}
                      className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-semibold hover:bg-sky-500/25 shrink-0"
                    >
                      2x: {wordEntryMap.get(w)?.display || w}
                    </button>
                  ))}
                  {cb.threeX.map((w) => (
                    <button
                      key={`m3-${w}`}
                      type="button"
                      onClick={() => openCrossRef(w)}
                      className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[11px] font-semibold hover:bg-violet-500/25 shrink-0"
                    >
                      3x: {wordEntryMap.get(w)?.display || w}
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* METHOD 1: PHRASE-CHAINING (10x–15x REPETITION) */}
            {memMethod === 'phrase-chain' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-extrabold text-white">Phrase-Chaining (Stack & Lock)</h4>
                    <p className="text-xs text-slate-400">
                      Say the reference + stacked phrases aloud {targetReps}x: first 5 reps looking, remaining reps blind!
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-400 font-semibold">Reps / Stage:</span>
                    {[10, 12, 15].map((r) => (
                      <button
                        key={r}
                        onClick={() => {
                          setTargetReps(r);
                          setPhraseReps(0);
                        }}
                        className={`px-2.5 py-1 rounded-lg font-bold border ${
                          targetReps === r
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Phrase Stage Progress Dots */}
                <div className="flex flex-wrap items-center gap-2">
                  {phrases.map((_, i) => {
                    const st = i + 1;
                    const done = st < phraseStage || (st === phrases.length && phraseReps >= targetReps);
                    const active = st === phraseStage;
                    return (
                      <button
                        key={i}
                        onClick={() => {
                          setPhraseStage(st);
                          setPhraseReps(0);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                          done
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            : active
                            ? 'bg-indigo-600 border-indigo-400 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-500'
                        }`}
                      >
                        Phrase {st} {done ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>

                {/* Stacked Chain Display (Looking Reps 1-5 vs Blind Reps 6-Target) */}
                {(() => {
                  const isBlindMode = phraseReps >= 5 && !peeking;
                  const stackedText = phrases.slice(0, phraseStage).join(' ');
                  return (
                    <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            phraseReps >= 5
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          }`}
                        >
                          {phraseReps >= 5 ? 'Blind Mode (Say From Memory!)' : 'Looking Mode (Read Aloud)'}
                        </span>
                        <span className="text-xs font-bold text-slate-400">
                          Stage {phraseStage} of {phrases.length}
                        </span>
                      </div>

                      <div className="text-lg sm:text-xl font-semibold leading-relaxed">
                        <span className="text-indigo-400 font-extrabold mr-2">{formatVerseRef(currentVerse)} —</span>
                        <span className={isBlindMode ? 'blur-md select-none text-slate-400 transition' : 'text-white transition'}>
                          {stackedText}
                        </span>
                      </div>

                      {phraseReps >= 5 && (
                        <button
                          type="button"
                          onMouseDown={() => setPeeking(true)}
                          onMouseUp={() => setPeeking(false)}
                          onMouseLeave={() => setPeeking(false)}
                          onTouchStart={() => setPeeking(true)}
                          onTouchEnd={() => setPeeking(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
                        >
                          <Eye className="w-3.5 h-3.5" /> Hold to Peek
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Rep Tap Button / Level Picker Once Chain Is Complete */}
                {phraseStage === phrases.length && phraseReps >= targetReps ? (
                  <div className="rounded-2xl bg-[#0b0f19] border border-emerald-500/40 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-emerald-300">
                          Chain Complete! Choose the mastery level to save:
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {isBeginnerQuizzer
                            ? `Great work practicing ${formatVerseRef(currentVerse)}! Parents set mastery levels for Beginner quizzers.`
                            : `Pick where ${formatVerseRef(currentVerse)} truly is today (learning it for the first time is usually L1 or L2).`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPhraseStage(1);
                          setPhraseReps(0);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-300"
                      >
                        Reset Chain
                      </button>
                    </div>
                    {isBeginnerQuizzer ? (
                      <button
                        type="button"
                        disabled={!effectiveQuizzerId}
                        onClick={() => recordStudyReview('got_it')}
                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-xs font-black text-white transition"
                      >
                        Mark Practiced
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {STUDY_LEVEL_OPTIONS.map((opt) => {
                          const isNow = (progressMap.get(currentVerse.id) ?? 1) === opt.level;
                          return (
                            <button
                              key={opt.level}
                              type="button"
                              disabled={savingLevel || !effectiveQuizzerId}
                              onClick={() => recordStudyLevel(opt.level)}
                              className={`rounded-xl border px-3 py-2.5 text-left transition disabled:opacity-50 ${isNow ? opt.activeCls : opt.cls}`}
                            >
                              <div className="text-xs font-black flex items-center justify-between gap-1">
                                <span>{opt.short} • {opt.label}</span>
                                {isNow && <span className="text-[10px] opacity-90">now</span>}
                              </div>
                              <div className="text-[10px] opacity-80 mt-0.5">{opt.hint}</div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <button
                      onClick={handlePhraseRep}
                      className="w-full sm:flex-1 py-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 active:scale-[0.99] text-white font-black text-base shadow-xl transition"
                    >
                      {`Say Aloud & Tap Rep (${phraseReps} / ${targetReps})`}
                    </button>
                    <button
                      onClick={() => {
                        setPhraseStage(1);
                        setPhraseReps(0);
                      }}
                      className="px-4 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
                    >
                      Reset Chain
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* METHOD 2: WHOLE-VERSE DRILLING */}
            {memMethod === 'whole-verse' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-extrabold text-white">Whole-Verse Drilling</h4>
                    <p className="text-xs text-slate-400">
                      Read the whole verse aloud ~10x, test recall blind, and verify every small word & punctuation mark.
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {['read', 'recall', 'verify'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setWholeStep(st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize border ${
                          wholeStep === st
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {wholeStep === 'read' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 text-lg text-slate-100 leading-relaxed">
                      <span className="text-indigo-400 font-extrabold mr-2">{formatVerseRef(currentVerse)}:</span>
                      {currentVerse.text}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <button
                        onClick={() => {
                          const next = wholeReps + 1;
                          setWholeReps(next);
                          if (next >= 10) setWholeStep('recall');
                        }}
                        className="flex-1 py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm"
                      >
                        Read Out Loud Tap ({wholeReps} / 10)
                      </button>
                      <button
                        onClick={() => setWholeStep('recall')}
                        className="px-5 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
                      >
                        Test Recall Without Looking →
                      </button>
                    </div>
                  </div>
                )}

                {wholeStep === 'recall' && (
                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-amber-300">
                      Type the complete verse from memory (every small word and punctuation mark!):
                    </label>
                    <textarea
                      rows={4}
                      value={wholeTyped}
                      onChange={(e) => setWholeTyped(e.target.value)}
                      placeholder={`Type ${formatVerseRef(currentVerse)} word-for-word...`}
                      className="w-full bg-[#0b0f19] border border-slate-700 focus:border-indigo-500 rounded-xl p-4 text-base text-white focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleVerifyWholeVerse}
                        className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-sm"
                      >
                        Verify Words & Punctuation
                      </button>
                      <button
                        onClick={() => setWholeStep('read')}
                        className="px-4 py-3 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                      >
                        Back to Verse
                      </button>
                    </div>
                  </div>
                )}

                {wholeStep === 'verify' && wholeVerifyResult && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs text-slate-400">Exact Word + Punctuation Accuracy</div>
                          <div className="text-2xl font-black text-white">
                            {wholeVerifyResult.accuracy}%{' '}
                            <span className="text-xs font-normal text-slate-400">
                              ({wholeVerifyResult.exactMatches}/{wholeVerifyResult.total} exact)
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setWholeTyped('');
                            setWholeStep('recall');
                          }}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                        >
                          Try Again
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {isBeginnerQuizzer ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400">
                              Parents set mastery levels for Beginner quizzers.
                            </span>
                            <button
                              type="button"
                              disabled={!effectiveQuizzerId}
                              onClick={() => recordStudyReview('got_it')}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-black text-white"
                            >
                              Mark Practiced
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="text-[11px] font-bold text-slate-300">
                              Choose Level to Save:
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {STUDY_LEVEL_OPTIONS.map((opt) => {
                                const isNow = (progressMap.get(currentVerse.id) ?? 1) === opt.level;
                                return (
                                  <button
                                    key={opt.level}
                                    type="button"
                                    disabled={savingLevel || !effectiveQuizzerId}
                                    onClick={() => recordStudyLevel(opt.level)}
                                    className={`rounded-xl border px-3 py-2 text-left transition disabled:opacity-50 ${isNow ? opt.activeCls : opt.cls}`}
                                  >
                                    <div className="text-xs font-black">{opt.short} • {opt.label}</div>
                                    <div className="text-[10px] opacity-80">{opt.hint}</div>
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 p-4 rounded-2xl bg-[#0b0f19] border border-slate-800">
                      {wholeVerifyResult.results.map((tok, i) => (
                        <span
                          key={i}
                          className={`px-2.5 py-1 rounded-lg text-sm font-semibold border ${
                            tok.status === 'exact'
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : tok.status === 'punct'
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                              : 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                          }`}
                          title={tok.status !== 'exact' ? `Expected "${tok.expected}", typed "${tok.got || '—'}"` : 'Exact match'}
                        >
                          {tok.expected}
                          {tok.status !== 'exact' && (
                            <span className="ml-1.5 text-[10px] opacity-85">
                              (you: {tok.got || '∅'})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* METHOD 3: WRITE-AND-ERASE / FIRST-LETTER PROMPTS */}
            {memMethod === 'write-erase' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-extrabold text-white">Write-and-Erase / First-Letter Prompts</h4>
                    <p className="text-xs text-slate-400">
                      Write out the verse for motor memory, then erase words progressively or drop to initial letters.
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {[
                      { id: 'write', label: 'Write Mode', icon: Pencil },
                      { id: 'erase', label: 'Progressive Erase', icon: Eraser },
                      { id: 'first-letter', label: 'First-Letter Only', icon: Layers }
                    ].map((sm) => {
                      const Icon = sm.icon;
                      return (
                        <button
                          key={sm.id}
                          onClick={() => setWriteSubMode(sm.id)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                            writeSubMode === sm.id
                              ? 'bg-amber-500/25 border-amber-500/50 text-amber-200'
                              : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" /> {sm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {writeSubMode === 'write' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">
                        Live word-by-word motor feedback ({writeTypedWords.length}/{words.length} words)
                      </span>
                      <button
                        onClick={() => setShowWriteGuide((g) => !g)}
                        className="text-xs font-bold text-indigo-400 hover:text-indigo-300"
                      >
                        {showWriteGuide ? 'Hide Text Guide' : 'Show Text Guide'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5 p-4 rounded-xl bg-[#0b0f19] border border-slate-800">
                      {words.map((w, idx) => {
                        const typed = writeTypedWords[idx];
                        const cleanExp = w.replace(/[.,;:!?"'()—–-]/g, '').toLowerCase();
                        const cleanGot = (typed || '').replace(/[.,;:!?"'()—–-]/g, '').toLowerCase();
                        const matched = typed && cleanExp === cleanGot;
                        const wrong = typed && cleanExp !== cleanGot;
                        return (
                          <span
                            key={idx}
                            className={`px-2 py-0.5 rounded text-sm font-medium ${
                              matched
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : wrong
                                ? 'bg-rose-500/20 text-rose-300'
                                : showWriteGuide
                                ? 'text-slate-400'
                                : 'bg-slate-800 text-transparent select-none'
                            }`}
                          >
                            {w}
                          </span>
                        );
                      })}
                    </div>

                    <textarea
                      rows={3}
                      value={writeInput}
                      onChange={(e) => setWriteInput(e.target.value)}
                      placeholder="Write/type the verse out here to lock in motor + visual memory..."
                      className="w-full bg-[#0b0f19] border border-slate-700 focus:border-amber-500 rounded-xl p-3.5 text-sm text-white focus:outline-none"
                    />
                    <div className="flex justify-between items-center">
                      <button
                        onClick={() => setWriteInput('')}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300"
                      >
                        Clear Writing
                      </button>
                      <button
                        onClick={() => setWriteSubMode('erase')}
                        className="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold"
                      >
                        Now Erase Words Progressively →
                      </button>
                    </div>
                  </div>
                )}

                {writeSubMode === 'erase' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-400 mr-1">Erased:</span>
                      {[0, 25, 50, 75, 100].map((pct) => (
                        <button
                          key={pct}
                          onClick={() => {
                            setMaskPercent(pct);
                            setRevealedWords({});
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                            maskPercent === pct
                              ? 'bg-amber-500/25 border-amber-500/50 text-amber-300'
                              : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={maskPercent}
                        onChange={(e) => {
                          setMaskPercent(Number(e.target.value));
                          setRevealedWords({});
                        }}
                        className="ml-2 accent-amber-400"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 text-lg leading-loose bg-[#0b0f19] border border-slate-800 rounded-xl p-4">
                      {words.map((word, idx) => {
                        const isHidden = hiddenSet.has(idx) && !revealedWords[idx];
                        return (
                          <button
                            key={idx}
                            onClick={() => setRevealedWords((p) => ({ ...p, [idx]: !p[idx] }))}
                            className={`px-2 py-1 rounded-lg transition ${
                              isHidden
                                ? 'bg-slate-800 border border-dashed border-slate-600 text-transparent select-none hover:border-amber-400'
                                : 'text-slate-100 hover:bg-slate-800/70'
                            }`}
                          >
                            {word}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {writeSubMode === 'first-letter' && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-400">
                      Recite aloud from initial letters only. Tap any letter chip to reveal/hide the word.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {words.map((word, idx) => {
                        const isRev = Boolean(revealedWords[idx]);
                        const firstChar = word.replace(/^["'‘“]+/, '').slice(0, 1);
                        return (
                          <button
                            key={idx}
                            onClick={() => setRevealedWords((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                            className={`px-3 py-2 rounded-xl font-bold text-base border transition ${
                              isRev
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                                : 'bg-slate-900 border-slate-700 text-indigo-300 hover:border-indigo-400'
                            }`}
                          >
                            {isRev ? word : firstChar}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          const all = {};
                          words.forEach((_, i) => (all[i] = true));
                          setRevealedWords(all);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200"
                      >
                        Reveal All
                      </button>
                      <button
                        onClick={() => setRevealedWords({})}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200"
                      >
                        Hide All
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* METHOD 4: AUDIO & PARTNER CALL-AND-RESPONSE */}
            {memMethod === 'audio-partner' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Self-Recording & Car-Ride Loop */}
                <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                    <Headphones className="w-4 h-4 text-sky-400" />
                    Self-Recording & Car-Ride Loop
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-400">Record Yourself Quoting:</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={toggleRecording}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold ${
                          recording
                            ? 'bg-rose-600 text-white animate-pulse'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        {recording ? 'Stop Recording' : 'Record Voice'}
                      </button>
                      {recordedUrl && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={loopRecording}
                            onChange={(e) => {
                              setLoopRecording(e.target.checked);
                              if (audioElemRef.current) audioElemRef.current.loop = e.target.checked;
                            }}
                          />
                          Loop Playback
                        </label>
                      )}
                    </div>
                    {micError && (
                      <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2">
                        {micError}
                      </div>
                    )}
                    {recordedUrl && (
                      <audio
                        ref={audioElemRef}
                        src={recordedUrl}
                        controls
                        loop={loopRecording}
                        className="w-full h-9 mt-2"
                      />
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-400">
                      Hands-Free Chapter Audio (Car Rides / Chores):
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400">Pause between verses:</span>
                      <select
                        value={pauseBetweenSec}
                        onChange={(e) => setPauseBetweenSec(Number(e.target.value))}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                      >
                        {[2, 3, 4, 5, 6].map((s) => (
                          <option key={s} value={s}>{s}s</option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={chapterLoopRunning ? stopSpeech : startCarRideChapterLoop}
                      className={`w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${
                        chapterLoopRunning
                          ? 'bg-rose-600 text-white'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {chapterLoopRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {chapterLoopRunning
                        ? 'Stop Chapter Audio Loop'
                        : `Play Chapter ${currentVerse.chapter} Hands-Free Loop`}
                    </button>
                  </div>
                </div>

                {/* Partner "Repeat After Me" Call-and-Response */}
                <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                      <Users className="w-4 h-4 text-emerald-400" />
                      Partner "Repeat After Me" Drill
                    </div>
                    <select
                      value={partnerWaitSec}
                      onChange={(e) => setPartnerWaitSec(Number(e.target.value))}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      {[3, 4, 5, 6, 8].map((s) => (
                        <option key={s} value={s}>Repeat Window: {s}s</option>
                      ))}
                    </select>
                  </div>

                  {partnerCountdown > 0 && (
                    <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-200 text-center font-black text-sm animate-pulse">
                      YOUR TURN — REPEAT ALOUD! ({partnerCountdown}s)
                    </div>
                  )}

                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {phrases.map((ph, i) => (
                      <div
                        key={i}
                        onClick={() => {
                          setPartnerActive(true);
                          runPartnerPhrase(i);
                        }}
                        className={`p-3 rounded-xl border text-xs cursor-pointer transition ${
                          partnerActive && partnerIdx === i
                            ? 'bg-indigo-600/25 border-indigo-500 text-white font-bold'
                            : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span className="text-indigo-400 font-mono mr-2">#{i + 1}</span>
                        {ph}
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={togglePartnerDrill}
                      className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold ${
                        partnerActive
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {partnerActive ? 'Stop Drill' : 'Start Call-and-Response'}
                    </button>
                    {partnerActive && partnerIdx + 1 < phrases.length && (
                      <button
                        onClick={() => runPartnerPhrase(partnerIdx + 1)}
                        className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                      >
                        Next Cue →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* METHOD 5: CONTEXT-FIRST PASS */}
            {memMethod === 'context-first' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* 5W Context Hooks Form */}
                <form onSubmit={handleSaveContext} className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-white">5W Context-First Pass</h4>
                    <span className="text-[11px] text-slate-400">Build hooks before rote reps</span>
                  </div>
                  <p className="text-xs text-slate-400 bg-slate-900/80 rounded-xl p-3 border border-slate-800">
                    {currentVerse.text}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      ['who_text', 'Who (Speaker / People)'],
                      ['what_text', 'What (Action / Command)'],
                      ['where_text', 'Where (Location)'],
                      ['when_text', 'When (Timeline)'],
                      ['why_text', 'Why (Purpose / Flow)']
                    ].map(([field, label]) => (
                      <label key={field} className={field === 'why_text' ? 'sm:col-span-2 block' : 'block'}>
                        <span className="text-slate-400 font-semibold">{label}</span>
                        <input
                          value={contextForm[field]}
                          onChange={(e) => setContextForm({ ...contextForm, [field]: e.target.value })}
                          className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                        />
                      </label>
                    ))}
                  </div>
                  <label className="block text-xs">
                    <span className="text-amber-300 font-semibold">Memory Hooks & Tricky Distinctions</span>
                    <textarea
                      rows={2}
                      value={contextForm.hooks_text}
                      onChange={(e) => setContextForm({ ...contextForm, hooks_text: e.target.value })}
                      className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingContext}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                  >
                    <Save className="w-3.5 h-3.5" /> {savingContext ? 'Saving...' : 'Save Context Notes'}
                  </button>
                </form>

                {/* Repeated Words & Similar Verses Watch-Out */}
                <div className="rounded-2xl bg-[#0b0f19] border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    Repeated Words & Similar Verses Watch-Out
                  </div>

                  {contextData?.repeatedInVerse?.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-300">Repeated inside this verse:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {contextData.repeatedInVerse.map((r) => (
                          <span
                            key={r.word}
                            className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-bold"
                          >
                            "{r.word}" ({r.count}x)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-indigo-400" />
                      Verses That Sound Similar (Compare Side-by-Side):
                    </div>
                    {(contextData?.similarVerses || []).length === 0 ? (
                      <div className="text-xs text-slate-500 p-4 rounded-xl bg-slate-900/70 border border-slate-800">
                        No strong word overlap found with other verses in this set.
                      </div>
                    ) : (
                      contextData.similarVerses.map((sv) => (
                        <div key={sv.verse_id} className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-indigo-300">{formatVerseRef(sv)}</span>
                            <div className="flex flex-wrap gap-1">
                              {sv.sharedWords.slice(0, 4).map((w) => (
                                <span key={w} className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                  {w}
                                </span>
                              ))}
                            </div>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">{sv.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* FLASHCARDS (FLIP MODE + AUTO PROGRESS UPDATE) */}
            {memMethod === 'flashcards' && (
              <div className="space-y-5">
                <div
                  onClick={() => setCardFlipped((f) => !f)}
                  className="min-h-[210px] rounded-2xl bg-gradient-to-br from-slate-900 to-[#0f172a] border-2 border-indigo-500/40 p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:border-indigo-400 transition"
                >
                  {!cardFlipped ? (
                    <>
                      <div className="text-xs uppercase tracking-widest text-indigo-400 font-bold mb-2">
                        Quote From Reference
                      </div>
                      <div className="text-3xl font-black text-white">{formatVerseRef(currentVerse)}</div>
                      <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-400">
                        <RotateCw className="w-3.5 h-3.5" /> Tap card to flip & verify
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs uppercase tracking-widest text-emerald-400 font-bold mb-3">
                        {formatVerseRef(currentVerse)}
                      </div>
                      <p className="text-lg sm:text-xl text-slate-100 leading-relaxed max-w-2xl">
                        {currentVerse.text}
                      </p>
                    </>
                  )}
                </div>

                <div className="space-y-2">
                  {isBeginnerQuizzer ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="text-center text-xs text-slate-400">
                        Current: <strong className="text-white">L{progressMap.get(currentVerse.id) ?? 1}</strong> • Parents set mastery levels for Beginner quizzers.
                      </div>
                      <button
                        type="button"
                        disabled={!effectiveQuizzerId}
                        onClick={async () => {
                          await recordStudyReview('got_it');
                          setSelectedIdx((i) => (i + 1) % Math.max(1, studyVerses.length));
                        }}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-black text-white"
                      >
                        Mark Practiced &amp; Next Card
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="text-center text-xs font-semibold text-slate-300">
                        Tap the mastery level to save &amp; go to next card:
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {STUDY_LEVEL_OPTIONS.map((opt) => {
                          const isNow = (progressMap.get(currentVerse.id) ?? 1) === opt.level;
                          return (
                            <button
                              key={opt.level}
                              type="button"
                              disabled={savingLevel || !effectiveQuizzerId}
                              onClick={() => recordStudyLevel(opt.level, { advanceNext: true })}
                              className={`rounded-xl border px-3 py-3 text-left transition disabled:opacity-50 ${isNow ? opt.activeCls : opt.cls}`}
                            >
                              <div className="text-xs font-black flex items-center justify-between gap-1">
                                <span>{opt.short} • {opt.label}</span>
                                {isNow && <span className="text-[10px] opacity-90">now</span>}
                              </div>
                              <div className="text-[10px] opacity-80 mt-0.5">{opt.hint}</div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Universal Quick-Level Bar (always lets you choose L1–L4 while learning) */}
            {effectiveQuizzerId &&
              memMethod !== 'flashcards' &&
              !(memMethod === 'phrase-chain' && phraseStage === phrases.length && phraseReps >= targetReps) && (
                <div className="mt-5 pt-4 border-t border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-300">
                      {isBeginnerQuizzer ? (
                        <>Practice Check for <strong className="text-white">{formatVerseRef(currentVerse)}</strong></>
                      ) : (
                        <>Record Mastery Level for <strong className="text-white">{formatVerseRef(currentVerse)}</strong></>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Current: <strong className="text-white">L{progressMap.get(currentVerse.id) ?? 1}</strong>
                    </span>
                  </div>
                  {isBeginnerQuizzer ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        Parents set mastery levels for Beginner quizzers.
                      </span>
                      <button
                        type="button"
                        onClick={() => recordStudyReview('got_it')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white"
                      >
                        Mark Practiced
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {STUDY_LEVEL_OPTIONS.map((opt) => {
                        const isNow = (progressMap.get(currentVerse.id) ?? 1) === opt.level;
                        return (
                          <button
                            key={opt.level}
                            type="button"
                            disabled={savingLevel}
                            onClick={() => recordStudyLevel(opt.level)}
                            className={`rounded-xl border px-3 py-2 text-left transition disabled:opacity-50 ${isNow ? opt.activeCls : opt.cls}`}
                          >
                            <div className="text-xs font-black flex items-center justify-between gap-1">
                              <span>{opt.short} • {opt.label}</span>
                              {isNow && <span className="text-[10px] opacity-90">now</span>}
                            </div>
                            <div className="text-[10px] opacity-80">{opt.hint}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      {/* TAB 3: CHART WORK, CHAPTER FOLDERS, UNIQUE BEGINNINGS & 1X / 2X / 3X CONCORDANCE */}
      {subTab === 'quickref' && (() => {
        const chartTabs = [
          { id: 'oneX', label: `1x Unique (${concordance.counts?.oneX || 0})`, activeCls: 'bg-amber-500/25 border-amber-500/50 text-amber-200' },
          { id: 'twoX', label: `2x Cross-Ref (${concordance.counts?.twoX || 0})`, activeCls: 'bg-sky-500/25 border-sky-500/50 text-sky-200' },
          { id: 'threeX', label: `3x Cross-Ref (${concordance.counts?.threeX || 0})`, activeCls: 'bg-violet-500/25 border-violet-500/50 text-violet-200' },
          { id: 'uniqueBeginnings', label: `Unique Beginnings A–Z (${uniqueBeginnings.items?.length || 0})`, activeCls: 'bg-emerald-500/25 border-emerald-500/50 text-emerald-200' },
          { id: 'numbers', label: `Numbers (${(quickRef.numbers || []).length})` },
          { id: 'people', label: `People (${(quickRef.people || []).length})` },
          { id: 'places', label: `Places (${(quickRef.places || []).length})` },
          { id: 'lists', label: `Lists (${(quickRef.lists || []).length})` },
          ...(isSeniorTrack
            ? [
                { id: 'questions', label: `Questions (?) (${(quickRef.questions || []).length})`, activeCls: 'bg-rose-500/25 border-rose-500/50 text-rose-200' },
                { id: 'quotes', label: `Direct Quotes (${(quickRef.quotes || []).length})`, activeCls: 'bg-cyan-500/25 border-cyan-500/50 text-cyan-200' },
                { id: 'exclamations', label: `Exclamations & Selah (${(quickRef.exclamations || []).length})`, activeCls: 'bg-fuchsia-500/25 border-fuchsia-500/50 text-fuchsia-200' }
              ]
            : []),
          ...(isExperiencedTrack
            ? [
                { id: 'poi', label: `Points of Interpretation (${(poiData.entries || []).length})`, activeCls: 'bg-amber-500/25 border-amber-500/50 text-amber-200' }
              ]
            : [])
        ];

        const qLower = concordanceSearch.trim().toLowerCase();

        const groupItemsByChapter = (items, getChapterMeta) => {
          const folderMap = new Map();
          for (const item of items) {
            const meta = getChapterMeta(item);
            const key = `${meta.book} ${meta.chapter}`;
            if (!folderMap.has(key)) {
              folderMap.set(key, {
                key,
                book: meta.book,
                chapter: Number(meta.chapter) || 0,
                items: []
              });
            }
            folderMap.get(key).items.push(item);
          }
          return [...folderMap.values()].sort(
            (a, b) => a.book.localeCompare(b.book) || a.chapter - b.chapter
          );
        };

        const toggleFolder = (key) => {
          setExpandedFolders((prev) => ({
            ...prev,
            [key]: !(prev[key] ?? true)
          }));
        };

        const setAllFoldersExpanded = (keys, expand) => {
          const next = { ...expandedFolders };
          for (const k of keys) next[k] = expand;
          setExpandedFolders(next);
        };

        // Precompute current view's folders & Expand/Collapse bar keys
        let activeFolderKeys = [];
        let ubFiltered = [];
        let ubLetterCounts = {};
        let concFiltered = [];
        let concBadgeMeta = null;
        let concChapterFolders = [];
        let refFiltered = [];
        let refChapterFolders = [];

        if (quickRefFilter === 'uniqueBeginnings') {
          const allUb = uniqueBeginnings.items || [];
          for (const item of allUb) {
            ubLetterCounts[item.firstLetter] = (ubLetterCounts[item.firstLetter] || 0) + 1;
          }
          ubFiltered = allUb.filter((item) => {
            if (ubLetterFilter !== 'ALL' && item.firstLetter !== ubLetterFilter) return false;
            if (!qLower) return true;
            return (
              item.uniqueBeginning.toLowerCase().includes(qLower) ||
              item.reference.toLowerCase().includes(qLower) ||
              item.fullText.toLowerCase().includes(qLower)
            );
          });
          if (chartViewMode === 'folders') {
            refChapterFolders = groupItemsByChapter(ubFiltered, (it) => ({ book: it.book, chapter: it.chapter }));
            activeFolderKeys = refChapterFolders.map((f) => `ub:${f.key}`);
          }
        } else if (['oneX', 'twoX', 'threeX'].includes(quickRefFilter)) {
          const sourceList = concordance[quickRefFilter] || [];
          concFiltered = qLower
            ? sourceList.filter(
                (e) =>
                  e.word.includes(qLower) ||
                  e.refs.some((r) => r.reference.toLowerCase().includes(qLower) || r.text.toLowerCase().includes(qLower))
              )
            : sourceList;
          concBadgeMeta =
            quickRefFilter === 'oneX'
              ? { label: '1x', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40', hl: 'bg-amber-500/30 text-amber-200 px-1 rounded font-bold' }
              : quickRefFilter === 'twoX'
              ? { label: '2x', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40', hl: 'bg-sky-500/30 text-sky-200 px-1 rounded font-bold' }
              : { label: '3x', cls: 'bg-violet-500/20 text-violet-300 border-violet-500/40', hl: 'bg-violet-500/30 text-violet-200 px-1 rounded font-bold' };

          if (chartViewMode === 'folders') {
            const chapterOccurrences = [];
            for (const entry of concFiltered) {
              const seenChap = new Set();
              for (const r of entry.refs) {
                const cKey = `${r.book} ${r.chapter}`;
                if (!seenChap.has(cKey)) {
                  seenChap.add(cKey);
                  chapterOccurrences.push({ entry, refHit: r, book: r.book, chapter: r.chapter });
                }
              }
            }
            concChapterFolders = groupItemsByChapter(chapterOccurrences, (x) => ({ book: x.book, chapter: x.chapter }));
            activeFolderKeys = concChapterFolders.map((f) => `${quickRefFilter}:${f.key}`);
          }
        } else {
          const rawRefList = quickRef[quickRefFilter] || [];
          refFiltered = qLower
            ? rawRefList.filter(
                (entry) =>
                  String(entry.item || '').toLowerCase().includes(qLower) ||
                  String(entry.reference || '').toLowerCase().includes(qLower) ||
                  String(entry.snippet || '').toLowerCase().includes(qLower)
              )
            : rawRefList;
          if (chartViewMode === 'folders') {
            refChapterFolders = groupItemsByChapter(refFiltered, (e) => ({
              book: e.book || String(e.reference || '').split(' ')[0] || 'Material',
              chapter: e.chapter || Number(String(e.reference || '').split(' ')[1]?.split(':')[0]) || 0
            }));
            activeFolderKeys = refChapterFolders.map((f) => `${quickRefFilter}:${f.key}`);
          }
        }

        const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

        return (
          <div className="space-y-4">
            {/* Track Badge + Search + Chapter Folders / List View Controls */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                    isSeniorTrack
                      ? 'bg-violet-500/20 border-violet-500/40 text-violet-200'
                      : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                  }`}
                >
                  {isSeniorTrack
                    ? 'Senior Division Chart Work (Intermediate / Experienced)'
                    : 'Junior Division Chart Work (Beginner / Junior)'}
                </span>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  {isSeniorTrack
                    ? 'Includes Questions (?), Direct Quotes & Exclamations'
                    : 'Tailored Junior study tabs'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={concordanceSearch}
                    onChange={(e) => setConcordanceSearch(e.target.value)}
                    placeholder="Filter chart work, phrase, or ref..."
                    className="w-full bg-[#0b0f19] border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="inline-flex bg-[#0b0f19] border border-slate-700 rounded-xl p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setChartViewMode('folders')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      chartViewMode === 'folders'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Chapter Folders
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartViewMode('list')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      chartViewMode === 'list'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" /> List View
                  </button>
                </div>

                {chartViewMode === 'folders' && activeFolderKeys.length > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAllFoldersExpanded(activeFolderKeys, true)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300"
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllFoldersExpanded(activeFolderKeys, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300"
                    >
                      Collapse All
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {chartTabs.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => {
                    setQuickRefFilter(cat.id);
                    setShowAllConcordance(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                    quickRefFilter === cat.id
                      ? cat.activeCls || 'bg-indigo-600/25 border-indigo-500/50 text-indigo-300'
                      : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* UNIQUE BEGINNINGS A–Z VIEW */}
            {quickRefFilter === 'uniqueBeginnings' && (
              <div className="space-y-4">
                {/* A-Z Letter Jump Bar */}
                <div className="rounded-xl bg-[#111827] border border-slate-800 p-2.5 flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setUbLetterFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition ${
                      ubLetterFilter === 'ALL'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#0b0f19] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    All ({uniqueBeginnings.items?.length || 0})
                  </button>
                  {ALPHABET.map((letter) => {
                    const cnt = ubLetterCounts[letter] || 0;
                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={cnt === 0}
                        onClick={() => setUbLetterFilter(letter)}
                        className={`w-7 h-7 rounded-lg text-xs font-extrabold transition ${
                          ubLetterFilter === letter
                            ? 'bg-emerald-600 text-white'
                            : cnt > 0
                            ? 'bg-[#0b0f19] text-slate-300 hover:text-white border border-slate-800'
                            : 'bg-slate-900/40 text-slate-700 cursor-not-allowed'
                        }`}
                        title={`${letter}: ${cnt} verses`}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>

                {ubFiltered.length === 0 ? (
                  <div className="text-xs text-slate-500 p-6 text-center rounded-xl bg-[#111827] border border-slate-800">
                    No unique beginnings match this filter.
                  </div>
                ) : chartViewMode === 'folders' ? (
                  <div className="space-y-3">
                    {refChapterFolders.map((folder) => {
                      const fKey = `ub:${folder.key}`;
                      const isOpen = expandedFolders[fKey] ?? true;
                      return (
                        <div key={fKey} className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleFolder(fKey)}
                            className="w-full px-4 py-3 bg-[#0f172a] hover:bg-slate-800/70 flex items-center justify-between text-left transition"
                          >
                            <div className="flex items-center gap-2.5">
                              {isOpen ? (
                                <FolderOpen className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <Folder className="w-4 h-4 text-slate-400" />
                              )}
                              <span className="text-sm font-extrabold text-white">{folder.key}</span>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                                {folder.items.length} {folder.items.length === 1 ? 'verse' : 'verses'}
                              </span>
                            </div>
                            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {isOpen && (
                            <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {folder.items.map((item) => (
                                <div
                                  key={`ub-f-${item.verse_id}`}
                                  className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-xs font-extrabold">
                                        {formatVerseRef(item)}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                                        {item.wordCount}w
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => jumpToMemorizeVerseId(item.verse_id)}
                                      className="text-[11px] font-semibold text-emerald-400 hover:underline"
                                    >
                                      Memorize →
                                    </button>
                                  </div>
                                  <p className="text-xs leading-relaxed">
                                    <span className="font-extrabold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/30">
                                      {item.uniqueBeginning}
                                    </span>
                                    {item.remainderText && (
                                      <span className="text-slate-400"> {item.remainderText}</span>
                                    )}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ubFiltered.map((item) => (
                      <div
                        key={`ub-l-${item.verse_id}`}
                        className="rounded-xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-extrabold">
                              {item.wordCount} {item.wordCount === 1 ? 'word' : 'words'}
                            </span>
                            <button
                              type="button"
                              onClick={() => jumpToMemorizeVerseId(item.verse_id)}
                              className="px-2 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-xs font-bold"
                            >
                              {formatVerseRef(item)}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => jumpToMemorizeVerseId(item.verse_id)}
                            className="text-[11px] font-semibold text-emerald-400 hover:underline"
                          >
                            Memorize →
                          </button>
                        </div>
                        <p className="text-xs sm:text-sm leading-relaxed">
                          <span className="font-extrabold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/30">
                            {item.uniqueBeginning}
                          </span>
                          {item.remainderText && (
                            <span className="text-slate-400"> {item.remainderText}</span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 1X / 2X / 3X CONCORDANCE (CHAPTER FOLDERS OR LIST VIEW) */}
            {['oneX', 'twoX', 'threeX'].includes(quickRefFilter) && (
              chartViewMode === 'folders' ? (
                <div className="space-y-3">
                  {concChapterFolders.length === 0 ? (
                    <div className="text-xs text-slate-500 p-6 text-center rounded-xl bg-[#111827] border border-slate-800">
                      No matching {concBadgeMeta.label} words found in {divisionScope}.
                    </div>
                  ) : (
                    concChapterFolders.map((folder) => {
                      const fKey = `${quickRefFilter}:${folder.key}`;
                      const isOpen = expandedFolders[fKey] ?? true;
                      return (
                        <div key={fKey} className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleFolder(fKey)}
                            className="w-full px-4 py-3 bg-[#0f172a] hover:bg-slate-800/70 flex items-center justify-between text-left transition"
                          >
                            <div className="flex items-center gap-2.5">
                              {isOpen ? (
                                <FolderOpen className="w-4 h-4 text-amber-400" />
                              ) : (
                                <Folder className="w-4 h-4 text-slate-400" />
                              )}
                              <span className="text-sm font-extrabold text-white">{folder.key}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${concBadgeMeta.cls}`}>
                                {folder.items.length} {concBadgeMeta.label} words
                              </span>
                            </div>
                            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {isOpen && (
                            <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {folder.items.map(({ entry, refHit }) => (
                                <div
                                  key={`${fKey}-${entry.word}-${refHit.verse_id}`}
                                  className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setXrefWord(entry)}
                                      className="text-sm font-extrabold text-white hover:text-indigo-300 transition text-left"
                                    >
                                      {entry.display}
                                    </button>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setXrefWord(entry)}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${concBadgeMeta.cls}`}
                                        title="View all cross-references"
                                      >
                                        {concBadgeMeta.label} • {entry.verseCount}v
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => jumpToMemorizeVerseId(refHit.verse_id)}
                                        className="text-[11px] font-bold text-indigo-300 hover:underline"
                                      >
                                        {formatVerseRef(refHit)} →
                                      </button>
                                    </div>
                                  </div>
                                  <p className="text-xs text-slate-300 leading-relaxed">
                                    {renderSingleWordHighlight(refHit.text, entry.word, concBadgeMeta.hl)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                (() => {
                  const visible = showAllConcordance || qLower ? concFiltered : concFiltered.slice(0, 90);
                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {visible.map((entry) => (
                          <div
                            key={`${quickRefFilter}-${entry.word}`}
                            className="rounded-xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-4 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setXrefWord(entry)}
                                className="text-base font-extrabold text-white hover:text-indigo-300 transition text-left"
                              >
                                {entry.display}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${concBadgeMeta.cls}`}>
                                  {concBadgeMeta.label} ({entry.verseCount} {entry.verseCount === 1 ? 'verse' : 'verses'})
                                </span>
                              </div>
                            </div>

                            <div className="space-y-2">
                              {entry.refs.map((r) => (
                                <div
                                  key={`${entry.word}-${r.verse_id}`}
                                  className="rounded-lg bg-[#0b0f19] border border-slate-800/90 p-2.5 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-indigo-300">
                                      {formatVerseRef(r)}
                                      {r.occurrencesInVerse > 1 && (
                                        <span className="ml-1.5 text-[10px] text-slate-400">
                                          ({r.occurrencesInVerse}x in verse)
                                        </span>
                                      )}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => jumpToMemorizeVerseId(r.verse_id)}
                                      className="text-[11px] font-semibold text-emerald-400 hover:underline"
                                    >
                                      Memorize →
                                    </button>
                                  </div>
                                  <p className="text-slate-300 leading-relaxed">
                                    {renderSingleWordHighlight(r.text, entry.word, concBadgeMeta.hl)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>

                      {concFiltered.length === 0 && (
                        <div className="text-xs text-slate-500 p-6 text-center">
                          No matching {concBadgeMeta.label} words found in {divisionScope}.
                        </div>
                      )}

                      {!showAllConcordance && !qLower && concFiltered.length > visible.length && (
                        <div className="text-center pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAllConcordance(true)}
                            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
                          >
                            Show All {concFiltered.length} Words
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              )
            )}

            {/* POINTS OF INTERPRETATION (EXPERIENCED DIVISION) */}
            {quickRefFilter === 'poi' && isExperiencedTrack && (() => {
              const allEntries = poiData.entries || [];
              const filteredPoi = qLower
                ? allEntries.filter(
                    (e) =>
                      (e.reference || '').toLowerCase().includes(qLower) ||
                      (e.title || '').toLowerCase().includes(qLower) ||
                      (e.category || '').toLowerCase().includes(qLower) ||
                      (e.ruling || '').toLowerCase().includes(qLower)
                  )
                : allEntries;
              const verseIdByRef = new Map(
                verses.map((v) => [String(v.reference || '').toLowerCase(), v.id])
              );
              const openPoiDoc = (docObj, inline = false) => {
                const token = getAuthToken();
                const url = `/api/poi/documents/${docObj.id}/download?${inline ? 'inline=1&' : ''}${token ? `token=${encodeURIComponent(token)}` : ''}`;
                if (inline) window.open(url, '_blank', 'noopener,noreferrer');
                else window.location.href = url;
              };

              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(poiData.seasons || []).map((s) => (
                      <div key={s.season} className="rounded-xl bg-[#111827] border border-amber-500/30 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-white">
                            {s.season} Season (&ldquo;{s.theme}&rdquo;)
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-bold">
                            {s.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{s.summary}</p>
                        <div className="flex flex-wrap gap-2">
                          {(s.links || []).map((lnk) => (
                            <a
                              key={lnk.url}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0b0f19] hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-indigo-300"
                            >
                              {lnk.label} <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {(poiData.documents || []).length > 0 && (
                    <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-2">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                        Uploaded PoI Documents
                      </div>
                      <div className="space-y-2">
                        {poiData.documents.map((docObj) => (
                          <div
                            key={docObj.id}
                            className="rounded-lg bg-[#0b0f19] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {docObj.title || docObj.filename} ({docObj.season})
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {docObj.filename} • {docObj.format.toUpperCase()}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {docObj.format === 'pdf' && (
                                <button
                                  type="button"
                                  onClick={() => openPoiDoc(docObj, true)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200"
                                >
                                  View
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openPoiDoc(docObj, false)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-[11px] font-bold text-white"
                              >
                                <Download className="w-3 h-3" /> Download
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {filteredPoi.length === 0 ? (
                      <div className="rounded-xl bg-[#111827] border border-slate-800 p-6 text-center text-xs text-slate-500">
                        No Points of Interpretation matched your search.
                      </div>
                    ) : (
                      filteredPoi.map((entry) => {
                        const matchedVid = entry.reference
                          ? verseIdByRef.get(String(entry.reference).toLowerCase())
                          : null;
                        return (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {entry.reference && (
                                  <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-[10px] font-extrabold">
                                    {entry.reference}
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-bold">
                                  {entry.category}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-semibold">
                                  {entry.season}
                                </span>
                              </div>
                              {matchedVid && (
                                <button
                                  type="button"
                                  onClick={() => jumpToMemorizeVerseId(matchedVid)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 text-[11px] font-bold"
                                >
                                  Study Verse
                                </button>
                              )}
                            </div>
                            <div className="text-xs sm:text-sm font-extrabold text-white">{entry.title}</div>
                            <p className="text-xs text-slate-300 leading-relaxed">{entry.ruling}</p>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()}

            {/* CHART WORK CATEGORIES (NUMBERS, PEOPLE, PLACES, LISTS, SENIOR QUESTIONS/QUOTES/EXCLAMATIONS) */}
            {quickRefFilter !== 'uniqueBeginnings' && quickRefFilter !== 'poi' && !['oneX', 'twoX', 'threeX'].includes(quickRefFilter) && (
              chartViewMode === 'folders' ? (
                <div className="space-y-3">
                  {refChapterFolders.length === 0 ? (
                    <div className="text-xs text-slate-500 p-6 text-center rounded-xl bg-[#111827] border border-slate-800">
                      No entries detected in this category yet.
                    </div>
                  ) : (
                    refChapterFolders.map((folder) => {
                      const fKey = `${quickRefFilter}:${folder.key}`;
                      const isOpen = expandedFolders[fKey] ?? true;
                      return (
                        <div key={fKey} className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleFolder(fKey)}
                            className="w-full px-4 py-3 bg-[#0f172a] hover:bg-slate-800/70 flex items-center justify-between text-left transition"
                          >
                            <div className="flex items-center gap-2.5">
                              {isOpen ? (
                                <FolderOpen className="w-4 h-4 text-sky-400" />
                              ) : (
                                <Folder className="w-4 h-4 text-slate-400" />
                              )}
                              <span className="text-sm font-extrabold text-white">{folder.key}</span>
                              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold">
                                {folder.items.length} {folder.items.length === 1 ? 'item' : 'items'}
                              </span>
                            </div>
                            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {isOpen && (
                            <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {folder.items.map((entry, idx) => (
                                <div
                                  key={`${fKey}-${entry.verse_id}-${entry.item}-${idx}`}
                                  className="rounded-xl bg-[#0b0f19] border border-slate-800 p-3.5 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-extrabold text-amber-300">{entry.item}</span>
                                    <button
                                      type="button"
                                      onClick={() => jumpToMemorizeVerseId(entry.verse_id)}
                                      className="px-2 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-xs font-bold shrink-0"
                                    >
                                      {formatVerseRef(entry)}
                                    </button>
                                  </div>
                                  <p className="text-xs text-slate-400 leading-relaxed">{entry.snippet}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {refFiltered.map((entry, idx) => (
                    <div
                      key={`${entry.verse_id}-${entry.item}-${idx}`}
                      className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-amber-300">{entry.item}</span>
                        <button
                          type="button"
                          onClick={() => jumpToMemorizeVerseId(entry.verse_id)}
                          className="px-2 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-xs font-bold shrink-0"
                        >
                          {formatVerseRef(entry)}
                        </button>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{entry.snippet}</p>
                    </div>
                  ))}
                  {refFiltered.length === 0 && (
                    <div className="text-xs text-slate-500 p-6">No entries detected in this category yet.</div>
                  )}
                </div>
              )
            )}
          </div>
        );
      })()}

      {/* Cross-Reference Drawer / Modal for Any 1x / 2x / 3x Word */}
      {xrefWord && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setXrefWord(null)}
        >
          <div
            className="bg-[#111827] border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-[#0f172a]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold text-white">“{xrefWord.display}”</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${
                    xrefWord.count === 1
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : xrefWord.count === 2
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                      : 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                  }`}
                >
                  {xrefWord.count}x {xrefWord.count === 1 ? 'Unique Jump Word' : 'Cross-Reference'}
                </span>
                <span className="text-xs text-slate-400">
                  {divisionScope === 'All' ? 'All Material' : `${divisionScope} Division`} • {concordance.totalVerses} verses
                </span>
              </div>
              <button
                type="button"
                onClick={() => setXrefWord(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
              {xrefWord.refs.map((r) => {
                const hlCls =
                  xrefWord.count === 1
                    ? 'bg-amber-500/30 text-amber-200 px-1 rounded font-bold'
                    : xrefWord.count === 2
                    ? 'bg-sky-500/30 text-sky-200 px-1 rounded font-bold'
                    : 'bg-violet-500/30 text-violet-200 px-1 rounded font-bold';
                return (
                  <div
                    key={r.verse_id}
                    className="rounded-xl bg-[#0b0f19] border border-slate-800 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-xs font-extrabold">
                        {formatVerseRef(r)}
                        {r.occurrencesInVerse > 1 && ` (${r.occurrencesInVerse}x in verse)`}
                      </span>
                      <button
                        type="button"
                        onClick={() => jumpToMemorizeVerseId(r.verse_id)}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                      >
                        Practice in Memorize
                      </button>
                    </div>
                    <p className="text-sm text-slate-100 leading-relaxed">
                      {renderSingleWordHighlight(r.text, xrefWord.word, hlCls)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
