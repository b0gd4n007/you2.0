
// AI flow / intent tests: notes + logs classifier
// Dev-only: run from Metro by importing runAIFLowTests() and calling it once.

import { extractNoteCommands } from '../utils/logHelpers';
import { classifyForLogs } from '../services/intentRouter';

function shallowEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function normaliseLogs(logs) {
  return (logs || []).map((l) => ({
    category: l.category,
    text: l.text,
  }));
}

const TESTS = [
  {
    name: 'notes-only-simple',
    input: 'add this to my notes - I feel good today',
    expectNotes: ['I feel good today'],
    expectLogs: [],
    expectCleaned: '',
  },
  {
    name: 'notes-only-colon',
    input: 'Add to my notes: remember to buy marine plywood for the boat',
    expectNotes: ['remember to buy marine plywood for the boat'],
    expectLogs: [],
    expectCleaned: '',
  },
  {
    name: 'logs-food-and-gym',
    input: 'I ate chicken and rice for dinner and also went to the gym.',
    expectNotes: [],
    expectLogs: [
      { category: 'food' },
      { category: 'gym' },
    ],
    expectCleaned: '',
  },
  {
    name: 'logs-sleep-and-mood',
    input: 'Slept badly, only 5 hours, feeling anxious today.',
    expectNotes: [],
    expectLogs: [
      { category: 'sleep' },
      { category: 'mood' },
    ],
    expectCleaned: '',
  },
  {
    name: 'logs-walk-and-random',
    input: 'Went for a long walk by the canal and thought about the app design.',
    expectNotes: [],
    expectLogs: [
      { category: 'walk' },
    ],
    expectCleaned: 'and thought about the app design.',
  },
  {
    name: 'notes-plus-logs-mixed',
    input:
      'add this to my notes - today I realised I overcomplicate features. I ate tuna and rice. Also went to boxing and felt excited.',
    expectNotes: ['today I realised I overcomplicate features. I ate tuna and rice. Also went to boxing and felt excited.'],
    // In this test, because the whole message is captured as notes, we expect no logs
    expectLogs: [],
    expectCleaned: '',
  },
  {
    name: 'notes-command-then-logs-after',
    input:
      'add this to my notes - mum hates cold taps. I ate pasta for lunch and went to the gym, feeling calm afterwards.',
    expectNotes: ['mum hates cold taps. I ate pasta for lunch and went to the gym, feeling calm afterwards.'],
    expectLogs: [],
    expectCleaned: '',
  },
  {
    name: 'logs-then-free-text',
    input:
      'I went to the gym and then for a walk by the canal. Today I worked on the boat floor and felt proud.',
    expectNotes: [],
    expectLogs: [
      { category: 'gym' },
      { category: 'walk' },
    ],
    expectCleaned: 'Today I worked on the boat floor and felt proud.',
  },
  {
    name: 'complex-mix-no-notes',
    input:
      'I ate oats with protein for breakfast. Went for a walk. Worked on the app. Felt a bit low but calmer than last week.',
    expectNotes: [],
    expectLogs: [
      { category: 'food' },
      { category: 'walk' },
      { category: 'mood' },
    ],
    expectCleaned: 'Worked on the app.',
  },
];

export function runAIFLowTests() {
  console.log('========== RUNNING AI FLOW TESTS ==========');

  TESTS.forEach((t) => {
    const { name, input, expectNotes, expectLogs, expectCleaned } = t;

    const noteRes = extractNoteCommands(input);
    const logsRes = classifyForLogs(noteRes.cleanedText || input);

    const gotNotes = (noteRes.notes || []).map((n) => n.text);
    const gotLogs = normaliseLogs(logsRes.logs);
    const gotCleaned = logsRes.cleanedText || '';

    const expectedLogSummary = (expectLogs || []).map((e) => e.category).join(', ');
    const gotLogSummary = gotLogs.map((g) => g.category).join(', ');

    const notesOk = shallowEqual(gotNotes, expectNotes || []);
    const logsOk =
      (expectLogs || []).length === gotLogs.length &&
      (expectLogs || []).every((e, idx) => e.category === gotLogs[idx].category);
    const cleanedOk =
      (expectCleaned || '').trim() === (gotCleaned || '').trim();

    const pass = notesOk && logsOk && cleanedOk;

    if (pass) {
      console.log('✅', name);
    } else {
      console.log('❌', name);
      console.log('  input        :', input);
      console.log('  expect notes :', expectNotes);
      console.log('  got notes    :', gotNotes);
      console.log('  expect logs  :', expectedLogSummary);
      console.log('  got logs     :', gotLogSummary);
      console.log('  expect text  :', expectCleaned);
      console.log('  got text     :', gotCleaned);
    }
  });

  console.log('===========================================');
}
