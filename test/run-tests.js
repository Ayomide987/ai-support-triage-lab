'use strict';
const assert = require('assert');
const core = require('../src/core.js');
const data = require('../src/data.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok -', name); }
  catch (e) { failed++; console.log('FAIL -', name, '\n  ', e.message); }
}

/* --- dataset integrity --- */
test('training set covers all 6 intents, 12 each', () => {
  for (const i of data.INTENTS) assert.strictEqual(data.TRAINING.filter(([x]) => x === i).length, 12, i);
});
test('eval set is held out: 60 items, 10 per intent, no overlap with training', () => {
  assert.strictEqual(data.EVAL_SET.length, 60);
  for (const i of data.INTENTS) assert.strictEqual(data.EVAL_SET.filter(([x]) => x === i).length, 10, i);
  const trainTexts = new Set(data.TRAINING.map(([, t]) => t));
  for (const [, t] of data.EVAL_SET) assert.ok(!trainTexts.has(t), 'eval leaked into training: ' + t);
});
test('inbox is synthetic-labelled with example domains only', () => {
  for (const t of data.INBOX) assert.ok(t.email.endsWith('.example'), t.email);
});

/* --- classifier + evaluation --- */
const ev = core.evaluate(data.EVAL_SET);
test(`eval accuracy >= 0.80 floor (actual ${ev.accuracy})`, () => assert.ok(ev.accuracy >= 0.80, String(ev.accuracy)));
test(`eval macro F1 >= 0.78 (actual ${ev.macroF1})`, () => assert.ok(ev.macroF1 >= 0.78, String(ev.macroF1)));
test('confusion matrix sums to eval total and diagonal to correct', () => {
  let sum = 0, diag = 0;
  for (const a of data.INTENTS) for (const p of data.INTENTS) { sum += ev.confusion[a][p]; if (a === p) diag += ev.confusion[a][p]; }
  assert.strictEqual(sum, 60); assert.strictEqual(diag, ev.correct);
});
test('per-class precision/recall/F1 are consistent with confusion counts', () => {
  for (const i of data.INTENTS) {
    const m = ev.perClass[i];
    assert.strictEqual(m.tp + m.fn, m.support, i);
    assert.ok(m.precision >= 0 && m.precision <= 1 && m.recall >= 0 && m.recall <= 1, i);
  }
});
test('most eval errors fall below the human-review confidence floor', () => {
  const below = ev.errors.filter(e => e.confidence < core.CONFIDENCE_FLOOR).length;
  assert.ok(ev.errors.length === 0 || below / ev.errors.length >= 0.6, `${below}/${ev.errors.length} below floor`);
});
test('classify returns ranked scores for all intents with margin', () => {
  const c = core.classify('I was charged twice, please refund the duplicate payment');
  assert.strictEqual(c.intent, 'billing');
  assert.strictEqual(c.scores.length, 6);
  assert.ok(c.scores[0].score >= c.scores[1].score);
  assert.ok(c.confidence > core.CONFIDENCE_FLOOR);
});
test('vague ticket gets low confidence (routes to human)', () => {
  const c = core.classify('It is not working like before and I need help with it please');
  assert.ok(c.confidence < core.CONFIDENCE_FLOOR, String(c.confidence));
});
test('empty text does not crash and is low confidence', () => {
  const c = core.classify('');
  assert.ok(c.confidence <= 0.1);
});
test('tokenizer stems and drops stopwords', () => {
  const toks = core.tokenize('The invoices were charged');
  assert.ok(toks.includes('invoice') && toks.includes('charg') || toks.includes('charge'), toks.join(','));
  assert.ok(!toks.includes('the'));
});

/* --- language stub --- */
test('Pidgin markers detected', () => {
  const l = core.detectLanguage('Abeg una dashboard no dey load, wetin dey happen');
  assert.strictEqual(l.code, 'pcm'); assert.ok(l.markers.length >= 2);
});
test('plain English detected as English', () => {
  assert.strictEqual(core.detectLanguage('Please help me reset my account password').code, 'en');
});
test('gibberish is unknown, not forced', () => {
  assert.strictEqual(core.detectLanguage('zzz qqq').code, 'unknown');
});

/* --- urgency / priority --- */
test('enterprise outage for all users is P1', () => {
  const u = core.urgencyScore({ subject: 'Down', body: 'Urgent, dashboard blank for all users, whole team blocked, error 500', plan: 'enterprise', repeatContacts: 2 }, 'bug');
  assert.strictEqual(u.priority, 'P1'); assert.ok(u.score >= 75);
});
test('simple how-to on free plan is P4', () => {
  const u = core.urgencyScore({ subject: 'Invite', body: 'How do I invite a teammate?', plan: 'free', repeatContacts: 0 }, 'how-to');
  assert.strictEqual(u.priority, 'P4');
});
test('urgency reasons are explained', () => {
  const u = core.urgencyScore({ subject: '', body: 'urgent refund, charged twice', plan: 'business', repeatContacts: 1 }, 'billing');
  assert.ok(u.reasons.length >= 3);
});

