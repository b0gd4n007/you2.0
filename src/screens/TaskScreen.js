// TaskScreen.js
// Main screen for managing tasks and logs.  This implementation
// decomposes the original monolithic component into a set of hooks
// and utility modules.  It retains the core features: nested task
// hierarchy with reorder/promote, context menu with date picking and
// focus, a simple logs page, and an AI/voice assisted input bar.

import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

// OpenAI voice-to-text uses local recording via expo-av
import { Audio } from 'expo-av';
import ContextMenu from '../components/ContextMenu';
import HeaderTabs from '../components/HeaderTabs';
import LogsPanel from '../components/LogsPanel';
import SevenDayTodayView from '../components/SevenDayTodayView';
import ThreadList from '../components/ThreadList';
import { runCrudTests } from '../dev/crudTests';
import useLogs from '../hooks/useLogs';
import useSettings from '../hooks/useSettings';
import { appendThreadMessage, loadChatState } from '../lib/chatStorage';
import { askAIToEdit } from '../services/AImagic';
import { getChatReply, shouldSaveToMemory } from '../services/chatReply';
import { chatMagic } from '../services/chatMagic';
import { updateThreadSummary } from '../services/memoryMagic';
import { transcribeAudioUri } from '../services/openaiTranscribe';
import styles from '../styles';
import {
  adaptAIMagicToReducer,
  applyEditInstructionToThreads,
} from '../utils/aiReducerHelpers';
import {
  extractLocalClauseForTitle,
  inferDateDirectiveFromText
} from '../utils/dateUtils';

import {
  canMoveDown as canMoveDownItem,
  canMoveUp as canMoveUpItem,
  getNodeRef,
  moveBy as moveByTree,
  moveToBottom as moveToBottomTree,
  moveToTop as moveToTopTree
} from '../utils/treeUtils';

// (Old) device speech recognition hook removed for now.

// Task actions consolidate common mutations into reusable helpers
import {
  addItem as addItemAction,
  deleteItem as deleteItemAction,
  promoteItem as promoteItemAction,
  renameItem as renameItemAction,
  setCompleteBy as setCompleteByAction,
  setTargetDate as setTargetDateAction,
  toggleCompletion as toggleCompletionAction,
} from '../utils/taskActions';

// Voice functionality is handled by the useVoice hook.  No direct
// import of react-native-voice here.

const SCREEN_W = Dimensions.get('window').width;


// --- Chat UI mocks (logic later) ----------------------------------------------
const MOCK_CHAT_THREADS = [
  { id: 'main', label: 'Main' },
  { id: 'build', label: 'Build' },
  { id: 'life', label: 'Life' },
  { id: 'boxing', label: 'Boxing' },
  { id: 'random', label: 'Random' },
  { id: 'notes', label: 'Notes' },
];

const MOCK_CHAT_MODES = ['Default', 'Coach', 'Brutal', 'Soft', 'Founder', 'Zen'];
const MOCK_CHAT_MODELS = ['GPT', 'Claude', 'Gemini'];


// --- "Alive" test reply (no extra API call) ---------------------------------
// Lightweight heuristics so the AI chat says something useful after editing tasks.
// This is just for vibe-testing. Replace later with a real model reply if you want.
const buildTestAssistantReply = ({ instruction, changed, plan }) => {
  const instr = String(instruction || '').trim();
  const lower = instr.toLowerCase();

  const uniqTitles = [];
  if (Array.isArray(plan)) {
    for (const p of plan) {
      const t = (p?.title || p?.old_title || p?.parent_title || '').trim();
      if (t && !uniqTitles.includes(t)) uniqTitles.push(t);
      if (uniqTitles.length >= 3) break;
    }
  }

  // Pick a "do this next" item (best-effort).
  const nextPick =
    uniqTitles[0] ||
    (Array.isArray(plan) && plan.find((p) => p?.action === 'add')?.title) ||
    null;

  const changeCount = Number.isFinite(changed) ? changed : 0;
  const didChange = changeCount > 0;

  // Base status line
  let status = didChange
    ? `Done. I applied ${changeCount} change${changeCount === 1 ? '' : 's'}.`
    : 'I didn’t apply any task changes.';

  // Advice buckets (intentionally dumb/simple)
  let tip = 'Next move: pick the smallest actionable subtask and knock it out.';
  if (/(holiday|trip|flight|hotel|barcelona|travel|packing)/i.test(lower)) {
    tip =
      'Travel tip: lock dates + neighborhood first, then book flights/hotel. Keep passport + baggage rules at the top.';
  } else if (/(cv|resume|linkedin|recruiter|interview|job|apply|applications)/i.test(lower)) {
    tip =
      'Job tip: tailor headline + add 3 quantified wins, then send outreach immediately (don’t “finish CV forever”).';
  } else if (/(boxing|crossfit|run|workout|training|cardio)/i.test(lower)) {
    tip =
      'Training tip: keep it boring: 1 conditioning block + 1 skill block. Consistency beats heroic sessions.';
  } else if (/(budget|money|rent|bills|expenses|cost)/i.test(lower)) {
    tip =
      'Money tip: list the top 3 costs and cap them. If you can’t name them, you can’t control them.';
  }

  const focusLine = nextPick ? `Start with: “${nextPick}”.` : '';

  // If nothing changed, nudge for clearer phrasing.
  const nudge = !didChange
    ? 'Try mentioning the exact item title (or “under X add Y”).'
    : '';

  return [status, tip, focusLine, nudge].filter(Boolean).join(' ');
};




// --- AI-free end-of-message corrections (human-style) -------------------------
// People talk like: "…and change Passport to 1st January 3pm." after dumping a plan.
// We support that without round-tripping to AI.

const _scoreTitleMatch = (needle, hay) => {
  const n = String(needle || '').trim().toLowerCase();
  const h = String(hay || '').trim().toLowerCase();
  if (!n || !h) return 0;
  if (h === n) return 3;
  if (h.startsWith(n) || n.startsWith(h)) return 2;
  if (h.includes(n) || n.includes(h)) return 1;
  return 0;
};

const findAnyNodePathByTitle = (threadsObj, title) => {
  const needle = String(title || '').trim();
  if (!needle) return null;

  let best = null; // { level, path, score }
  for (const level of Object.keys(threadsObj || {})) {
    const arr = Array.isArray(threadsObj[level]) ? threadsObj[level] : [];
    const dfs = (node, path) => {
      const score = _scoreTitleMatch(needle, node?.text);
      if (score > 0 && (!best || score > best.score)) best = { level, path, score };
      const kids = Array.isArray(node?.steps) ? node.steps : [];
      for (let i = 0; i < kids.length; i++) dfs(kids[i], [...path, i]);
    };
    for (let i = 0; i < arr.length; i++) dfs(arr[i], [i]);
  }
  return best ? { level: best.level, path: best.path } : null;
};

const extractChangeClauses = (raw) => {
  const s = String(raw || ' ');
  const out = [];

  // Handles:
  // "and change Passport for 1st January 3pm"
  // "actually change Mock interview to 25 December 6pm"
  // "no, set Packing to tomorrow 3pm"
  const re =
    /(?:^|[.;]\s*|\band\s+|\bactually\s+|\bno[, ]\s*)(?:change|set|move|reschedule|update)\s+([a-z0-9][^,.;]*?)\s+(?:to|for|on|at)\s+([^.;]+)(?=\.|;|$)/gi;

  let m;
  while ((m = re.exec(s))) {
    const title = String(m[1] || '').trim();
    const dateText = String(m[2] || '').trim();
    if (title && dateText) out.push({ title, dateText });
  }
  return out;
};

