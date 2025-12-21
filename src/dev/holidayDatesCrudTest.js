/**
 * src/dev/holidayDatesCrudTest.js
 *
 * Runs one big "holiday" prompt that mixes:
 * add / rename / delete / complete + targetDate + completeBy at multiple levels.
 *
 * It logs AI output + final tree snapshot.
 * At the end it copies the whole log to clipboard (Expo Clipboard) so you don't manually scroll.
 */
import * as Clipboard from 'expo-clipboard';
import { chatMagic } from '../services/chatMagic';
import { adaptAIMagicToReducer, applyEditInstructionToThreads } from '../utils/aiReducerHelpers';
import { extractLocalClauseForTitle, inferDateDirectiveFromText } from '../utils/dateUtils';

const PROMPT = "I want to plan a holiday. Let\u2019s call it \u201cHoliday Barcelona\u201d.  First add some things under it: Flights on thursday 25 january 6pm, Hotel by 24january 2pm, Packing by 3pm today, Budget, Things to do.  Under Flights, add Compare prices, Book flights for next thursday when i get paid,, and Check baggage rules.  Under Hotel, add Pick area, Shortlist places, and Book hotel(26 january sometime)l.  Actually, under Shortlist places, add Check reviews and Check distance to metro.  Oh, rename Pick area to Pick neighborhood.  Under Packing, add Passport by 25 december, Clothes, Toiletries  Chargers.  Under Budget, add Food, Transport, Activities, Emergency cash.  Actually delete Emergency cash, I don\u2019t think I need that.  Passport is already done, so mark Passport as completed.  Oh, also rename Compare prices to Compare flight times.  I already checked reviews, so mark Check reviews as completed.  Under Things to do, add Sagrada Familia, Beach day, and Food spots.  Under Food spots, add Find tapas place and Save 3 cafes.  Actually delete Beach day.  That\u2019s it for now.";

function snapshot(threads) {
  const safe = JSON.parse(JSON.stringify(threads || {}));
  return JSON.stringify(safe, null, 2);
}

function logLine(lines, s) {
  lines.push(String(s));
  console.log(String(s));
}

export async function runHolidayDatesCrudTest() {
  const lines = [];
  logLine(lines, '========== HOLIDAY DATES CRUD TEST ==========');

  // Start from empty
  let threads = { baseline: [], execution: [], creative: [] };

  // Call AI once (your API)
  const { reply, task_instructions } = await chatMagic({
    threads,
    userText: PROMPT,
    history: [],
  });

  logLine(lines, 'AI reply:');
  logLine(lines, reply || '(no reply)');
  logLine(lines, 'AI instructions:');
  logLine(lines, JSON.stringify(task_instructions || [], null, 2));

  // Apply instructions with local date inference per title
  if (Array.isArray(task_instructions)) {
    for (const hi of task_instructions) {
      const ops = adaptAIMagicToReducer(threads, hi) || [];
      for (const op of ops) {
        const anchorTitle = (hi?.old_title || hi?.title || op?.text || '').trim();
        const clause = extractLocalClauseForTitle(PROMPT, anchorTitle);
        const inferred = inferDateDirectiveFromText(clause);
        let inferredPack = null;
        if (inferred?.ts != null) {
          const kind = inferred.kind || 'targetDate';
          inferredPack = kind === 'completeBy'
            ? { completeBy: inferred.ts, completeByAllDay: !!inferred.allDay }
            : { targetDate: inferred.ts, targetAllDay: !!inferred.allDay };
        }
        threads = applyEditInstructionToThreads(op, threads, inferredPack);
      }
    }
  }

  logLine(lines, 'FINAL THREADS SNAPSHOT:');
  logLine(lines, snapshot(threads));

  const full = lines.join('\n');
  try {
    // Small delay helps on Android emulators where clipboard sync can lag.
    await new Promise(r => setTimeout(r, 250));
    await Clipboard.setStringAsync(full);
    await new Promise(r => setTimeout(r, 250));
    const check = await Clipboard.getStringAsync();
    console.log(`✅ Copied HOLIDAY DATES CRUD TEST log to clipboard (${(check || '').length} chars)`);
  } catch (e) {
    console.log('❌ Clipboard copy failed:', e?.message || e);
  }

  logLine(lines, '=============================================');
}
