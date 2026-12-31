import { family, signal } from "./patterns.js";
// Fit a TF-IDF model on the caller's own queue. No ticket data leaves PulseDesk.
const ignore = new Set(
  "the this that are can cannot with when from and please for have has help need issue error working not getting still after our your into but was now all using today again ticket".split(
    " ",
  ),
);
const aliases = new Map([
  ["signin", "login"],
  ["payments", "payment"],
  ["pay", "payment"],
  ["charged", "charge"],
  ["failed", "failure"],
  ["fails", "failure"],
  ["failing", "failure"],
  ["timeouts", "timeout"],
  ["uploads", "upload"],
  ["attachments", "attachment"],
  ["invoices", "invoice"],
  ["refunds", "refund"],
]);
const resolved = (t) => ["resolved", "closed"].includes(t.status);
function terms(text) {
  return (
    text
      .toLowerCase()
      .replace(/\b(sign|log)[ -]?in\b/g, "login")
      .match(/[\p{L}\p{N}]{3,32}/gu) || []
  )
    .filter((w) => !ignore.has(w))
    .map((w) => aliases.get(w) || w);
}
export function incidents(queue, now = Date.now()) {
  const docs = queue.slice(0, 300);
  const df = new Map();
  const vectors = docs.map((t) => {
    const counts = new Map();
    const add = (w, n) => counts.set(w, (counts.get(w) || 0) + n);
    terms(t.title).forEach((w) => add(w, 3));
    terms(t.description.slice(0, 1500)).forEach((w) => add(w, 1));
    for (const w of counts.keys()) df.set(w, (df.get(w) || 0) + 1);
    return counts;
  });
  for (const vector of vectors) {
    let sum = 0;
    for (const [word, n] of vector) {
      const weight = (1 + Math.log(n)) * (1 + Math.log((docs.length + 1) / (df.get(word) + 1)));
      vector.set(word, weight);
      sum += weight ** 2;
    }
    for (const [word, n] of vector) vector.set(word, n / Math.sqrt(sum));
  }
  const families = docs.map(family);
  const edges = docs.map(() => []);
  for (let i = 0; i < docs.length; i++) {
    for (let j = i + 1; j < docs.length; j++) {
      if (resolved(docs[i]) && resolved(docs[j])) continue;
      let score = 0;
      const hits = [];
      for (const [word, w] of vectors[i]) {
        const product = w * vectors[j].get(word);
        if (product) {
          score += product;
          hits.push([word, product]);
        }
      }
      const same = families[i] && families[i] === families[j];
      if (!same && (score < 0.36 || hits.length < 2)) continue;
      const match = {
        score: Math.round(100 * score),
        pattern: same ? signal(docs[i]) : undefined,
        terms: hits
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([w]) => w),
      };
      edges[i].push({ ...match, index: j });
      edges[j].push({ ...match, index: i });
    }
  }
  // Anchor every group on one report, avoiding transitive chains of weak matches.
  const used = new Set(),
    groups = [];
  const order = docs.map((_, i) => i).sort((a, b) => edges[b].length - edges[a].length);
  for (const i of order) {
    if (used.has(i) || resolved(docs[i])) continue;
    const matches = edges[i].sort((a, b) => b.score - a.score);
    const related = matches.filter((m) => !used.has(m.index) && !resolved(docs[m.index]));
    const history = matches.filter((m) => resolved(docs[m.index])).slice(0, 2);
    if (!related.length && !history.length) continue;
    const ids = [i, ...related.map((m) => m.index)];
    ids.forEach((id) => used.add(id));
    const start = Math.min(...ids.map((id) => +new Date(docs[id].createdAt)));
    const reports = ids.map((id) => docs[id]);
    const people = new Set(reports.map((t) => String(t.customer?._id || t.customer))).size;
    const burst = reports.filter((t) => now - new Date(t.createdAt) <= 86400000).length;
    const view = (m) => ({ id: docs[m.index]._id, score: m.score, terms: m.terms, pattern: m.pattern });
    groups.push({
      anchor: docs[i]._id,
      people,
      burst,
      start,
      related: related.map(view),
      history: history.map(view),
    });
  }
  return groups
    .sort((a, b) => b.people - a.people || b.burst - a.burst || b.related.length - a.related.length)
    .slice(0, 12);
}
