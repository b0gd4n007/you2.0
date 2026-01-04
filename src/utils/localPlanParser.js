// src/utils/localPlanParser.js
//
// Fast local parser for "Barcelona-style" prompts + a lightweight pre-parser
// that reshapes more natural human prompts ("work on CV, LinkedIn... For CV...")
// into the same canonical form.
//
// This is intentionally dumb-and-fast: regex + heuristics. If it can't parse,
// caller should fall back to the model.

const normalizeSpaces = (s) => String(s || '').replace(/\s+/g, ' ').trim();

const stripQuotes = (s) =>
  String(s || '').replace(/[\u201c\u201d"']/g, '').trim();

// Turn "a, b and c" into [a,b,c]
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

// Clean a title-ish chunk into something consistent.
const cleanTitle = (s) => {
  if (!s) return '';
  let x = stripQuotes(String(s).trim());
  // remove markdown-ish emphasis
  x = x.replace(/\*+/g, '');
  // strip parenthetical chatter, but keep the outer text
  x = x.replace(/\([^)]*\)/g, ' ').trim();
  x = x.replace(/[.,;:]+$/g, '').trim();
  // Common "title + date phrase" pattern
  x = x.split(/\s+\b(on|by|at|for)\b\s+/i)[0].trim();
  x = x.replace(/\s{2,}/g, ' ').trim();
  return x;
};

// Convert human prompt -> canonical Barcelona-style prompt.
// Returns null if it doesn't look like the supported human format.
export function canonicalizeHumanPrompt(rawText) {
  const raw = String(rawText || '');
  const t = normalizeSpaces(raw);
  if (!t) return null;

  // Heuristic: this format basically always has "work on X, Y".
  if (!/\bwork on\b/i.test(t)) return null;

  // 1) root title
  let root = '';
  const mExplicit = t.match(/\bcreate\s*s?a?\s*thread\s*called\s*([^).]+)\)/i);
  if (mExplicit?.[1]) root = cleanTitle(mExplicit[1]);
  if (!root) {
    const mAbout = t.match(/\babout\s+([^(.]+?)(?:\(|\.|,|$)/i);
    if (mAbout?.[1]) root = cleanTitle(mAbout[1]);
  }
  if (!root) return null;

  // 2) buckets under root
  const mBuckets = t.match(/\bwork on\s+([^\.]+)\./i);
  const buckets = mBuckets?.[1] ? splitList(mBuckets[1]).map(cleanTitle).filter(Boolean) : [];
  if (!buckets.length) return null;

  // 3) carve the text into per-bucket segments
  const bucketNorm = new Map();
  for (const b of buckets) bucketNorm.set(b.toLowerCase(), b);

  const markers = [];
  const markerRe = /\b(for|at|under)\s+([^,\.]+?)\s*,/gi;
  let mm;
  while ((mm = markerRe.exec(t))) {
    const bucketCandidate = cleanTitle(mm[2]);
    const hit = bucketNorm.get(bucketCandidate.toLowerCase());
    if (!hit) continue;
    markers.push({ bucket: hit, start: mm.index, end: markerRe.lastIndex });
  }

  // If we can't find any segments, still return root+buckets.
  const segments = new Map();
  for (let i = 0; i < markers.length; i++) {
    const cur = markers[i];
    const next = markers[i + 1];
    const body = t.slice(cur.end, next ? next.start : t.length).trim();
    segments.set(cur.bucket, body);
  }

  // Helper: rewrite "i already did X so mark that completed" -> explicit.
  const rewriteImplicitCompletion = (s) => {
    let out = String(s || '');
    out = out.replace(
      /\b(i\s+already\s+did|already\s+did)\s+(?:the\s+)?([^.,;]+?)\s+so\s+mark\s+(?:that|it)\s+(?:as\s+)?completed\b/gi,
      (_m, _p1, what) => `mark ${what} as completed`,
    );
    return out;
  };

  // Helper: strip noisy filler inside segments.
  const cleanSegment = (s) => {
    let x = String(s || '');
    x = rewriteImplicitCompletion(x);
    // drop explicit "forget this" / explanatory parentheticals
    x = x.replace(/\*[^*]*\*/g, ' ');
    x = x.replace(/\([^)]*forget[^)]*\)/gi, ' ');
    x = x.replace(/\([^)]*special case[^)]*\)/gi, ' ');
    x = x.replace(/\s{2,}/g, ' ');
    return x.trim();
  };

  // Helper: extract list items from a segment.
  const extractItems = (segmentBody) => {
    const body = cleanSegment(segmentBody);
    if (!body) return { adds: [], completes: [] };

    // Pull explicit completes: "mark X as completed" (fast parser already supports it)
    const completes = [];
    const compRe = /\bmark\s+([^,\.]+?)\s+as\s+completed\b/gi;
    let cm;
    while ((cm = compRe.exec(body))) {
      const what = cleanTitle(cm[1]);
      if (what) completes.push(what);
    }

    // Remove those clauses from the add list so they don't become tasks.
    const bodyNoCompletes = body.replace(compRe, ' ');

    // Normalize leading intent phrases
    let listish = bodyNoCompletes
      .replace(/\bi\s+need\s+to\b/gi, '')
      .replace(/\bi\s+need\b/gi, '')
      .replace(/\bneed\s+to\b/gi, '')
      .replace(/\bi\s+want\s+to\b/gi, '')
      .replace(/\bi\s+want\b/gi, '')
      .replace(/\bi\s+have\s+to\b/gi, '')
      .replace(/\bi\s+have\b/gi, '')
      .replace(/\bi\s+should\b/gi, '')
      .replace(/\bthen\s+for\s+it\s+add\b/gi, 'add')
      .replace(/\bto\s+the\s+list\b/gi, '')
      .replace(/\bto\s+list\b/gi, '')
      .replace(/\badd\b/gi, '');

    listish = listish.replace(/\s{2,}/g, ' ').trim();

    // Split on commas + "and"
    const rawItems = splitList(listish)
      .map((x) => x.replace(/^\s*(?:and|also)\s+/i, '').trim())
      .filter(Boolean);

    const adds = rawItems
      .map((it) => it.replace(/^\s*\.+/, '').trim())
      .map(cleanTitle)
      .filter(Boolean);

    return { adds, completes };
  };

  // 4) Build canonical prompt
  const parts = [];
  parts.push(`Let’s call it "${root}".`);
  parts.push(`First add some things under it: ${buckets.join(', ')}.`);

  for (const b of buckets) {
    const seg = segments.get(b);
    if (!seg) continue;
    const { adds, completes } = extractItems(seg);
    if (adds.length) parts.push(`Under ${b}, add ${adds.join(', ')}.`);
    for (const c of completes) {
      parts.push(`mark ${c} as completed.`);
    }
  }

  // Keep trailing global "Actually change X to DATE" clauses as-is.
  // These are important for date overrides.
  const changeMatch = t.match(/\bactually\s*,?\s*change\s+[^.]+\./i);
  if (changeMatch?.[0]) parts.push(changeMatch[0].trim());

  return parts.join(' ');
}