const applyTrailingChangeClauses = (raw, stateObj) => {
  const clauses = extractChangeClauses(raw);
  if (!clauses.length) return stateObj;

  let updated = stateObj;

  for (const c of clauses) {
    const hit = findAnyNodePathByTitle(updated, c.title);
    if (!hit) continue;

    const nodeRef = getNodeRef(updated, hit.level, hit.path);

    // Include title so "by" can be detected.
    const inf = inferDateDirectiveFromText(`${c.title} ${c.dateText}`);
    if (typeof inf?.ts !== 'number') continue;

    const clauseLower = `${c.title} ${c.dateText}`.toLowerCase();
    const wantsDeadline = clauseLower.includes(' by ') || clauseLower.startsWith('by ');
    const alreadyDeadline = nodeRef && (nodeRef.completeBy != null || nodeRef.completeByAllDay != null);

    if (wantsDeadline || alreadyDeadline) {
      updated = applyEditInstructionToThreads(
        {
          action: 'set_complete_by',
          level: hit.level,
          path: hit.path,
          completeBy: inf.ts,
          allDay: !!inf.allDay,
        },
        updated,
      );
    } else {
      updated = applyEditInstructionToThreads(
        {
          action: 'set_target',
          level: hit.level,
          path: hit.path,
          targetDate: inf.ts,
          allDay: !!inf.allDay,
        },
        updated,
      );
    }
  }

  return updated;
};

// -----------------------------------------------------------------------------
export default function TaskScreen({ navigation }) {
  const { settings } = useSettings();
  // threads keyed by level
  const [threads, setThreads] = useState({ baseline: [], execution: [], creative: [] });
  const [expandedThreads, setExpandedThreads] = useState({}); // key: `${level}-${index}` => boolean
  const [collapsedSteps, setCollapsedSteps] = useState({}); // key: path string => boolean
  const [moveMode, setMoveMode] = useState(false);
  const [page, setPage] = useState(0);
  const scrollRef = useRef();
  const PAGE_BACKGROUNDS = ['#dde7ff', '#e4e7ff', '#f2ece1']; // Today, All, Logs
  const currentBg = PAGE_BACKGROUNDS[page] || PAGE_BACKGROUNDS[0];
  // Context menu state
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState({ x: 24, y: 120 });
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [selectedPath, setSelectedPath] = useState(null);
  // Rename modal
  const [editVisible, setEditVisible] = useState(false);
  const [editText, setEditText] = useState('');
  // Subtask target (where manual input will be added)
  const [targetLevel, setTargetLevel] = useState(null);
  const [targetPath, setTargetPath] = useState(null);
  // AI state
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState('');
  // Chat overlay
  const [chatVisible, setChatVisible] = useState(false);
  const [chatThreads, setChatThreads] = useState(MOCK_CHAT_THREADS);
  const [activeChatThread, setActiveChatThread] = useState(MOCK_CHAT_THREADS[0].id);
  const [activeChatMode, setActiveChatMode] = useState(MOCK_CHAT_MODES[0]);
  const [activeChatModel, setActiveChatModel] = useState(MOCK_CHAT_MODELS[0]);
  // Each thread remembers its last selected model + mode.
  const [chatThreadPrefs, setChatThreadPrefs] = useState({});
  const [autoplayEnabled, setAutoplayEnabled] = useState(false);
  const [chatByThread, setChatByThread] = useState({});
  const chatScrollRef = useRef(null);

  // --- OpenAI voice-to-text (minimal): tap mic to start, tap Done to stop + autosend
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false); // stopping/transcribing
  const voiceRecRef = useRef(null);
  // Manual input
  const [manualText, setManualText] = useState('');
  // Date/time picker
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerDate, setPickerDate] = useState(new Date());
  const [pickerLevel, setPickerLevel] = useState(null);
  const [pickerPath, setPickerPath] = useState(null);
  const [pickerMode, setPickerMode] = useState('date');
  const [pickerKind, setPickerKind] = useState('targetDate'); // 'targetDate' | 'completeBy'

  // Keep a ref to the current threads for move helpers.  We update
  // this in an effect so that closures created earlier can refer
  // safely to the latest value.  Without this ref, passing `threads`
  // into callbacks would capture a stale value.
  const prevThreadsRef = useRef(threads);
  useEffect(() => {
    prevThreadsRef.current = threads;
  }, [threads]);

  // Logs management via hook
  const { logs, appendLog, setLogs } = useLogs();

  // Load saved state on mount
  
  useEffect(() => {
    if (__DEV__) {
      // Run CRUD + AI tests on mount in dev; comment out when not needed.
      runCrudTests();
    }
  }, []);
