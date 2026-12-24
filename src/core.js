'use strict';
/*
 * AI Support Triage Lab — core engine.
 *
 * Honest scope: this is a rule-based + TF-IDF centroid classifier written
 * from scratch. It is NOT an LLM and makes no claim to be one. Confidence
 * is a heuristic derived from cosine score + margin, not a calibrated
 * probability. Low-confidence and sensitive tickets always route to humans;
 * the system only ever *suggests* replies, it never auto-sends.
 */
const DATA = (typeof module !== 'undefined' && module.exports)
  ? require('./data.js')
  : { INTENTS, TRAINING, EVAL_SET, INBOX, TEMPLATES, SLA_HOURS }; // browser globals from data.js

const { INTENTS, TRAINING, TEMPLATES, SLA_HOURS } = DATA;

const STOPWORDS = new Set(('a an the and or but if then else when at by for with about into through after over between out against during without before under around among i me my we our you your he she they them it its this that these those am is are was were be been being have has had do does did will would can could should may might must shall to of in on as from so than too very just please hi hello thank thanks').split(' '));

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(w => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
}

/* ---------- TF-IDF centroid model ---------- */
function buildModel(training) {
  const docs = training.map(([intent, text]) => ({ intent, tokens: tokenize(text) }));
  const df = new Map();
  for (const d of docs) for (const t of new Set(d.tokens)) df.set(t, (df.get(t) || 0) + 1);
  const idf = new Map();
  for (const [t, n] of df) idf.set(t, Math.log((1 + docs.length) / (1 + n)) + 1);
  const vectorize = tokens => {
    const counts = new Map();
    for (const t of tokens) counts.set(t, (counts.get(t) || 0) + 1);
    const vec = new Map();
    for (const [t, c] of counts) vec.set(t, (1 + Math.log(c)) * (idf.get(t) || Math.log(1 + docs.length) + 1));
    return normalize(vec);
  };
  const centroids = {};
  for (const intent of INTENTS) {
    const sum = new Map();
    const mine = docs.filter(d => d.intent === intent);
    for (const d of mine) for (const [t, v] of vectorize(d.tokens)) sum.set(t, (sum.get(t) || 0) + v / mine.length);
    centroids[intent] = normalize(sum);
  }
  return { idf, vectorize, centroids, docCount: docs.length };
}
function normalize(vec) {
  let norm = 0;
  for (const v of vec.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  const out = new Map();
  for (const [t, v] of vec) out.set(t, v / norm);
  return out;
}
function cosine(a, b) {
  let s = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [t, v] of small) if (big.has(t)) s += v * big.get(t);
  return s;
}

const MODEL = buildModel(TRAINING);

/* Transparent phrase rules layered on top of TF-IDF. Each boost is small
 * enough that strong TF-IDF evidence can still win. */
const RULES = [
  ['billing', /\b(refund|charged twice|duplicate charge|invoice|receipt|vat|billing|payment failed|card (was )?declined)\b/i, 0.16],
  ['bug', /\b(crash|crashes|error 500|blank screen|not loading|freezes|broken|stopped working|times out)\b/i, 0.16],
  ['how-to', /\b(how do i|how can i|where (can|do) i|where is the|show me how)\b/i, 0.14],
  ['account', /\b(password reset|cannot log in|cant log in|locked out|delete my account|two factor|authenticator|merge two accounts|hacked)\b/i, 0.16],
  ['complaint', /\b(unacceptable|disappointed|escalate|complaint|terrible|awful|furious|ignored my|manager)\b/i, 0.16],
  ['sales', /\b(demo|pricing|quote|enterprise plan|procurement|pilot|seats|discount|trial extension|extend the trial)\b/i, 0.16],
];

function classify(text) {
  const tokens = tokenize(text);
  const vec = MODEL.vectorize(tokens);
  const scores = INTENTS.map(intent => {
    let score = cosine(vec, MODEL.centroids[intent]);
    const fired = [];
    for (const [ruleIntent, re, boost] of RULES) {
      if (ruleIntent === intent && re.test(String(text || ''))) { score += boost; fired.push(re.source.slice(0, 40)); }
    }
    return { intent, score: round4(score), rulesFired: fired };
  }).sort((a, b) => b.score - a.score);
  const top = scores[0], second = scores[1];
  const margin = top.score - second.score;
  // Heuristic confidence, explicitly not a calibrated probability.
  const confidence = tokens.length === 0 ? 0.05
    : clamp(0.28 + top.score * 0.62 + margin * 0.85, 0.05, 0.95);
  return { intent: top.intent, confidence: round4(confidence), margin: round4(margin), scores, tokenCount: tokens.length };
}