// Parse Barcelona-style prompt into "AImagic"-like instructions.
export function parseFastLocalPlan(text) {
  try {
    const raw = String(text || '');
    if (!raw.trim()) return [];

    const canonical = canonicalizeHumanPrompt(raw);
    const t = normalizeSpaces(canonical || raw);

    const plan = [];
    const seen = new Set();
    const push = (obj) => {
      const key = JSON.stringify(obj);
      if (seen.has(key)) return;
      seen.add(key);
      plan.push(obj);
    };

    // Root thread: call it "X" OR call it X
    const mRoot = t.match(/\bcall it\s*(?:[\"\u201c\u201d']([^\"\u201c\u201d']+)[\"\u201c\u201d']|([^\.]+?))(?:\.|,|$)/i);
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

    // "First add some things under it: ..."
    const mFirst = t.match(/\bfirst\s+add\s+some\s+things\s+under\s+it\s*:\s*([^.]*)/i);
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

    // "Under X, add ..." (children under any parent)
    const underRe = /\bunder\s+([^,\.]+?)\s*,?\s*add\s+([^\.]+?)(?:\.|$)/gi;
    let um;
    while ((um = underRe.exec(t))) {
      const parent = cleanTitle(um[1]);
      const kids = splitList(um[2]);
      for (const k of kids) {
        const title = cleanTitle(k);
        if (!title) continue;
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

    // Renames
    const renRe = /\brename\s+([^,\.]+?)\s+to\s+([^,\.]+?)(?:\.|,|$)/gi;
    let rm;
    while ((rm = renRe.exec(t))) {
      const from = cleanTitle(rm[1]);
      const to = cleanTitle(rm[2]);
      if (from && to) {
        push({
          action: 'edit',
          type: 'thread',
          title: to,
          old_title: from,
          parent_title: null,
          targetDate: null,
        });
      }
    }

    // Deletes (ignore delete everything)
    const delRe = /\bdelete\s+([^,\.]+?)(?:\.|,|$)/gi;
    let dm;
    while ((dm = delRe.exec(t))) {
      const what = cleanTitle(dm[1]);
      if (!what) continue;
      if (/\b(all|everything)\b/i.test(what)) continue;
      push({
        action: 'delete',
        type: 'thread',
        title: what,
        old_title: null,
        parent_title: null,
        targetDate: null,
      });
    }

    // Completes
    const compRe = /\bmark\s+([^,\.]+?)\s+as\s+completed\b/gi;
    let cm;
    while ((cm = compRe.exec(t))) {
      const what = cleanTitle(cm[1]);
      if (what) {
        push({
          action: 'complete',
          type: 'thread',
          title: what,
          old_title: null,
          parent_title: null,
          targetDate: null,
        });
      }
    }

    return plan;
  } catch {
    return [];
  }
}
