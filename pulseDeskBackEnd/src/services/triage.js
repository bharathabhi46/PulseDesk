// Small labelled reference corpus. Cosine similarity measures lexical overlap,
// not a probability. Keep all training examples independent of customer data.
const topics = [
  ["Network", "wifi wireless router red light modem internet network connectivity offline disconnected drops connection vpn broadband signal dns ethernet",
    "Check the affected location for outages and compare wired and wireless connections.",
    "Is the connection failing on every device or just one? Please include the router light colour and when the problem started."],
  ["Account access", "login password locked authentication mfa otp code reset access signin verification permissions account",
    "Check sign-in events, account lockout and reset delivery.",
    "What message appears when you try to sign in? Please leave out passwords and verification codes."],
  ["Billing", "payment billing invoice charge charged twice transaction refund subscription renewal card debit debited checkout money",
    "Compare the transaction status with the invoice and check for duplicate attempts.",
    "Could you share the transaction date and invoice reference? Please omit card and bank details."],
  ["Security", "phishing suspicious compromised breach hacked unauthorized stolen fraud fraudulent leak takeover security ransomware",
    "Follow the security incident process and review recent account activity.",
    "Please tell us when you first noticed the activity. Avoid opening suspicious links or sending passwords or codes."],
  ["Files", "upload attachment attach file pdf image screenshot download export import document csv",
    "Check file limits, permissions and storage errors.",
    "Which file type and approximate size did you try? Please include the error message without sharing private file contents."],
  ["Messaging", "notification email mail inbox delivery spam alerts reply messages receive receiving",
    "Check delivery events and notification preferences.",
    "Which message was missing and when did you expect it? Please check your spam folder as well."],
  ["Service reliability", "outage down slow crash crashes crashing timeout unavailable stuck blank frozen latency database server loading error 500 502 503 504",
    "Compare error logs and service health with the reported time.",
    "When did this start, and which screen or action is affected? Please mention whether others see the same error."],
  ["Product feedback", "feature request suggestion enhancement improve improvement cosmetic typo customization darkmode",
    "Check for an existing feature or related feedback.",
    "What are you trying to achieve, and how would this change help your workflow?"],
];
const generic = ["General", "", "Confirm the affected workflow and reproduce the problem.",
  "What steps led to this, and what did you expect to happen instead?"];
const words = s => s.toLowerCase().replace(/\b(?:no|not an?) outage|scroll down|down payment/g,"").replace(/wi[- ]fi/g,"wifi").replace(/log[ -]in/g,"login")
  .replace(/sign[ -]in/g,"signin").match(/[a-z0-9]+/g) || [];
const docs = topics.map(t => new Set(words(t[1])));
const weights = new Map([...new Set(docs.flatMap(d => [...d]))].map(w =>
  [w, Math.log((1 + docs.length) / (1 + docs.filter(d => d.has(w)).length)) + 1]));
const norm = d => Math.sqrt([...d].reduce((n,w) => n + weights.get(w)**2, 0));
function classify(title, body) {
  const vector = new Map();
  for (const w of words(title + " " + title + " " + body)) {
    if (weights.has(w)) vector.set(w, Math.min(3, (vector.get(w) || 0) + 1));
  }
  const length = Math.hypot(...[...vector].map(([w,n]) => n * weights.get(w))) || 1;
  // Give specific nouns and incident terms precedence over generic verbs.
  const ranked = docs.map((d,i) => {
    const hits = [...d].filter(w => vector.has(w));
    const boost = hits.some(w => ["hacked","compromised","fraud","ransomware","breach","unauthorized"].includes(w))
      ? 4 : hits.includes("invoice") ? 2 : 1;
    const score = boost * hits.reduce((n,w) => n + vector.get(w)*weights.get(w)**2,0)/(norm(d)*length);
    return {topic:topics[i], score, hits};
  }).sort((a,b) => b.score-a.score);
  return ranked[0].score ? ranked[0] : {topic:generic,hits:[]};
}

function severity(text) {
  const s = text.toLowerCase().replace(/\b(?:not|no|without) (?:an? )?(?:outage|down|blocked|breach|fraud|urgent|offline)\b/g,"");
  if (/\b(breach|fraud|hacked|compromised|ransomware|unauthorized (?:access|charge|login)|data leak)\b/.test(s))
    return ["urgent","Potential security incident or unauthorized activity."];
  const blocked = /\b(cannot|unable to|can['’]?t|blocked|locked out|not working|offline|down|unavailable|failed|disconnected)\b/.test(s.replace(/\b(scroll down|down payment)\b/g,""));
  if (/\b(outage|(?:server|site|production|database|service|website) (?:is )?(?:completely )?down)\b/.test(s) ||
     (blocked && /\b(everyone|all users|entire team|whole office|company.wide)\b/.test(s)))
    return ["urgent","An outage or widespread disruption was reported."];
  if (blocked ||
    /\b(charged twice|duplicate charge|crashes|payment failed|lost data)\b/.test(s))
    return ["high","A blocked task, repeated failure or financial issue was reported."];
  if (/\b(typo|cosmetic|feature request|suggestion|nice to have)\b/.test(s))
    return ["low","The request describes an improvement or minor correction."];
  return ["medium","No clear indication of a widespread outage or blocked workflow."];
}

export function triage(title, body) {
  const {topic:[topic,,nextStep,question],hits} = classify(title,body);
  const text = title + " " + body;
  const [detectedPriority,reason] = severity(text);
  const [label,score] = /\b(furious|angry|terrible|unacceptable|outraged)\b/i.test(text) ? ["angry",-0.9]
    : /\b(broken|frustrated|disappointed|failed|cannot|annoyed|not working)\b/i.test(text) ? ["negative",-0.45]
    : /\b(thanks|great|love|appreciate)\b/i.test(text) ? ["positive",0.7] : ["neutral",0];
  const sentences = body.split(/(?<=[.!?])\s+|\n+/).map(s=>s.trim()).filter(Boolean);
  const rank = s => words(s).filter(w=>hits.includes(w)).length + (/(error|cannot|failed|unable|not working|\d{3})/i.test(s)?3:0);
  const best = sentences.map(s=>({s,n:rank(s)})).sort((a,b)=>b.n-a.n)[0]?.s || title;
  const summary = best.length>220 ? best.slice(0,217)+"…" : best;
  const intro = score < 0 ? "I’m sorry this has been frustrating." : "Thanks for the details.";
  return {source:"local", topic, nextStep, evidence:hits.slice(0,5), reason, detectedPriority,
    summary, sentiment:{label,score}, suggestedReply:intro+" "+question};
}