/* ---------- Language stub (English / Nigerian Pidgin markers) ---------- */
const PIDGIN_MARKERS = ['abeg', 'wetin', 'una', 'wahala', 'dey', 'don', 'sha', 'fit', 'na', 'waka', 'sabi', 'chop', 'no dey', 'i don', 'e don', 'make we', 'how far'];
const ENGLISH_MARKERS = ['the', 'please', 'thank', 'hello', 'account', 'please help', 'i need', 'we need', 'can you', 'how do', 'we are', 'can we', 'this is', 'support', 'our team', 'immediately'];
function detectLanguage(text) {
  const lower = ' ' + String(text || '').toLowerCase().replace(/[^a-z ]+/g, ' ') + ' ';
  let pidgin = 0; const pidginHits = [];
  for (const m of PIDGIN_MARKERS) if (lower.includes(' ' + m + ' ') || lower.includes(' ' + m + 's ')) { pidgin++; pidginHits.push(m); }
  let english = 0;
  for (const m of ENGLISH_MARKERS) if (lower.includes(m)) english++;
  if (pidgin >= 2) return { language: 'Nigerian Pidgin (stub)', code: 'pcm', confidence: round4(Math.min(0.95, 0.55 + pidgin * 0.1)), markers: pidginHits };
  if (pidgin === 1) return { language: 'Mixed English/Pidgin (stub)', code: 'mixed', confidence: 0.5, markers: pidginHits };
  if (english >= 1) return { language: 'English', code: 'en', confidence: 0.8, markers: [] };
  return { language: 'Unknown (stub)', code: 'unknown', confidence: 0.3, markers: [] };
}

/* ---------- Urgency, sensitivity, CSAT risk ---------- */
const URGENCY_SIGNALS = [
  [/\b(urgent|immediately|asap|right now|today)\b/i, 18, 'time pressure'],
  [/\b(all users|whole team|everyone|company-wide|blocked|cannot work|cant work)\b/i, 22, 'wide impact'],
  [/\b(down|outage|blank for all|not loading|error 500)\b/i, 16, 'service down'],
  [/\b(charged twice|duplicate charge|refund)\b/i, 12, 'money at stake'],
  [/\b(hacked|compromised|security|breach)\b/i, 24, 'security risk'],
  [/\b(legal|lawyer|regulator|court|chargeback)\b/i, 22, 'legal risk'],
  [/\b(deadline|launch|event tomorrow|board meeting)\b/i, 14, 'deadline'],
  [/\b(week|days|ignored|still waiting|third time|again)\b/i, 10, 'long wait / repeat'],
];
const INTENT_BASE_URGENCY = { billing: 25, bug: 30, 'how-to': 5, account: 30, complaint: 38, sales: 10 };

function urgencyScore(ticket, intent) {
  const text = `${ticket.subject || ''} ${ticket.body || ''}`;
  let score = INTENT_BASE_URGENCY[intent] || 10;
  const reasons = [`base ${score} for ${intent}`];
  for (const [re, pts, label] of URGENCY_SIGNALS) if (re.test(text)) { score += pts; reasons.push(`+${pts} ${label}`); }
  if (ticket.plan === 'enterprise') { score += 10; reasons.push('+10 enterprise plan'); }
  else if (ticket.plan === 'business') { score += 5; reasons.push('+5 business plan'); }
  const repeats = Math.min(16, (ticket.repeatContacts || 0) * 4);
  if (repeats) { score += repeats; reasons.push(`+${repeats} repeat contacts`); }
  const letters = text.replace(/[^A-Za-z]/g, '');
  const caps = text.replace(/[^A-Z]/g, '').length;
  if (letters.length > 20 && caps / letters.length > 0.35) { score += 6; reasons.push('+6 shouting (caps)'); }
  score = clamp(Math.round(score), 0, 100);
  const priority = score >= 75 ? 'P1' : score >= 55 ? 'P2' : score >= 35 ? 'P3' : 'P4';
  return { score, priority, reasons };
}

