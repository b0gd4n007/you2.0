// src/services/aiRouter.js

import { useTaskStore } from '../store/useTaskStore';
import { chatMagic } from './chatMagic';
import { adaptAIMagicToReducer, applyEditInstructionToThreads } from '../utils/aiReducerHelpers';
import { extractLocalClauseForTitle, inferDateDirectiveFromText } from '../utils/dateUtils';

// chat + action executor
export async function chatAndMaybeAct(userText, history = [], opts = {}) {
  const { threadId = 'main' } = opts || {};
  const { threads, setThreads } = useTaskStore.getState();

  const { reply, task_instructions } = await chatMagic({
    threads,
    userText,
    history,
    threadId,
  });

  // Apply any task ops silently
  const instructions = Array.isArray(task_instructions) ? task_instructions : [];
  let changed = 0;
  const actions = [];
  let stateObj = threads;

  const originalText = String(userText || '');

  if (instructions.length) {
    for (const hi of instructions) {
      const ops = adaptAIMagicToReducer(stateObj, hi) || [];
      for (const op of ops) {
        const before = JSON.stringify(stateObj);

        // IMPORTANT: infer dates locally around the title mention so they don't smear.
        const anchorTitle = (hi?.old_title || hi?.title || op?.text || '').trim();
        const clause = extractLocalClauseForTitle(originalText || '', anchorTitle);
        const inferred = inferDateDirectiveFromText(clause);

        let inferredPack = null;
        if (inferred?.ts != null) {
          const kind = inferred.kind || 'targetDate';
          inferredPack = { [kind]: inferred.ts, allDay: !!inferred.allDay };
        }

        stateObj = applyEditInstructionToThreads(op, stateObj, inferredPack);

        if (before !== JSON.stringify(stateObj)) {
          changed++;
          const label = op?.type ? `${op.type}` : 'op';
          const text = op?.text ? `: ${op.text}` : '';
          actions.push(`${label}${text}`);
        }
      }
    }
  }

  if (changed > 0) {
    setThreads(stateObj);
  }

  return { reply, actions, changed };
}
