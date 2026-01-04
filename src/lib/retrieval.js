// src/lib/retrieval.js
// Tiny local retrieval so we can pull relevant past snippets without spending tokens.

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s) {
  const t = norm(s).split(' ').filter(Boolean);
  // drop super common tiny tokens
  return t.filter((x) => x.length >= 3).slice(0, 80);
}

export function rankSnippets(query, items, k = 5) {
  const q = tokens(query);
  if (!q.length) return [];
  const qset = new Set(q);

  const scored = (items || [])
    .map((it) => {
      const text = String(it?.text || it?.content || '').trim();
      const tks = tokens(text);
      let score = 0;
      for (const tk of tks) {
        if (qset.has(tk)) score += 1;
      }
      // light boost if exact phrase occurs
      const ntext = norm(text);
      const nquery = norm(query);
      if (nquery && ntext.includes(nquery)) score += 5;
      return { ...it, text, _score: score };
    })
    .filter((x) => x.text && x._score > 0)
    .sort((a, b) => b._score - a._score)
    .slice(0, k);

  return scored.map(({ _score, ...rest }) => rest);
}
