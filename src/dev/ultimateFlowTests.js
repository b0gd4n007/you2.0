
// ultimateFlowTests.js
// Combined tests: notes + logs + task-tree CRUD via AI reducer helpers.
//
// Dev-only: import { runUltimateFlowTests } and call it from a debug button
// or a temporary effect. Logs to Metro console, same style as crudTests.

import { extractNoteCommands } from '../utils/logHelpers';
import { classifyForLogs } from '../services/intentRouter';
import {
  adaptAIMagicToReducer,
  applyEditInstructionToThreads,
} from '../utils/aiReducerHelpers';

// --- helpers ---

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function simplifyThreads(tree) {
  const cleanLevel = (arr = []) =>
    arr.map((node) => ({
      text: (node.text || '').toLowerCase(),
      steps: cleanLevel(node.steps || []),
    }));

  return {
    baseline: cleanLevel(tree.baseline || []),
    execution: cleanLevel(tree.execution || []),
    creative: cleanLevel(tree.creative || []),
  };
}

function normaliseLogsForCompare(logs) {
  return (logs || []).map((l) => ({
    category: l.category,
    text: l.text,
  }));
}

// --- scenarios ---

const ULTIMATE_TESTS = [
  {
    name: 'ultimate-boat-day-no-notes',
    input:
      'I ate oats with protein for breakfast. Went to the gym. Add Deep House. At Deep House add bathroom. At bathroom add floor and insulation. Later I went for a walk.',
    initialThreads: {
      baseline: [],
      execution: [],
      creative: [],
    },
    aiInstructions: [
      // Pretend this came back from the LLM after seeing the cleanedText.
      { action: 'add', type: 'thread', title: 'Deep House' },
      { action: 'add', type: 'step', parent_title: 'Deep House', title: 'Bathroom' },
      {
        action: 'add',
        type: 'substep',
        parent_title: 'Bathroom',
        title: 'Floor',
      },
      {
        action: 'add',
        type: 'substep',
        parent_title: 'Bathroom',
        title: 'Insulation',
      },
    ],
    expectedThreads: {
      baseline: [],
      execution: [
        {
          text: 'Deep House',
          steps: [
            {
              text: 'Bathroom',
              steps: [
                { text: 'Floor', steps: [] },
                { text: 'Insulation', steps: [] },
              ],
            },
          ],
        },
      ],
      creative: [],
    },
    expectedLogCategories: ['food', 'gym', 'walk'],
  },
  {
    name: 'ultimate-mix-with-edit-delete-and-mood',
    input:
      'Felt a bit low but calmer than last week. I ate chicken and rice. Add Boat. At boat add floor. At floor add screws. Change boat to Deep House. Delete screws. Later I went for a walk by the canal.',
    initialThreads: {
      baseline: [],
      execution: [],
      creative: [],
    },
    aiInstructions: [
      { action: 'add', type: 'thread', title: 'Boat' },
      { action: 'add', type: 'step', parent_title: 'Boat', title: 'Floor' },
      {
        action: 'add',
        type: 'substep',
        parent_title: 'Floor',
        title: 'Screws',
      },
      {
        action: 'edit',
        type: 'thread',
        old_title: 'Boat',
        title: 'Deep House',
      },
      {
        action: 'delete',
        type: 'substep',
        parent_title: 'Floor',
        title: 'Screws',
      },
    ],
    expectedThreads: {
      baseline: [],
      execution: [
        {
          text: 'Deep House',
          steps: [
            {
              text: 'Floor',
              steps: [],
            },
          ],
        },
      ],
      creative: [],
    },
    expectedLogCategories: ['mood', 'food', 'walk'],
  },
];

export async function runUltimateFlowTests() {
  console.log('========== RUNNING ULTIMATE FLOW TESTS ==========');

  for (const t of ULTIMATE_TESTS) {
    const {
      name,
      input,
      initialThreads,
      aiInstructions,
      expectedThreads,
      expectedLogCategories,
    } = t;

    // 1) Notes pass (we expect none in these scenarios)
    const noteRes = extractNoteCommands(input);

    // 2) Logs classification on remaining text
    const logsRes = classifyForLogs(noteRes.cleanedText || input);

    const gotLogs = normaliseLogsForCompare(logsRes.logs);
    const gotLogCategories = gotLogs.map((l) => l.category);

    const expectedLogCats = expectedLogCategories || [];

    const logsOk =
      expectedLogCats.length === gotLogCategories.length &&
      expectedLogCats.every((c, idx) => c === gotLogCategories[idx]);

    // 3) Simulate AI → reducer pipeline using the cleaned text's implied intent.
    let state = clone(initialThreads);
    let anyTouched = false;
    const inferredTargetDate = null;

    for (const ins of aiInstructions || []) {
      const ops = adaptAIMagicToReducer(state, ins) || [];
      for (const op of ops) {
        const before = JSON.stringify(state);
        state = applyEditInstructionToThreads(op, state, inferredTargetDate);
        const after = JSON.stringify(state);
        if (before !== after) anyTouched = true;
      }
    }

    const simpleActual = simplifyThreads(state);
    const simpleExpected = simplifyThreads(expectedThreads);

    const threadsOk =
      JSON.stringify(simpleActual) === JSON.stringify(simpleExpected);

    const pass = logsOk && threadsOk && anyTouched;

    if (pass) {
      console.log('✅', name);
    } else {
      console.log('❌', name);
      console.log('  input          :', input);
      console.log('  logs expected  :', expectedLogCats.join(', '));
      console.log('  logs got       :', gotLogCategories.join(', '));
      console.log('  threads expect :', JSON.stringify(simpleExpected, null, 2));
      console.log('  threads got    :', JSON.stringify(simpleActual, null, 2));
    }
  }

  console.log('===============================================');
}