/* --- sensitivity + routing thresholds --- */
test('data erasure and compromise are sensitive', () => {
  assert.ok(core.sensitiveFlags('Please delete my account and erase my personal data').length >= 1);
  assert.ok(core.sensitiveFlags('I think my account was hacked').length >= 1);
  assert.strictEqual(core.sensitiveFlags('How do I change the timezone setting').length, 0);
});
test('low confidence routes to human-review', () => {
  const r = core.route({ intent: 'bug', confidence: 0.4 }, { score: 20 }, [], { level: 'low' }, { code: 'en' });
  assert.strictEqual(r.decision, 'human-review');
});
test('sensitive routes to human even when confident', () => {
  const r = core.route({ intent: 'billing', confidence: 0.95 }, { score: 20 }, ['money movement'], { level: 'low' }, { code: 'en' });
  assert.strictEqual(r.decision, 'human-review');
});
test('complaint always human; confident how-to auto-suggests (never auto-sends)', () => {
  assert.strictEqual(core.route({ intent: 'complaint', confidence: 0.95 }, { score: 20 }, [], { level: 'low' }, { code: 'en' }).decision, 'human-review');
  const ok = core.route({ intent: 'how-to', confidence: 0.9 }, { score: 10 }, [], { level: 'low' }, { code: 'en' });
  assert.strictEqual(ok.decision, 'auto-suggest');
  assert.ok(ok.reasons.join(' ').includes('never auto-sent'));
});
test('queues map per intent', () => {
  assert.strictEqual(core.QUEUES.billing, 'billing-ops');
  assert.strictEqual(core.QUEUES.complaint, 'escalations');
});

/* --- SLA --- */
test('SLA states: on-track, at-risk, breached', () => {
  const t0 = 1_000_000_000_000;
  assert.strictEqual(core.slaStatus('P2', t0, t0 + 1 * 3600e3).state, 'on-track');
  assert.strictEqual(core.slaStatus('P2', t0, t0 + 3.5 * 3600e3).state, 'at-risk');
  assert.strictEqual(core.slaStatus('P2', t0, t0 + 5 * 3600e3).state, 'breached');
  assert.strictEqual(core.slaStatus('P1', t0, t0).slaHours, 1);
  assert.strictEqual(core.slaStatus('P4', t0, t0).slaHours, 24);
});

/* --- templates --- */
test('template variables fill, missing vars fall back, no placeholders left', () => {
  const out = core.fillTemplate(data.TEMPLATES.billing, { name: 'Adaeze', ticketId: 'T-1', company: 'BrightPath', slaHours: 4, agentName: 'Support Team' });
  assert.ok(out.includes('Adaeze') && out.includes('T-1') && out.includes('4 hours'));
  assert.ok(!/\{\w+\}/.test(out));
  const fallback = core.fillTemplate(data.TEMPLATES.sales, {});
  assert.ok(!/\{\w+\}/.test(fallback) && fallback.includes('there'));
});

/* --- CSAT risk --- */
test('angry repeat complaint waiting 24h+ is high CSAT risk', () => {
  const c = core.csatRisk({ subject: 'Ignored', body: 'unacceptable, terrible, I will cancel', repeatContacts: 4, createdHoursAgo: 26 }, 'complaint', { score: 87 });
  assert.strictEqual(c.level, 'high');
});
test('polite first how-to is low CSAT risk', () => {
  const c = core.csatRisk({ subject: 'Invite', body: 'How do I invite a teammate?', repeatContacts: 0, createdHoursAgo: 1 }, 'how-to', { score: 5 });
  assert.strictEqual(c.level, 'low');
});

/* --- duplicates --- */
test('near-identical tickets from same customer are merge candidates', () => {
  const { duplicates, groups } = core.triageInbox(data.INBOX);
  assert.ok(duplicates.some(d => [d.a, d.b].sort().join() === 'T-1001,T-1009'), JSON.stringify(duplicates));
  assert.ok(groups.some(g => g.includes('T-1001') && g.includes('T-1009')));
});
test('unrelated tickets are not flagged as duplicates', () => {
  const pairs = core.findDuplicates([
    { id: 'A', email: 'a@x.example', subject: 'Refund', body: 'charged twice please refund invoice' },
    { id: 'B', email: 'b@y.example', subject: 'Demo', body: 'book a demo for enterprise pricing seats' },
  ]);
  assert.strictEqual(pairs.length, 0);
});

/* --- end-to-end triage --- */
test('triageInbox: every ticket gets intent, routing, SLA and a reply', () => {
  const { results } = core.triageInbox(data.INBOX);
  assert.strictEqual(results.length, data.INBOX.length);
  for (const r of results) {
    assert.ok(data.INTENTS.includes(r.classification.intent), r.id);
    assert.ok(['human-review', 'auto-suggest'].includes(r.routing.decision), r.id);
    assert.ok(r.suggestedReply.length > 40 && !/\{\w+\}/.test(r.suggestedReply), r.id);
    assert.strictEqual(r.synthetic, true);
  }
});
test('Pidgin ticket routes to human with language reason', () => {
  const { results } = core.triageInbox(data.INBOX);
  const r = results.find(x => x.id === 'T-1004');
  assert.strictEqual(r.language.code, 'pcm');
  assert.strictEqual(r.routing.decision, 'human-review');
  assert.ok(r.routing.reasons.join(' ').includes('Pidgin'));
});
test('no external URLs in UI files (zero dependencies)', () => {
  const fs = require('fs'), path = require('path');
  for (const f of ['public/index.html', 'public/app.js', 'public/styles.css']) {
    const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.ok(!/https?:\/\//.test(s), f);
  }
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`);
console.log(`Eval: accuracy ${ev.accuracy} (${ev.correct}/${ev.total}), macro F1 ${ev.macroF1}`);
process.exit(failed ? 1 : 0);
