// Canonical symptom families supplement lexical similarity. Keep categories separate.
const rules = [
  ["Network outage", /\b(wi[ -]?fi|internet|router|modem|broadband|network|ethernet|wireless)\b/, /\b(red (light|led)|disconnected|offline|down|lost|outage|unavailable|no (internet|connection|signal|network)|not (working|connecting)|cannot connect|can['’]?t connect|unable to connect|connection (failed|drops))\b/],
  ["Login failure", /\b(log[ -]?in|sign[ -]?in|authentication|sso)\b/, /\b(failed|fails|unable|cannot|can['’]?t|error|unavailable|not working|blocked)\b/],
  ["Payment failure", /\b(payment|checkout|transaction)\b/, /\b(fail(ed|s|ure)?|declined|unavailable|timed? out|not working|error)\b/],
  ["Upload failure", /\b(upload(s|ing)?|attachment(s)?|attach)\b/, /\b(fail(ed|s|ure)?|cannot|can['’]?t|unable|broken|error|not working|stuck)\b/],
  ["Service interruption", /\b(site|website|app|platform|server|database|service)\b/, /\b(outage|offline|unavailable|down|50[0234])\b/],
];
export function signal(ticket) {
  const text = (ticket.title + " " + ticket.description.slice(0,1500)).toLowerCase();
  if (/\b(no outage|not down|is back online|already restored|now working|no longer offline|outage resolved)\b/.test(text)) return "";
  return rules.find(([,area,failure]) => area.test(text) && failure.test(text))?.[0] || "";
}
export const area = ticket => (ticket.category || "General").trim().toLowerCase();
export const family = t => signal(t) ? JSON.stringify([area(t), signal(t)]) : "";

const tokens = t => new Set((t.title+" "+t.description.slice(0,1500)).toLowerCase()
  .replace(/wi-fi/g,"wifi").match(/[a-z0-9]{3,}/g)?.filter(w=>!["the","and","for","with","this","cannot","not","help","please","issue","problem","working","from","does","error"].includes(w)));
export function relevance(a,b) {
  const x=tokens(a), y=tokens(b);
  const overlap=[...x].filter(w=>y.has(w)).length;
  const score=overlap/Math.sqrt(Math.max(1,x.size*y.size));
  if (signal(a) && signal(b) && signal(a)!==signal(b)) return 0;
  if (signal(a) && signal(a)===signal(b)) return .7+.3*score;
  return overlap>=2 && score>=.38 ? score : 0;
}