const SENSITIVE = [
  [/\b(delete my account|erase my data|personal data|data protection|gdpr|ndpa)\b/i, 'data-erasure / privacy'],
  [/\b(hacked|compromised|breach|someone else.*accessed|unauthorised|unauthorized)\b/i, 'possible account compromise'],
  [/\b(legal|lawyer|court|regulator|chargeback|ombudsman)\b/i, 'legal / chargeback'],
  [/\b(refund|charged twice|duplicate charge)\b/i, 'money movement'],
  [/\b(password|two factor|authenticator|locked out)\b/i, 'credential / access'],
  [/\b(discriminat|harass|threaten|self.harm|suicid)\b/i, 'safety / discrimination'],
];
function sensitiveFlags(text) {
  return SENSITIVE.filter(([re]) => re.test(String(text || ''))).map(([, label]) => label);
}

const NEGATIVE = ['unacceptable', 'terrible', 'awful', 'disappointed', 'frustrated', 'angry', 'furious', 'ignored', 'rude', 'worst', 'fed up', 'shameful', 'regret', 'cancel'];
function csatRisk(ticket, intent, urgency) {
  const text = `${ticket.subject || ''} ${ticket.body || ''}`.toLowerCase();
  let score = 0; const reasons = [];
  const hits = NEGATIVE.filter(w => text.includes(w));
  if (hits.length) { const p = Math.min(36, hits.length * 12); score += p; reasons.push(`+${p} negative language (${hits.join(', ')})`); }
  if (intent === 'complaint') { score += 22; reasons.push('+22 complaint intent'); }
  const repeats = Math.min(20, (ticket.repeatContacts || 0) * 5);
  if (repeats) { score += repeats; reasons.push(`+${repeats} repeat contacts`); }
  const wait = ticket.createdHoursAgo || 0;
  if (wait >= 24) { score += 14; reasons.push('+14 waiting 24h+'); }
  else if (wait >= 8) { score += 7; reasons.push('+7 waiting 8h+'); }
  if (urgency.score >= 75) { score += 10; reasons.push('+10 P1 urgency'); }
  score = clamp(Math.round(score), 0, 100);
  return { score, level: score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low', reasons };
}

/* ---------- SLA ---------- */
function slaStatus(priority, createdAt, now) {
  const hours = SLA_HOURS[priority];
  const dueAt = createdAt + hours * 3600e3;
  const remainingMs = dueAt - now;
  const state = remainingMs < 0 ? 'breached' : remainingMs < hours * 3600e3 * 0.25 ? 'at-risk' : 'on-track';
  return { priority, slaHours: hours, dueAt, remainingHours: round4(remainingMs / 3600e3), state };
}

/* ---------- Routing + suggested reply ---------- */
const QUEUES = { billing: 'billing-ops', bug: 'engineering', 'how-to': 'support-general', account: 'account-security', complaint: 'escalations', sales: 'sales' };
const CONFIDENCE_FLOOR = 0.55;

function fillTemplate(template, vars) {
  const defaults = { name: 'there', company: 'your company', agentName: 'Support Team', ticketId: 'your ticket', slaHours: '8' };
  return String(template).replace(/\{(\w+)\}/g, (_, k) => {
    const v = vars && vars[k] !== undefined && vars[k] !== '' ? vars[k] : defaults[k];
    return v === undefined ? '' : String(v);
  }).replace(/\s{2,}/g, ' ').trim();
}

function route(classification, urgency, sensitive, csat, language) {
  const reasons = [];
  if (sensitive.length) reasons.push(`sensitive: ${sensitive.join(', ')}`);
  if (classification.confidence < CONFIDENCE_FLOOR) reasons.push(`low confidence ${classification.confidence} < ${CONFIDENCE_FLOOR}`);
  if (classification.intent === 'complaint') reasons.push('complaints always get a human owner');
  if (urgency.score >= 75) reasons.push('P1 urgency');
  if (csat.level === 'high') reasons.push('high CSAT risk');
  if (language.code === 'pcm' || language.code === 'mixed') reasons.push('Pidgin markers — route to agent who can reply in kind');
  const human = reasons.length > 0;
  return {
    decision: human ? 'human-review' : 'auto-suggest',
    queue: QUEUES[classification.intent],
    reasons: human ? reasons : ['confident, non-sensitive — reply suggested for agent approval (never auto-sent)'],
  };
}

/* ---------- Duplicate / merge detection ---------- */
function ticketVector(t) { return MODEL.vectorize(tokenize(`${t.subject || ''} ${t.body || ''}`)); }
function findDuplicates(tickets, threshold = 0.62) {
  const pairs = [];
  const vecs = tickets.map(ticketVector);
  for (let i = 0; i < tickets.length; i++) for (let j = i + 1; j < tickets.length; j++) {
    let sim = cosine(vecs[i], vecs[j]);
    const sameCustomer = tickets[i].email && tickets[i].email === tickets[j].email;
    if (sameCustomer) sim = Math.min(1, sim + 0.15);
    if (sim >= threshold) pairs.push({ a: tickets[i].id, b: tickets[j].id, similarity: round4(sim), sameCustomer: !!sameCustomer, action: 'merge-candidate' });
  }
  return pairs.sort((x, y) => y.similarity - x.similarity);
}
function groupDuplicates(tickets, threshold = 0.62) {
  const parent = new Map(tickets.map(t => [t.id, t.id]));
  const find = x => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
  for (const p of findDuplicates(tickets, threshold)) parent.set(find(p.a), find(p.b));
  const groups = new Map();
  for (const t of tickets) { const r = find(t.id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t.id); }
  return [...groups.values()].filter(g => g.length > 1);
}

/* ---------- Evaluation ---------- */
function evaluate(evalSet) {
  const confusion = {};
  for (const a of INTENTS) { confusion[a] = {}; for (const p of INTENTS) confusion[a][p] = 0; }
  let correct = 0;
  const errors = [];
  for (const [actual, text] of evalSet) {
    const { intent: predicted, confidence } = classify(text);
    confusion[actual][predicted]++;
    if (predicted === actual) correct++;
    else errors.push({ actual, predicted, confidence, text });
  }
  const perClass = {};
  for (const intent of INTENTS) {
    const tp = confusion[intent][intent];
    const fp = INTENTS.reduce((s, a) => s + (a !== intent ? confusion[a][intent] : 0), 0);
    const fn = INTENTS.reduce((s, p) => s + (p !== intent ? confusion[intent][p] : 0), 0);
    const support = tp + fn;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = support ? tp / support : 0;
    const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    perClass[intent] = { precision: round4(precision), recall: round4(recall), f1: round4(f1), support, tp, fp, fn };
  }
  const macroF1 = INTENTS.reduce((s, i) => s + perClass[i].f1, 0) / INTENTS.length;
  return { total: evalSet.length, correct, accuracy: round4(correct / evalSet.length), macroF1: round4(macroF1), confusion, perClass, errors };
}

/* ---------- Full triage ---------- */
function triageTicket(ticket, now = Date.now()) {
  const text = `${ticket.subject || ''}. ${ticket.body || ''}`;
  const classification = classify(text);
  const language = detectLanguage(text);
  const urgency = urgencyScore(ticket, classification.intent);
  const sensitive = sensitiveFlags(text);
  const csat = csatRisk(ticket, classification.intent, urgency);
  const routing = route(classification, urgency, sensitive, csat, language);
  const createdAt = ticket.createdAt || (now - (ticket.createdHoursAgo || 0) * 3600e3);
  const sla = slaStatus(urgency.priority, createdAt, now);
  const firstName = String(ticket.customer || 'there').split(' ')[0];
  const templateKey = classification.confidence < CONFIDENCE_FLOOR ? 'humanReview' : classification.intent;
  const suggestedReply = fillTemplate(TEMPLATES[templateKey], {
    name: firstName, company: ticket.company, ticketId: ticket.id,
    slaHours: sla.slaHours, agentName: 'Support Team',
  });
  return { id: ticket.id, classification, language, urgency, sensitive, csat, routing, sla, suggestedReply, synthetic: true };
}
function triageInbox(tickets, now = Date.now()) {
  const results = tickets.map(t => triageTicket(t, now));
  const duplicates = findDuplicates(tickets);
  const dupOf = {};
  for (const p of duplicates) { (dupOf[p.a] = dupOf[p.a] || []).push(p); (dupOf[p.b] = dupOf[p.b] || []).push(p); }
  for (const r of results) r.duplicates = dupOf[r.id] || [];
  return { results, duplicates, groups: groupDuplicates(tickets) };
}

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function round4(n) { return Math.round(n * 10000) / 10000; }

const api = { INTENTS, tokenize, stem, classify, detectLanguage, urgencyScore, sensitiveFlags, csatRisk, slaStatus, fillTemplate, route, findDuplicates, groupDuplicates, evaluate, triageTicket, triageInbox, CONFIDENCE_FLOOR, QUEUES, MODEL };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
