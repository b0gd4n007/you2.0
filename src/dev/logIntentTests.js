// logIntentTests.js
// Tiny manual test helper for the rule-based log classifier.
// Import and call runLogIntentTests() from a dev button or Metro console.

import { classifyForLogs } from '../services/intentRouter';

export function runLogIntentTests() {
  const samples = [
    "I ate chicken and rice for dinner and also went to the gym.",
    "Slept badly, only 5 hours, feeling anxious today.",
    "Went for a long walk by the canal.",
    "Today I worked on the app and felt oddly calm.",
  ];

  console.log("===== LOG INTENT TESTS =====");
  for (const text of samples) {
    const res = classifyForLogs(text);
    console.log("INPUT:", text);
    console.log("CLEANED:", res.cleanedText);
    console.log("LOGS:", JSON.stringify(res.logs, null, 2));
    console.log("--------------------------");
  }
}
