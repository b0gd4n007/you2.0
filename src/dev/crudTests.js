
// src/dev/crudTests.js
// Dev-only CRUD + AI integration tests. Run in dev, logs to Metro console.

import { askAIToEdit } from '../services/AImagic';
import {
  adaptAIMagicToReducer,
  applyEditInstructionToThreads,
} from '../utils/aiReducerHelpers';

// Deep clone helper so we don't mutate originals.
function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// Normalize text for comparisons.
// We intentionally compare case-insensitively here because users type with
// arbitrary capitalization, and our AI may return different casing depending
// on phrasing. The app should treat titles as the same regardless of case.
const normalizeText = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();

// Strip timestamps + keep only the fields we care about for deterministic
// comparisons in dev tests.
function simplifyThreads(tree) {
  const cleanLevel = (arr = []) =>
    arr.map((node) => ({
      text: normalizeText(node.text),
      completed: !!node.completed,
      steps: cleanLevel(node.steps || []),
    }));

  return {
    baseline: cleanLevel(tree.baseline || []),
    execution: cleanLevel(tree.execution || []),
    creative: cleanLevel(tree.creative || []),
  };
}

// Apply one natural-language prompt to a threads object using the same
// AI + reducer pipeline as the real app.
async function applyPromptWithAI(initialThreads, prompt) {
  const state0 = clone(initialThreads);

  const aiInstructions = await askAIToEdit({
    threads: state0,
    instruction: prompt,
  });

  if (!aiInstructions || !aiInstructions.length) {
    return {
      state: state0,
      meta: {
        ok: false,
        reason: 'AI returned no instructions',
      },
    };
  }

  let state = state0;
  let anyTouched = false;
  const inferredTargetDate = null;

  for (const ins of aiInstructions) {
    const ops = adaptAIMagicToReducer(state, ins) || [];
    for (const op of ops) {
      const before = JSON.stringify(state);
      state = applyEditInstructionToThreads(op, state, inferredTargetDate);
      const after = JSON.stringify(state);
      if (before !== after) anyTouched = true;
    }
  }

  return {
    state,
    meta: {
      ok: anyTouched,
      reason: anyTouched ? 'ok' : 'no changes applied',
      aiInstructions,
    },
  };
}

/**
 * TESTS
 *
 * Each test:
 *  - name: label
 *  - initial: simplified threads (only text + steps)
 *  - prompt: the NL command
 *  - expected: simplified threads after applying the prompt
 */
const TESTS = [
  {
    name: 'holiday-barcelona-single-message',
    initial: { baseline: [], execution: [], creative: [] },
    prompt: "I want to plan a holiday. Let\u2019s call it Holiday Barcelona.\nFirst, add some things under it: Flights, Hotel, Packing, Budget, Things to do.\n\nUnder Flights, add Compare prices, Book flights, and Check baggage rules.\n\nUnder Hotel, add Pick area, Shortlist places, and Book hotel.\n\nActually, under Shortlist places, add Check reviews and Check distance to metro.\n\nOh, rename Pick area to Pick neighborhood.\n\nUnder Packing, add Passport, Clothes, Toiletries, Chargers.\n\nUnder Budget, add Food, Transport, Activities, Emergency cash.\n\nActually delete Emergency cash, I don\u2019t think I need that.\n\nPassport is already done, so mark Passport as completed.\n\nOh, also rename Compare prices to Compare flight times.\n\nI already checked reviews, so mark Check reviews as completed.\n\nUnder Things to do, add Sagrada Familia, Beach day, and Food spots.\n\nUnder Food spots, add Find tapas place and Save 3 cafes.\n\nActually delete Beach day.\n\nThat\u2019s it for now.",
    expected: {
  "baseline": [],
  "execution": [
    {
      "text": "Holiday Barcelona",
      "completed": false,
      "steps": [
        {
          "text": "Flights",
          "completed": false,
          "steps": [
            {
              "text": "Compare Flight Times",
              "completed": false,
              "steps": []
            },
            {
              "text": "Book Flights",
              "completed": false,
              "steps": []
            },
            {
              "text": "Check Baggage Rules",
              "completed": false,
              "steps": []
            }
          ]
        },
        {
          "text": "Hotel",
          "completed": false,
          "steps": [
            {
              "text": "Pick Neighborhood",
              "completed": false,
              "steps": []
            },
            {
              "text": "Shortlist Places",
              "completed": false,
              "steps": [
                {
                  "text": "Check Reviews",
                  "completed": true,
                  "steps": []
                },
                {
                  "text": "Check Distance To Metro",
                  "completed": false,
                  "steps": []
                }
              ]
            },
            {
              "text": "Book Hotel",
              "completed": false,
              "steps": []
            }
          ]
        },
        {
          "text": "Packing",
          "completed": false,
          "steps": [
            {
              "text": "Passport",
              "completed": true,
              "steps": []
            },
            {
              "text": "Clothes",
              "completed": false,
              "steps": []
            },
            {
              "text": "Toiletries",
              "completed": false,
              "steps": []
            },
            {
              "text": "Chargers",
              "completed": false,
              "steps": []
            }
          ]
        },
        {
          "text": "Budget",
          "completed": false,
          "steps": [
            {
              "text": "Food",
              "completed": false,
              "steps": []
            },
            {
              "text": "Transport",
              "completed": false,
              "steps": []
            },
            {
              "text": "Activities",
              "completed": false,
              "steps": []
            }
          ]
        },
        {
          "text": "Things To Do",
          "completed": false,
          "steps": [
            {
              "text": "Sagrada Familia",
              "completed": false,
              "steps": []
            },
            {
              "text": "Food Spots",
              "completed": false,
              "steps": [
                {
                  "text": "Find Tapas Place",
                  "completed": false,
                  "steps": []
                },
                {
                  "text": "Save 3 Cafes",
                  "completed": false,
                  "steps": []
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "creative": []
},
  },
];

// MAIN ENTRY
export async function runCrudTests() {
  console.log('========== RUNNING CRUD TESTS (AI) ==========');

  for (const t of TESTS) {
    if (t.skip) {
      console.log(`⏭️  skipping ${t.name}`);
      continue;
    }
    try {
      const { state, meta } = await applyPromptWithAI(t.initial, t.prompt);
      const simpleActual = simplifyThreads(state);
      const simpleExpected = simplifyThreads(t.expected);

      const pass =
        JSON.stringify(simpleActual) === JSON.stringify(simpleExpected);

      if (pass) {
        console.log(`✅ ${t.name}`);
      } else {
        console.log(`❌ ${t.name}`);
        console.log('   prompt   :', t.prompt);
        console.log('   meta     :', meta);
        console.log(
          '   expected :',
          JSON.stringify(simpleExpected, null, 2)
        );
        console.log('   got      :', JSON.stringify(simpleActual, null, 2));
      }
    } catch (err) {
      console.log(`❌ ${t.name} threw error`, err);
    }
  }

  console.log('=============================================');
}
