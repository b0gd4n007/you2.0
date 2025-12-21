// targetDateScopeTests.js
// Dev-only sanity checks for local date/time inference.
// These tests ensure a date/time attached to one item in a long prompt
// does NOT leak to unrelated items (the "everything becomes 6pm" bug).

import { inferTargetDateNearTitle } from '../utils/dateUtils';

function fmt(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  return d.toISOString();
}

export function runTargetDateScopeTests() {
  console.log('========== RUNNING TARGET DATE SCOPE TESTS ==========');

  const prompt =
    'I want to plan a holiday. Let\'s call it "Holiday Barcelona". First add some things under it: Flights on thursday 25 january 6pm, Hotel, Packing, Budget, Things to do. Under Packing, add Passport, Clothes on 29 december, Toiletries on 15 march, Chargers.';

  const cases = [
    { title: 'Holiday Barcelona', expect: null },
    { title: 'Flights', expectIncludes: 'T18:00:00' },
    { title: 'Hotel', expect: null },
    { title: 'Packing', expect: null },
    { title: 'Clothes', expectIncludes: 'T00:00:00' },
    { title: 'Toiletries', expectIncludes: 'T00:00:00' },
  ];

  let pass = true;

  for (const c of cases) {
    const res = inferTargetDateNearTitle(prompt, c.title);
    const got = fmt(res?.ts);

    if (c.expect === null) {
      if (got !== null) {
        pass = false;
        console.log('❌', c.title, 'expected null, got', got);
      } else {
        console.log('✅', c.title, '-> null');
      }
    } else if (c.expectIncludes) {
      if (!got || !got.includes(c.expectIncludes)) {
        pass = false;
        console.log('❌', c.title, 'expected timestamp containing', c.expectIncludes, 'got', got);
      } else {
        console.log('✅', c.title, '->', got);
      }
    }
  }

  if (pass) {
    console.log('✅ target-date-scope: PASS');
  } else {
    console.log('❌ target-date-scope: FAIL');
  }

  console.log('====================================================');
}
