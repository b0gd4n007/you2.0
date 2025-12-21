import { adaptAIMagicToReducer } from './src/utils/aiReducerHelpers.js';

const state = {
  baseline: [],
  execution: [
    { text: 'Transport', steps: [], targetDate: null, completed: false },
  ],
  creative: [],
};

console.log('existing transport update');
console.log(adaptAIMagicToReducer(state, { action: 'add', type: 'step', title: 'Transport', parent_title: null, targetDate: 123 }));

console.log('new hello create');
console.log(adaptAIMagicToReducer(state, { action: 'add', type: 'step', title: 'Hello', parent_title: null, targetDate: 456 }));