useEffect(() => {
    (async () => {
      try {
        const [storedThreads, storedUI, storedChat] = await Promise.all([
          AsyncStorage.getItem('you2_threads'),
          AsyncStorage.getItem('you2_ui'),
          loadChatState(),
        ]);
        if (storedThreads) {
          const t = JSON.parse(storedThreads);
          if (t && typeof t === 'object') setThreads(t);
        }
        if (storedUI) {
          const ui = JSON.parse(storedUI);
          if (ui && typeof ui === 'object') {
            setExpandedThreads(ui.expandedThreads || {});
            setCollapsedSteps(ui.collapsedSteps || {});
          }
        }

        if (storedChat && typeof storedChat === 'object') {
          const byThread = {};
          const threadsObj = storedChat.threads || {};
          for (const k of Object.keys(threadsObj)) {
            const msgs = threadsObj[k]?.messages || [];
            byThread[k] = msgs.map((m, idx) => ({
              id: `${m.ts || Date.now()}-${idx}`,
              role: m.role,
              text: m.content,
              ts: m.ts,
              ...(m.metadata || {}),
            }));
          }
          setChatByThread(byThread);
          if (storedChat.activeThreadId) setActiveChatThread(storedChat.activeThreadId);
          if (storedChat.threadPrefs) setChatThreadPrefs(storedChat.threadPrefs);
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  // Persist threads and UI state when changed
  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem('you2_threads', JSON.stringify(threads));
      } catch {
        // ignore
      }
    })();
  }, [threads]);
  useEffect(() => {
    (async () => {
      try {
        await AsyncStorage.setItem(
          'you2_ui',
          JSON.stringify({ expandedThreads, collapsedSteps }),
        );
      } catch {
        // ignore
      }
    })();
  }, [expandedThreads, collapsedSteps]);

  // Clear AI result after display
  useEffect(() => {
    if (!aiResult) return;
    const t = setTimeout(() => setAiResult(''), 2500);
    return () => clearTimeout(t);
  }, [aiResult]);

  // Keep per-thread chat storage stable
  useEffect(() => {
    setChatByThread((prev) => (prev[activeChatThread] ? prev : { ...prev, [activeChatThread]: [] }));
  }, [activeChatThread]);

  const appendChat = (role, text, extra = {}) => {
    const t = String(text ?? '').trim();
    if (!t) return;
    const msg = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      role,
      text: t,
      model: activeChatModel,
      mode: activeChatMode,
      ts: Date.now(),
      ...extra,
    };
    setChatByThread((prev) => {
      const arr = Array.isArray(prev[activeChatThread]) ? prev[activeChatThread] : [];
      return { ...prev, [activeChatThread]: [...arr, msg] };
    });

    // Persist to storage (non-blocking)
    appendThreadMessage(activeChatThread, {
      role,
      content: t,
      ts: msg.ts,
      metadata: { model: activeChatModel, mode: activeChatMode, ...extra },
    }).catch(() => {});
  };

  const currentChatMessages = Array.isArray(chatByThread[activeChatThread])
    ? chatByThread[activeChatThread]
    : [];

  // --------- Task helpers ---------
  function toggleExpand(level, index) {
    const key = `${level}-${index}`;
    setExpandedThreads((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleCheckbox(level, path) {
    // Toggle completion for a node at the path.  If the node repeats,
    // schedule the next occurrence.
    // Use action helper to toggle completion or schedule repeat
    setThreads((prev) => toggleCompletionAction(prev, level, path));
  }

  function setTargetDateOnPath(level, path, ts, allDayFlag) {
    // Delegate to action helper to update the target date and allDay
    setThreads((prev) => setTargetDateAction(prev, level, path, ts, allDayFlag));
  }

  function setCompleteByOnPath(level, path, ts, allDayFlag) {
    setThreads((prev) => setCompleteByAction(prev, level, path, ts, allDayFlag));
  }

  function handleManualAdd() {
    const text = manualText.trim();
    if (!text) return;
    // Delegate to action helper to add a new item under the current target
    setThreads((prev) => addItemAction(prev, text, targetLevel, targetPath));
    setManualText('');
    setTargetLevel(null);
    setTargetPath(null);
  }

  async function startVoiceCapture() {
    if (voiceRecording || voiceBusy) return;
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm?.granted) {
        console.log('[voice] mic permission denied');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await rec.startAsync();
      voiceRecRef.current = rec;
      setVoiceRecording(true);
    } catch (e) {
      console.log('[voice] start error', e);
      voiceRecRef.current = null;
      setVoiceRecording(false);
    }
  }

  async function stopVoiceCaptureAndSend() {
    if (!voiceRecording || voiceBusy) return;
    setVoiceBusy(true);
    try {
      const rec = voiceRecRef.current;
      voiceRecRef.current = null;
      setVoiceRecording(false);

      if (!rec) return;

      // Guard: if start failed, stop would throw "recording not started".
      const status = await rec.getStatusAsync().catch(() => null);
      if (!status?.canRecord && !status?.isRecording) return;

      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      if (!uri) return;

      const transcript = (await transcribeAudioUri(uri)).trim();
      if (!transcript) return;

      // Auto-send through the same AI pipeline.
      await handleAISend(transcript);
    } catch (e) {
      console.log('[voice] stop/transcribe error', e);
    } finally {
      // back to normal audio mode
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });
      } catch {
        // ignore
      }
      setVoiceBusy(false);
    }
  }

  async function handleAISend(overrideText) {
  const instr = String(overrideText ?? aiText).trim();
  if (!instr || aiBusy) return;

  // if we sent voice text, also reflect it in the input briefly (optional)
  // but always clear the composer so UI stays clean.
  setAiText('');

  // Fast local parser for structured inputs ("call it X", "under Y add ...",
  // rename/delete/complete). If it can parse anything, we skip the API call.
  const fastLocalPlan = (text) => {
    try {
      const raw = String(text || '');
      const t = raw.replace(/\s+/g, ' ').trim();
      const plan = [];
      const seen = new Set();

      const push = (obj) => {
        const key = JSON.stringify(obj);
        if (seen.has(key)) return;
        seen.add(key);
        plan.push(obj);
      };

      const cleanTitle = (s) => {
        if (!s) return '';
        let x = String(s).trim();
        x = x.replace(/[\u201c\u201d\"']/g, '');
        // "Book hotel(26 jan)l" -> "Book hotel" (stray letter after closing paren)
        x = x.replace(/\([^)]*\)\s*[a-z]\b/gi, '');
        x = x.replace(/\([^)]*\)/g, '').trim();
        x = x.replace(/[.,;:]+$/g, '').trim();
        // Common "title + date phrase" pattern
        x = x.split(/\s+\b(on|by|at|for)\b\s+/i)[0].trim();
        x = x.replace(/\s{2,}/g, ' ').trim();
        return x;
      };

      const splitList = (s) => {
        const x = String(s || '')
          .replace(/\band\b/gi, ',')
          .replace(/\s{2,}/g, ',')
          .replace(/,+/g, ',');
        return x
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
      };

          // Special-case: more human "job hunting" style prompt (less "Under X, add Y")
    const maybeJobHunting = /\bjob hunting\b/i.test(raw) && /\bwork on\b/i.test(raw);
    if (maybeJobHunting) {
      const rootTitle = (() => {
        const m =
          raw.match(/create\s*a\s*thread\s*called\s*[“"']?([^“"')\.]+)[“"']?/i) ||
          raw.match(/thread\s*called\s*[“"']?([^“"')\.]+)[“"']?/i);
        return canonicalizeTitle((m && m[1]) ? m[1] : 'job hunting');
      })();

      // Root
      push({ action: 'add', type: 'thread', title: rootTitle });

      // Categories after "work on ..."
      const workOnMatch = raw.match(/\bwork\s+on\s+([^\.]+)\./i);
      const categoriesRaw = workOnMatch && workOnMatch[1] ? workOnMatch[1] : '';
      const categories = splitList(categoriesRaw)
        .map((s) => canonicalizeTitle(s))
        .filter(Boolean);

      for (const cat of categories) {
        push({ action: 'add', type: 'step', title: cat, parent_title: rootTitle });
      }

      const sectionNames = categories.length
        ? categories
        : ['CV', 'LinkedIn', 'Portfolio', 'Outreach', 'Interviews', 'Admin'];

      const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sectionPattern = sectionNames.map(esc).join('|');
      const re = new RegExp(`\\b(?:for|at|under)\\s+(${sectionPattern})\\b\\s*,?\\s*`, 'ig');

      // Split into segments: "for CV, ...", "at LinkedIn, ...", etc.
      const segs = [];
      let lastName = null;
      let lastIdx = 0;
      let match;
      while ((match = re.exec(raw)) !== null) {
        if (lastName) segs.push({ name: lastName, text: raw.slice(lastIdx, match.index) });
        lastName = canonicalizeTitle(match[1]);
        lastIdx = re.lastIndex;
      }
      if (lastName) segs.push({ name: lastName, text: raw.slice(lastIdx) });

      const addTaskFromPhrase = (parentTitle, phrase) => {
        let p = String(phrase || '').trim();
        if (!p) return;

        // Ignore explicit "forget this one" / "ignore this"
        if (/\b(forget this one|forget this|ignore this)\b/i.test(p)) return;

        // Completion intent: "... mark X completed"
        if (/\bmark\b.*\bcompleted\b/i.test(p)) {
          const mm = p.match(/mark\s+(?:that|it)?\s*([a-z0-9][^,\.]*)\s+(?:as\s+)?completed/i);
          const target = canonicalizeTitle((mm && mm[1]) ? mm[1] : p);
          if (target) push({ action: 'complete', title: target });
          return;
        }

        // Normalize leading verbs
        p = p
          .replace(/^(i\s+)?need\s+to\s+/i, '')
          .replace(/^add\s+/i, '')
          .replace(/^also\s+add\s+/i, '')
          .trim();

        const d = inferDateDirectiveFromText(p);
        const title = canonicalizeTitle(d.cleanedText || p);
        if (!title) return;

        const ins = { action: 'add', type: 'substep', title, parent_title: parentTitle };
        if (d.completeByTs) ins.completeBy = d.completeByTs;
        if (d.targetTs) ins.targetDate = d.targetTs;
        push(ins);
      };

      for (const seg of segs) {
        const section = canonicalizeTitle(seg.name);
        // ensure section exists under root
        if (section && !categories.includes(section)) {
          push({ action: 'add', type: 'step', title: section, parent_title: rootTitle });
        }

        let body = String(seg.text || '');
        // Remove noisy parentheticals and *...* blocks
        body = body.replace(/\*[^*]*\*/g, ' ');
        body = body.replace(/\([^)]*\)/g, ' ');

        // Split into simple clauses
        const clauses = body
          .split(/[\.\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        for (const clause of clauses) {
          const items = splitList(
            clause
              .replace(/^,?\s*(?:i\s+)?need\s+to\s+/i, '')
              .replace(/\s+and\s+/gi, ', ')
          );
          for (const it of items) addTaskFromPhrase(section, it);
        }
      }

      return instructions;
    }

// 1) Root thread: call it "X"
      // Root thread: be forgiving.
      // - Works with quotes: call it "X" / “X”
      // - Also works without quotes: call it Holiday Barcelona
      const mRoot = t.match(
        /\bcall it\b\s*(?:[\"\u201c\u201d']([^\"\u201c\u201d']+)[\"\u201c\u201d']|([^\n\r\.;,]+))/i
      );
      const rootTitle = cleanTitle(mRoot?.[1] || mRoot?.[2] || '');

      if (rootTitle) {
        push({
          action: 'add',
          type: 'thread',
          title: rootTitle,
          old_title: null,
          parent_title: null,
          targetDate: null,
        });
      }


      // 1b) Category-style prompts (human brain dump):
      // Examples:
      // - "main things are training, food, sleep"
      // - "stuff is finance, health, home"
      // - "i need to deal with viewings, paperwork, packing"
      //
      // This fills the gap where we successfully create the root thread,
      // but then do nothing with the rest of the sentence.
      const stepNames = new Set();

      const ensureStepUnderRoot = (stepTitle) => {
        const st = canonicalizeTitle(cleanTitle(stepTitle));
        if (!rootTitle || !st) return null;
        if (stepNames.has(st.toLowerCase())) return st;
        stepNames.add(st.toLowerCase());
        push({
          action: 'add',
          type: 'step',
          title: st,
          old_title: null,
          parent_title: rootTitle,
          targetDate: null,
        });
        return st;
      };

      const addChildFromPhrase = (parentTitle, phrase) => {
        const p = String(phrase || '').trim();
        if (!p || !parentTitle) return;
        const d = inferDateDirectiveFromText(p);
        const title = canonicalizeTitle(cleanTitle(d.cleanedText || p));
        if (!title) return;

        const ins = {
          action: 'add',
          type: 'step',
          title,
          old_title: null,
          parent_title: parentTitle,
          targetDate: null,
        };
        if (d.targetTs) ins.targetDate = d.targetTs;
        if (d.completeByTs) ins.completeBy = d.completeByTs;
        push(ins);
      };

      // Grab one "category list" sentence, if present.
      // (We keep it strict: needs commas / "and", otherwise it's probably just "i need to finish X".)
      const mCats = t.match(
        /\b(?:main\s+(?:things|areas)\s+are|stuff\s+(?:is|are)|things\s+are|areas\s+are|i\s+need\s+(?:to\s+deal\s+with|to\s+sort|to\s+handle|to\s+work\s+on)?)\s+([^\n\r\.;]+)(?=\.|;|\n|$)/i
      );

      const categories = rootTitle && mCats?.[1] ? splitList(mCats[1]) : [];
      if (rootTitle && categories.length >= 2) {
        for (const c of categories) ensureStepUnderRoot(c);
      }

      // Parse "for X, ..." segments as items under X (generalized from the job-hunting special case).
      const forSegRe = /\bfor\s+([^,\.]+)\s*,\s*([^\.\n]+)(?=\.|\n|$)/gi;
      let fm;
      while ((fm = forSegRe.exec(t))) {
        const parent = ensureStepUnderRoot(fm[1]);
        const kids = splitList(fm[2]);
        for (const k of kids) addChildFromPhrase(parent, k);
      }

      // Parse "X is ..." / "X are ..." segments as items under X.
      const isSegRe = /\b([a-z0-9][a-z0-9\s]{1,40})\s+(?:is|are)\s+([^\.\n]+)(?=\.|\n|$)/gi;
      let im;
      while ((im = isSegRe.exec(t))) {
        const parentRaw = String(im[1] || '').trim();
        const kidsRaw = String(im[2] || '').trim();

        // Skip obvious non-sections
        if (!parentRaw) continue;
        const parentLower = parentRaw.toLowerCase();
        if (parentLower === 'user' || parentLower === 'output' || parentLower === 'prompt') continue;
        if (rootTitle && parentLower === rootTitle.toLowerCase()) continue;

        // If we have a known category list, prefer only those parents
        if (categories.length >= 2) {
          const ok = categories.some((c) => canonicalizeTitle(cleanTitle(c)).toLowerCase() === canonicalizeTitle(cleanTitle(parentRaw)).toLowerCase());
          if (!ok) continue;
        }

        const parent = ensureStepUnderRoot(parentRaw);
        const kids = splitList(kidsRaw);
        for (const k of kids) addChildFromPhrase(parent, k);
      }


      // 2) "First add some things under it: ..." (direct children of root)
      const mFirst = t.match(
        /\bfirst\s+add\s+some\s+things\s+under\s+it\s*:\s*([^.]*)/i
      );
      if (rootTitle && mFirst?.[1]) {
        const items = splitList(mFirst[1]);
        for (const it of items) {
          const title = cleanTitle(it);
          if (!title) continue;
          push({
            action: 'add',
            type: 'step',
            title,
            old_title: null,
            parent_title: rootTitle,
            targetDate: null,
          });
        }
      }

      // 3) "Under X, add ..." (children under any parent)
      const underRe = /\bunder\s+([^,\.]+?)\s*,?\s*add\s+([^\.]+?)\./gi;
      let um;
      while ((um = underRe.exec(t))) {
        const parent = cleanTitle(um[1]);
        const kids = splitList(um[2]);
        for (const k of kids) {
          const title = cleanTitle(k);
          if (!title) continue;
          // Use "step" for all adds; reducer will attach under found parent.
          push({
            action: 'add',
            type: 'step',
            title,
            old_title: null,
            parent_title: parent,
            targetDate: null,
          });
        }
      }

      // 4) Renames
      const renRe = /\brename\s+([^,\.]+?)\s+to\s+([^,\.]+?)(?:\.|,|$)/gi;
      let rm;
      while ((rm = renRe.exec(t))) {
        const from = cleanTitle(rm[1]);
        const to = cleanTitle(rm[2]);
        if (from && to)
          push({
            action: 'edit',
            type: 'thread',
            title: to,
            old_title: from,
            parent_title: null,
            targetDate: null,
          });
      }

      // 5) Deletes
      const delRe = /\bdelete\s+([^,\.]+?)(?:\.|,|$)/gi;
      let dm;
      while ((dm = delRe.exec(t))) {
        const what = cleanTitle(dm[1]);
        if (!what) continue;
        if (/\b(all|everything)\b/i.test(what)) continue; // handled elsewhere
        push({
          action: 'delete',
          type: 'thread',
          title: what,
          old_title: null,
          parent_title: null,
          targetDate: null,
        });
      }

            // 6) Completes (humans say "done" more than "as completed")
      // Handles:
      // - "mark X as completed"
      // - "mark X done"
      // - "I already did X so mark that done"
      const markDoneRe = /\bmark\s+([^,\.]+?)\s+(?:as\s+)?(?:completed|done)\b/gi;
      let cm;
      while ((cm = markDoneRe.exec(t))) {
        const what = cleanTitle(cm[1]);
        if (what)
          push({
            action: 'complete',
            type: 'thread',
            title: what,
            old_title: null,
            parent_title: null,
            targetDate: null,
          });
      }

      const alreadyDoneRe =
        /\balready\s+([^,\.]+?)\s+so\s+mark\s+(?:that|it)\s+(?:as\s+)?(?:completed|done)\b/gi;
      let am;
      while ((am = alreadyDoneRe.exec(t))) {
        const what = cleanTitle(am[1]);
        if (what)
          push({
            action: 'complete',
            type: 'thread',
            title: what,
            old_title: null,
            parent_title: null,
            targetDate: null,
          });
      }

      return plan;
    } catch {
      return [];
    }
  };

  // Hard commands (no AI call)
  const lower = instr.toLowerCase();
  if (
    lower === 'delete everything' ||
    lower === 'delete all' ||
    lower === 'clear everything' ||
    lower === 'clear all'
  ) {
    setThreads({ baseline: [], execution: [], creative: [] });
    setAiText('');
    appendChat('assistant', 'All tasks cleared.');
    return;
  }

  appendChat('user', instr);

  setAiBusy(true);

  try {
    const history = (chatByThread[activeChatThread] || [])
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.text }));
    // include the current message (state update above is async)
    history.push({ role: 'user', content: instr });

    // Keep thread summaries fresh ("long chat still has context").
    const summarizeAfter = async (assistantText) => {
      try {
        const base = Array.isArray(chatByThread[activeChatThread]) ? chatByThread[activeChatThread] : [];
        const msgs = [...base.map((m) => ({ role: m.role, content: m.text, ts: m.ts })),
          { role: 'user', content: instr, ts: Date.now() },
          { role: 'assistant', content: String(assistantText || '').trim(), ts: Date.now() },
        ].slice(-120);
        await updateThreadSummary({ threadId: activeChatThread, messages: msgs });
      } catch {
        // ignore
      }
    };

    // 0) Explicit "save this" memory requests should never hit the task parser.
    if (shouldSaveToMemory(instr)) {
      const reply = await getChatReply({ threadId: activeChatThread, userText: instr, history, threads });
      appendChat('assistant', reply);
      await summarizeAfter(reply);
      return;
    }

    // "Make a plan and save it in my task tree" needs the chat model, not the task parser.
    const wantsPlanToTasks = (() => {
      const t = String(instr || '').toLowerCase();
      const asksPlan = /\b(plan|routine|schedule|strategy)\b/.test(t) && /\b(make|create|build|draft|new)\b/.test(t);
      const asksSaveToTasks = t.includes('task tree') || t.includes('tasktree') || /\b(tasks?|thread|steps?)\b/.test(t);
      const asksSave = /\bsave\b/.test(t);
      return asksPlan && asksSave && asksSaveToTasks;
    })();

    if (wantsPlanToTasks) {
      const out = await chatMagic({ threads, history, userText: instr, threadId: activeChatThread });
      const reply = String(out?.reply || '').trim() || 'Okay.';
      const plan = Array.isArray(out?.task_instructions) ? out.task_instructions : [];

      if (plan.length) {
        let stateObj = threads;
        let changed = 0;
        for (const ins of plan) {
          const ops = adaptAIMagicToReducer(stateObj, ins);
          for (const op of ops) {
            const before = JSON.stringify(stateObj);
            stateObj = applyEditInstructionToThreads(op, stateObj, null);
            if (before !== JSON.stringify(stateObj)) changed++;
          }
        }
        setThreads(stateObj);
      }

      appendChat('assistant', reply, plan.length ? { appliedPlan: true } : {});
      await summarizeAfter(reply);
      setAiText('');
      return;
    }

    const looksLikeTaskEdit = (text) => {
      const t = String(text || '').toLowerCase();
      // cheap but effective: if it smells like "under X add Y" / CRUD language, we treat it as tasks.
      return (
        /\b(under|inside|in)\b.+\b(add|create|make)\b/.test(t) ||
        /\b(add|create|make|rename|delete|remove|mark|complete|finish|move|change)\b/.test(t) ||
        /\b(thread|subtask|step|task|deadline|by\s+\d|on\s+\d|tomorrow|next\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/.test(t)
      );
    };

    // 1) If we can parse locally, we do. Otherwise fall back to the model.
    const localPlan = fastLocalPlan(instr);

    // If it doesn't look like a task edit at all, answer as chat.
    if (!localPlan.length && !looksLikeTaskEdit(instr)) {
      const out = await chatMagic({ threads, history, userText: instr, threadId: activeChatThread });
      const reply = String(out?.reply || '').trim() || 'Okay.';
      appendChat('assistant', reply);
      await summarizeAfter(reply);
      return;
    }

    const plan = localPlan.length
      ? localPlan
      : await askAIToEdit({ threads, instruction: instr });

    // If the task model returns nothing, treat it as chat.
    if (!Array.isArray(plan) || plan.length === 0) {
      const out = await chatMagic({ threads, history, userText: instr, threadId: activeChatThread });
      const reply = String(out?.reply || '').trim() || 'Okay.';
      appendChat('assistant', reply);
      await summarizeAfter(reply);
      return;
    }

    let stateObj = threads;
    let changed = 0;

    if (Array.isArray(plan)) {
      for (const ins of plan) {
        const ops = adaptAIMagicToReducer(stateObj, ins);

        for (const op of ops) {
          const before = JSON.stringify(stateObj);

          // Date inference PER item, from the local clause where that title appears.
          const anchorTitle = (ins?.old_title || ins?.title || op?.text || '').trim();
          const clause = extractLocalClauseForTitle(instr, anchorTitle);
          const inferred = inferDateDirectiveFromText(clause);

          let inferredPack = null;
          if (inferred?.ts != null) {
            const kind = inferred.kind || 'targetDate';
            inferredPack =
              kind === 'completeBy'
                ? { completeBy: inferred.ts, completeByAllDay: !!inferred.allDay }
                : { targetDate: inferred.ts, targetAllDay: !!inferred.allDay };
          }

          stateObj = applyEditInstructionToThreads(op, stateObj, inferredPack);
          if (before !== JSON.stringify(stateObj)) changed++;
        }
      }
    }

        // Apply end-of-message corrections like "change Passport for 1st January 3pm".
    stateObj = applyTrailingChangeClauses(instr, stateObj);

setThreads(stateObj);

    const replyText = buildTestAssistantReply({
      instruction: instr,
      changed,
      plan,
    });

    appendChat('assistant', replyText);
    await summarizeAfter(replyText);

    setAiText('');
  } catch (e) {
    console.error('[AI SEND ERROR]', e);
    appendChat('assistant', 'Something went wrong updating your tasks.');
  } finally {
    setAiBusy(false);
  }
}





  // Voice handlers are provided by useVoice hook.  They are
  // destructured at initialization above.

  // Context menu actions
  function onAddSubtask() {
    if (!selectedLevel || !selectedPath) return;
    setTargetLevel(selectedLevel);
    setTargetPath(selectedPath);
    setMenuVisible(false);
  }
  function onEdit() {
    const node = getNodeRef(threads, selectedLevel, selectedPath || []);
    setEditText(node?.text || '');
    setEditVisible(true);
    setMenuVisible(false);
  }
  function defaultPickerDate() {
    const d = new Date();
    // default 9PM so we don't get the dumb 2am surprise
    d.setHours(21, 0, 0, 0);
    return d;
  }

  function onOpenDate() {
    setPickerKind('targetDate');
    setPickerLevel(selectedLevel);
    setPickerPath(selectedPath);
    const node = getNodeRef(threads, selectedLevel, selectedPath || []);
    if (node?.targetDate) {
      const d = new Date(node.targetDate);
      if (node.targetAllDay) d.setHours(21, 0, 0, 0);
      setPickerDate(d);
    } else {
      setPickerDate(defaultPickerDate());
    }
    setPickerMode('date');
    setPickerVisible(true);
    setMenuVisible(false);
  }
  function onClearDate() {
    setTargetDateOnPath(selectedLevel, selectedPath, null);
    setMenuVisible(false);
  }

  function onOpenCompleteBy() {
    setPickerKind('completeBy');
    setPickerLevel(selectedLevel);
    setPickerPath(selectedPath);
    const node = getNodeRef(threads, selectedLevel, selectedPath || []);
    if (node?.completeBy) {
      const d = new Date(node.completeBy);
      if (node.completeByAllDay) d.setHours(21, 0, 0, 0);
      setPickerDate(d);
    } else {
      setPickerDate(defaultPickerDate());
    }
    setPickerMode('date');
    setPickerVisible(true);
    setMenuVisible(false);
  }

  function onClearCompleteBy() {
    setThreads((prev) => setCompleteByAction(prev, selectedLevel, selectedPath, null, null));
    setMenuVisible(false);
  }
  function onToggleRepeat() {
    if (!selectedLevel || !selectedPath) return;
    setThreads((prev) => {
      const updated = JSON.parse(JSON.stringify(prev || {}));
      const node = getNodeRef(updated, selectedLevel, selectedPath || []);
      if (!node) return prev;
      if (node.repeat) {
        delete node.repeat;
      } else {
        const base = node.targetDate ? new Date(node.targetDate) : new Date();
        node.repeat = {
          weekday: base.getDay(),
          hour: base.getHours(),
          minute: base.getMinutes(),
        };
        if (!node.targetDate) {
          node.targetDate = base.getTime();
        }
      }
      return updated;
    });
    setMenuVisible(false);
  }
  function onDeleteItem() {
    if (!selectedLevel || !selectedPath) return;
    // Use action helper to delete the selected item
    setThreads((prev) => deleteItemAction(prev, selectedLevel, selectedPath));
    setMenuVisible(false);
  }
  function onPromote() {
    if (!selectedLevel || !selectedPath) return;
    // Use action helper to promote the selected item to a thread
    setThreads((prev) => promoteItemAction(prev, selectedLevel, selectedPath));
    setMenuVisible(false);
  }
  function onFocus() {
    // Navigate to focus screen (reuse original behavior)
    if (!selectedLevel || !selectedPath) return;
    const node = getNodeRef(threads, selectedLevel, selectedPath);
    if (!node) return;
    navigation.navigate('Focus', {
      index: 0,
      all: [{ level: selectedLevel, path: selectedPath, text: node.text, timestamp: node.timestamp, targetDate: node.targetDate || null }],
      threads,
      update: setThreads,
      removeFocus: () => {},
    });
    setMenuVisible(false);
  }

  // Handler to open the context menu at a given screen coordinate
  function openMenuHandler(e, lvl, path) {
    const { pageX = 24, pageY = 120 } = e?.nativeEvent || {};
    setMenuAnchor({ x: Math.max(8, pageX), y: Math.max(80, pageY) });
    setSelectedLevel(lvl);
    setSelectedPath(path);
    setMenuVisible(true);
  }

  // Save rename
  function onSaveRename() {
    const t = editText.trim();
    if (!t || !selectedLevel || !selectedPath) {
      setEditVisible(false);
      return;
    }
    // Use action helper to rename the selected item
    setThreads((prev) => renameItemAction(prev, selectedLevel, selectedPath, t));
    setEditVisible(false);
  }

  // Threads are rendered via the ThreadList component.



  // Render
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: currentBg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <HeaderTabs
        page={page}
        setPage={(i) => {
          setPage(i);
          if (scrollRef.current) {
            scrollRef.current.scrollTo({ x: SCREEN_W * i, animated: true });
          }
        }}
        pageBg={currentBg}
        scrollRef={scrollRef}
        screenWidth={SCREEN_W}
        moveMode={moveMode}
        setMoveMode={setMoveMode}
        onOpenSettings={() => navigation.navigate('Settings')}
      />
      {/* Target banner */}
      
      {/* AI result pill */}
      {aiResult ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 4 }}>
          <View
            style={{
              backgroundColor: '#e7f5ff',
              borderColor: '#74c0fc',
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              alignSelf: 'flex-start',
            }}
          >
            <Text style={{ color: '#0b5ed7', fontWeight: '700' }}>{aiResult}</Text>
          </View>
        </View>
      ) : null}
      {/* Horizontal pager for Today/All/Logs */}
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => {
          const p = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
          if (p !== page) setPage(p);
        }}
        scrollEventThrottle={16}
        ref={scrollRef}
      >
        {/* PAGE 0: Today */}
        <View style={{ width: SCREEN_W }}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <SevenDayTodayView
              threads={threads}
              expandedThreads={expandedThreads}
              collapsedSteps={collapsedSteps}
              toggleExpand={toggleExpand}
              setCollapsedSteps={setCollapsedSteps}
              toggleCheckbox={toggleCheckbox}
              openMenu={openMenuHandler}
              setTargetPath={setTargetPath}
              setTargetLevel={setTargetLevel}
              promoteToThread={(lvl, pth) => setThreads((prev) => promoteItemAction(prev, lvl, pth))}
              moveMode={moveMode}
              canMoveUp={(lvl, pth) => canMoveUpItem(prevThreadsRef.current || threads, lvl, pth)}
              canMoveDown={(lvl, pth) => canMoveDownItem(prevThreadsRef.current || threads, lvl, pth)}
              moveBy={(lvl, pth, dir) => setThreads((prev) => moveByTree(prev, lvl, pth, dir))}
              moveToTop={(lvl, pth) => setThreads((prev) => moveToTopTree(prev, lvl, pth))}
              moveToBottom={(lvl, pth) => setThreads((prev) => moveToBottomTree(prev, lvl, pth))}
            />
          </ScrollView>
        </View>
        {/* PAGE 1: All */}
        <View style={{ width: SCREEN_W }}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <ThreadList
              pageIndex={1}
              threads={threads}
              expandedThreads={expandedThreads}
              collapsedSteps={collapsedSteps}
              toggleExpand={toggleExpand}
              setCollapsedSteps={setCollapsedSteps}
              toggleCheckbox={toggleCheckbox}
              openMenu={openMenuHandler}
              setTargetPath={setTargetPath}
              setTargetLevel={setTargetLevel}
              promoteToThread={(lvl, pth) => setThreads((prev) => promoteItemAction(prev, lvl, pth))}
              moveMode={moveMode}
              canMoveUp={(lvl, pth) => canMoveUpItem(prevThreadsRef.current || threads, lvl, pth)}
              canMoveDown={(lvl, pth) => canMoveDownItem(prevThreadsRef.current || threads, lvl, pth)}
              moveBy={(lvl, pth, dir) => setThreads((prev) => moveByTree(prev, lvl, pth, dir))}
              moveToTop={(lvl, pth) => setThreads((prev) => moveToTopTree(prev, lvl, pth))}
              moveToBottom={(lvl, pth) => setThreads((prev) => moveToBottomTree(prev, lvl, pth))}
            />
          </ScrollView>
        </View>
        {/* PAGE 2: Logs */}
        <View style={{ width: SCREEN_W }}>
          <LogsPanel logs={logs} appendLog={appendLog} setLogs={setLogs} activeThreadId={activeChatThread} />
        </View>
      </ScrollView>
      {/* Context menu */}
      <ContextMenu
        visible={menuVisible}
        onDismiss={() => setMenuVisible(false)}
        anchor={menuAnchor}
        hasTarget={(selectedLevel && selectedPath && getNodeRef(threads, selectedLevel, selectedPath)?.targetDate) ? true : false}
        hasRepeat={(selectedLevel && selectedPath && getNodeRef(threads, selectedLevel, selectedPath)?.repeat) ? true : false}
        onAddSubtask={onAddSubtask}
        onEdit={onEdit}
        onOpenDatePicker={onOpenDate}
        onClearTargetDate={onClearDate}
        hasCompleteBy={!!getNodeRef(threads, selectedLevel, selectedPath || [])?.completeBy}
        onOpenCompleteByPicker={onOpenCompleteBy}
        onClearCompleteBy={onClearCompleteBy}
        onToggleRepeat={onToggleRepeat}
        onDelete={onDeleteItem}
        canPromote={selectedPath && selectedPath.length > 1}
        onPromote={onPromote}
        onFocus={onFocus}
      />
      {/* Rename modal */}
      <Modal visible={editVisible} transparent animationType="fade" onRequestClose={() => setEditVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: '88%', backgroundColor: '#fff', borderRadius: 12, padding: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', marginBottom: 10 }}>Rename item</Text>
            <TextInput
              value={editText}
              onChangeText={setEditText}
              placeholder="New text…"
              style={{ backgroundColor: '#f2f2f2', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 12 }}
              autoFocus
              autoCapitalize="sentences"
              onSubmitEditing={onSaveRename}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity onPress={() => setEditVisible(false)}><Text style={{ fontSize: 16, color: '#666' }}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity onPress={onSaveRename}><Text style={{ fontSize: 16, fontWeight: '700', color: '#0b5ed7' }}>Save</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
            {/* Date/time picker */}
      {pickerVisible && (
  <DateTimePicker
    value={pickerDate}
    mode={pickerMode}
    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
    onChange={(event, date) => {
      // Android cancel/dismiss
      if (event?.type === 'dismissed') {
        setPickerVisible(false);
        setPickerMode('date');
        setPickerLevel(null);
        setPickerPath(null);
        return;
      }

      // Must have a confirmed date/time + a valid target
      if (!date || pickerLevel == null || !pickerPath) {
        setPickerVisible(false);
        setPickerMode('date');
        setPickerLevel(null);
        setPickerPath(null);
        return;
      }

      if (pickerMode === 'date') {
        // Keep current time-of-day (or your defaultPickerDate time), replace only calendar date
        const timeSource = pickerDate || defaultPickerDate();
        const merged = new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate(),
          timeSource.getHours(),
          timeSource.getMinutes(),
          0,
          0,
        );
        setPickerDate(merged);
        setPickerMode('time');
        return;
      }

      // pickerMode === 'time'
      const dateSource = pickerDate || defaultPickerDate();
      const combined = new Date(
        dateSource.getFullYear(),
        dateSource.getMonth(),
        dateSource.getDate(),
        date.getHours(),
        date.getMinutes(),
        0,
        0,
      );

      if (pickerKind === 'completeBy') {
        setCompleteByOnPath(pickerLevel, pickerPath, combined.getTime(), false);
      } else {
        setTargetDateOnPath(pickerLevel, pickerPath, combined.getTime(), false);
      }

      setPickerVisible(false);
      setPickerMode('date');
      setPickerLevel(null);
      setPickerPath(null);
    }}
  />
)}


      {/* AI and manual input bar with mic */}
      <View style={styles.aiBar}>
        <TouchableOpacity
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
          onPress={() => setChatVisible(true)}
        >
          <Text style={{ color: '#9ca3af' }}>
            {aiBusy ? 'Working…' : "Talk to AI about what’s on your mind…"}
          </Text>
        </TouchableOpacity>
      </View>
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={manualText}
          autoCapitalize="sentences"
          onChangeText={setManualText}
          placeholder={targetPath ? 'Add subtask…' : 'Add new item (Execution)'}
          onSubmitEditing={handleManualAdd}
        />
        <TouchableOpacity onPress={handleManualAdd} style={styles.sendButton}><Text style={styles.sendText}>Add</Text></TouchableOpacity>
      </View>

      
      {chatVisible && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            justifyContent: 'flex-end',
            backgroundColor: 'rgba(0, 0, 0, 0.2)',
          }}
        >
          <Pressable style={{ flex: 1 }} onPress={() => setChatVisible(false)} />

          <View
            style={{
              height: '82%',
              backgroundColor: '#050816',
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
              paddingTop: 8,
              paddingHorizontal: 12,
              shadowColor: '#000',
              shadowOpacity: 0.4,
              shadowRadius: 12,
              elevation: 10,
            }}
          >
            {/* Top pills: one scrollable row (models + modes). */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ alignItems: 'center', paddingRight: 10 }}
                style={{ flex: 1 }}
              >
                <Text style={{ color: '#cbd5e1', fontWeight: '700', marginRight: 10 }}>AI</Text>

                {MOCK_CHAT_MODELS.map((md) => {
                  const active = md === activeChatModel;
                  return (
                    <TouchableOpacity
                      key={md}
                      onPress={() => {
                        setActiveChatModel(md);
                        setChatThreadPrefs((prev) => ({
                          ...prev,
                          [activeChatThread]: { ...(prev[activeChatThread] || {}), model: md },
                        }));
                      }}
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 10,
                        borderRadius: 999,
                        marginRight: 8,
                        backgroundColor: active ? 'rgba(37, 99, 235, 0.22)' : 'rgba(15, 23, 42, 0.75)',
                        borderWidth: 1,
                        borderColor: active ? 'rgba(37, 99, 235, 0.30)' : 'rgba(148, 163, 184, 0.22)',
                      }}
                    >
                      <Text style={{ color: active ? '#e5e7eb' : '#cbd5e1', fontWeight: '700', fontSize: 12 }}>
                        {md}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                <View style={{ width: 12 }} />

                {MOCK_CHAT_MODES.map((m) => {
                  const active = m === activeChatMode;
                  return (
                    <TouchableOpacity
                      key={m}
                      onPress={() => {
                        setActiveChatMode(m);
                        setChatThreadPrefs((prev) => ({
                          ...prev,
                          [activeChatThread]: { ...(prev[activeChatThread] || {}), mode: m },
                        }));
                      }}
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 10,
                        borderRadius: 999,
                        marginRight: 8,
                        backgroundColor: active ? 'rgba(226, 232, 240, 0.10)' : 'rgba(15, 23, 42, 0.75)',
                        borderWidth: 1,
                        borderColor: active ? 'rgba(226, 232, 240, 0.35)' : 'rgba(148, 163, 184, 0.22)',
                      }}
                    >
                      <Text style={{ color: active ? '#e5e7eb' : '#cbd5e1', fontWeight: '700', fontSize: 12 }}>
                        {m}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity onPress={() => setChatVisible(false)} style={{ paddingHorizontal: 6, paddingVertical: 4 }}>
                <Text style={{ color: '#9ca3af', fontWeight: '600' }}>Close</Text>
              </TouchableOpacity>
            </View>

            {/* Content row (threads rail + messages). Input bar is full-width below. */}
            <View style={{ flex: 1, flexDirection: 'row' }}>
              {/* Left rail: threads (constant, slimmer). */}
              <View
                style={{
                  width: 78,
                  paddingRight: 10,
                  paddingTop: 2,
                  borderRightWidth: 1,
                  borderRightColor: 'rgba(148, 163, 184, 0.16)',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#cbd5e1', fontWeight: '700', fontSize: 12 }}>Threads</Text>
                  <TouchableOpacity
                    onPress={() => {
                      // mock add: create a new temp id
                      const newId = `t-${Date.now()}`;
                      const newLabel = 'New';
                      setChatThreads((prev) => [{ id: newId, label: newLabel }, ...prev]);
                      setActiveChatThread(newId);
                      setChatThreadPrefs((prev) => ({
                        ...prev,
                        [newId]: { mode: activeChatMode, model: activeChatModel },
                      }));
                      setChatByThread((prev) => ({ ...prev, [newId]: [] }));
                    }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: 'rgba(148, 163, 184, 0.22)',
                      backgroundColor: 'rgba(15, 23, 42, 0.75)',
                    }}
                  >
                    <Text style={{ color: '#cbd5e1', fontWeight: '800' }}>+</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                {chatThreads.map((t) => {
                    const active = t.id === activeChatThread;
                    const pref = chatThreadPrefs[t.id] || {};
                    return (
                      <TouchableOpacity
                        key={t.id}
                        onPress={() => {
                          setActiveChatThread(t.id);
                          setActiveChatMode(pref.mode || MOCK_CHAT_MODES[0]);
                          setActiveChatModel(pref.model || MOCK_CHAT_MODELS[0]);
                        }}
                        onLongPress={() => {
                          // TODO: replace with a nicer menu. Minimal safe behavior for now.
                          Alert.alert(
                            t.label,
                            'Thread options',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete (mock)',
                                style: 'destructive',
                                onPress: () => {
                                  // mock: just clear messages
                                  setChatMessagesByThread((prev) => ({ ...prev, [t.id]: [] }));
                                },
                              },
                            ],
                            { cancelable: true }
                          );
                        }}
                        style={{
                          paddingVertical: 10,
                          paddingHorizontal: 8,
                          borderRadius: 14,
                          marginBottom: 10,
                          backgroundColor: active ? 'rgba(226, 232, 240, 0.08)' : 'rgba(15, 23, 42, 0.55)',
                          borderWidth: 1,
                          borderColor: active ? 'rgba(226, 232, 240, 0.22)' : 'rgba(148, 163, 184, 0.16)',
                        }}
                      >
                        <Text
                          numberOfLines={2}
                          style={{
                            color: active ? '#e5e7eb' : '#cbd5e1',
                            fontWeight: '700',
                            fontSize: 11,
                            lineHeight: 14,
                          }}
                        >
                          {t.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ color: '#94a3b8', fontSize: 10, marginTop: 4 }}
                        >
                          {(pref.model || activeChatModel).slice(0, 3)} · {(pref.mode || activeChatMode).slice(0, 4)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Small tools box under threads (keeps input bar clean). */}
                <View
                  style={{
                    marginTop: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: 'rgba(148, 163, 184, 0.16)',
                    backgroundColor: 'rgba(15, 23, 42, 0.55)',
                    paddingVertical: 8,
                    paddingHorizontal: 6,
                    flexDirection: 'row',
                    justifyContent: 'space-around',
                  }}
                >
                  <TouchableOpacity onPress={() => {}}>
                    <Text style={{ color: '#cbd5e1', fontSize: 16 }}>📎</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => {}}>
                    <Text style={{ color: '#cbd5e1', fontSize: 16 }}>🧰</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Right: messages */}
              <View style={{ flex: 1, paddingLeft: 10 }}>
                <ScrollView
                  ref={chatScrollRef}
                  onContentSizeChange={() => {
                    chatScrollRef.current?.scrollToEnd?.({ animated: true });
                  }}
                  style={{ flex: 1 }}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingBottom: 10 }}
                >
                  {currentChatMessages.length === 0 ? (
                    <Text style={{ color: '#94a3b8', paddingVertical: 8 }}>
                      No messages yet.
                    </Text>
                  ) : (
                    currentChatMessages.map((m) => (
                      <View
                        key={m.id}
                        style={{
                          alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                          backgroundColor:
                            m.role === 'user'
                              ? 'rgba(37, 99, 235, 0.20)'
                              : 'rgba(31, 41, 55, 0.85)',
                          borderWidth: 1,
                          borderColor:
                            m.role === 'user'
                              ? 'rgba(37, 99, 235, 0.24)'
                              : 'rgba(148, 163, 184, 0.16)',
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 14,
                          marginVertical: 4,
                          maxWidth: '88%',
                        }}
                      >
                        <Text style={{ color: '#f9fafb', fontSize: 14, lineHeight: 19 }}>{m.text}</Text>
                      </View>
                    ))
                  )}
                </ScrollView>
              </View>
            </View>

            {/* Full-width input bar (so the rail isn't hugging the textbox). */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingTop: 10,
                paddingBottom: 10,
                borderTopWidth: 1,
                borderTopColor: 'rgba(148, 163, 184, 0.16)',
              }}
            >
              <TouchableOpacity
                onPress={() => (voiceRecording ? stopVoiceCaptureAndSend() : startVoiceCapture())}
                disabled={voiceBusy}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 999,
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginRight: 10,
                  backgroundColor: voiceRecording ? 'rgba(239, 68, 68, 0.22)' : 'rgba(15, 23, 42, 0.9)',
                  borderWidth: 1,
                  borderColor: voiceRecording ? 'rgba(239, 68, 68, 0.40)' : 'rgba(148, 163, 184, 0.18)',
                  opacity: voiceBusy ? 0.4 : 1,
                }}
              >
                <Text style={{ color: '#bfdbfe', fontSize: 16, fontWeight: '700' }}>
                  {voiceRecording ? '⏹' : '🎤'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {}}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  marginRight: 10,
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  borderWidth: 1,
                  borderColor: 'rgba(148, 163, 184, 0.18)',
                }}
              >
                <Text style={{ color: '#cbd5e1', fontWeight: '700', fontSize: 12 }}>Voice</Text>
              </TouchableOpacity>

              <TextInput
                style={{
                  flex: 1,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 999,
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  color: '#e5e7eb',
                  borderWidth: 1,
                  borderColor: 'rgba(148, 163, 184, 0.18)',
                }}
                placeholder="Speak or type..."
                placeholderTextColor="#6b7280"
                value={aiText}
                onChangeText={setAiText}
                onSubmitEditing={() => handleAISend()}
                editable={!aiBusy && !voiceRecording && !voiceBusy}
                autoCapitalize="sentences"
              />

              <TouchableOpacity
                onPress={() => (voiceRecording ? stopVoiceCaptureAndSend() : handleAISend())}
                disabled={aiBusy || voiceBusy}
                style={{ marginLeft: 10, opacity: aiBusy || voiceBusy ? 0.4 : 1 }}
              >
                <Text style={{ color: '#bfdbfe', fontWeight: '700' }}>
                  {voiceRecording ? (voiceBusy ? '...' : 'Done') : aiBusy ? '...' : 'Send'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

    </KeyboardAvoidingView>
  );
}