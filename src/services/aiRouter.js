// src/services/aiRouter.js

import { useTaskStore } from '../store/useTaskStore';
import { chatMagic } from './chatMagic';
import { adaptAIMagicToReducer, applyEditInstructionToThreads } from '../utils/aiReducerHelpers';
import { extractLocalClauseForTitle, inferDateDirectiveFromText } from '../utils/dateUtils';

// chat + suggestion generator
export async function chatAndMaybeAct(userText, history) {
  const { threads } = useTaskStore.getState();

  const { reply, task_instructions } = await chatMagic({
    threads,
    userText,
    history,
  });

  // DO NOT mutate tasks here.
  // We just return suggestions; UI will ask for confirmation.
  return {
    reply,
    suggestedInstructions: task_instructions || [],
  };
}

// helper to actually apply the suggested instructions
export function applySuggestedInstructions(instructions, originalText) {
  const { threads, setThreads } = useTaskStore.getState();
  let stateObj = threads;
  let changed = 0;

  if (Array.isArray(instructions)) {
    for (const hi of instructions) {
      const ops = adaptAIMagicToReducer(stateObj, hi) || [];
      for (const op of ops) {
        const before = JSON.stringify(stateObj);

        // IMPORTANT: do NOT apply a single inferred timestamp to the whole message.
        // Infer dates locally around the title mention so they don't smear.
        const anchorTitle = (hi?.old_title || hi?.title || op?.text || '').trim();
        const clause = extractLocalClauseForTitle(originalText || '', anchorTitle);
        const inferred = inferDateDirectiveFromText(clause);

        let inferredPack = null;
        if (inferred?.ts != null) {
          const kind = inferred.kind || 'targetDate';
          // carry allDay so date-only inputs don't get "random" times
          inferredPack = kind === 'completeBy'
            ? { completeBy: inferred.ts, completeByAllDay: !!inferred.allDay }
            : { targetDate: inferred.ts, targetAllDay: !!inferred.allDay };
        }

        stateObj = applyEditInstructionToThreads(op, stateObj, inferredPack);
        if (before !== JSON.stringify(stateObj)) changed++;
      }
    }
  }

  if (changed > 0) {
    setThreads(stateObj);
  }

  return changed;
}
