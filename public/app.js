'use strict';
/* Browser UI. Uses the same core.js engine the Node tests exercise. */
const evaluation = evaluate(EVAL_SET);
const { results, duplicates } = triageInbox(INBOX);
const byId = Object.fromEntries(INBOX.map(t => [t.id, t]));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = n => Math.round(n * 1000) / 10 + '%';

document.getElementById('metrics').innerHTML = [
  ['Eval accuracy', pct(evaluation.accuracy) + ` (${evaluation.correct}/${evaluation.total})`],
  ['Macro F1', evaluation.macroF1],
  ['Human-review', results.filter(r => r.routing.decision === 'human-review').length + '/' + results.length],
  ['Merge candidates', duplicates.length],
  ['Model', 'TF-IDF + rules'],
].map(([k, v]) => `<div class="metric"><b>${esc(v)}</b>${esc(k)}</div>`).join('');

const ticketsEl = document.getElementById('tickets');
ticketsEl.innerHTML = results.map(r => {
  const t = byId[r.id];
  return `<button type="button" class="ticket" data-id="${r.id}" role="listitem">
    <span class="pill ${r.urgency.priority.toLowerCase()}">${r.urgency.priority}</span>
    <span class="pill">${esc(r.classification.intent)} ${pct(r.classification.confidence)}</span>
    <span class="pill ${r.routing.decision === 'human-review' ? 'human' : 'auto'}">${esc(r.routing.decision)}</span>
    ${r.sla.state === 'breached' ? '<span class="pill breach">SLA breached</span>' : ''}
    <div><strong>${esc(t.subject)}</strong></div>
    <div class="meta">${r.id} · ${esc(t.customer)} · ${esc(t.company)} · synthetic</div>
  </button>`;
}).join('');

function showDetail(r) {
  const t = byId[r.id];
  const scores = r.classification.scores.map(s => `<tr><td>${esc(s.intent)}</td><td>${s.score}</td></tr>`).join('');
  document.getElementById('detail').innerHTML = `
    <h3>${esc(t.subject)} <span class="pill">${r.id}</span></h3>
    <p class="body">“${esc(t.body)}”</p>
    <p><strong>Intent:</strong> ${esc(r.classification.intent)} · confidence ${pct(r.classification.confidence)} (heuristic, not a probability) · margin ${r.classification.margin}<br>
    <strong>Language:</strong> ${esc(r.language.language)} · <strong>Queue:</strong> ${esc(r.routing.queue)} · <strong>Decision:</strong> ${esc(r.routing.decision)}<br>
    <strong>Routing reasons:</strong> ${esc(r.routing.reasons.join('; '))}<br>
    <strong>Urgency:</strong> ${r.urgency.score}/100 (${r.urgency.priority}) — ${esc(r.urgency.reasons.join('; '))}<br>
    <strong>SLA:</strong> first response ${r.sla.slaHours}h · ${esc(r.sla.state)} · remaining ${r.sla.remainingHours}h<br>
    <strong>CSAT risk:</strong> ${r.csat.score}/100 (${esc(r.csat.level)})${r.csat.reasons.length ? ' — ' + esc(r.csat.reasons.join('; ')) : ''}<br>
    <strong>Sensitive:</strong> ${r.sensitive.length ? esc(r.sensitive.join(', ')) : 'none'}<br>
    <strong>Duplicates:</strong> ${r.duplicates.length ? r.duplicates.map(d => `${d.a}↔${d.b} (${d.similarity}) merge-candidate`).join('; ') : 'none'}</p>
    <h4>Intent scores (TF-IDF cosine + rule boosts)</h4>
    <table><thead><tr><th>Intent</th><th>Score</th></tr></thead><tbody>${scores}</tbody></table>
    <h4>Suggested reply (agent approves — never auto-sent)</h4>
    <p class="reply">${esc(r.suggestedReply)}</p>`;
}
ticketsEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-id]');
  if (btn) showDetail(results.find(r => r.id === btn.dataset.id));
});
showDetail(results[0]);

document.getElementById('try-btn').addEventListener('click', () => {
  const subject = document.getElementById('try-subject').value;
  const body = document.getElementById('try-body').value;
  const r = triageTicket({ id: 'T-DEMO', customer: 'Demo User', company: 'Demo Co', plan: 'free', repeatContacts: 0, subject, body, createdHoursAgo: 0 });
  document.getElementById('try-out').textContent = JSON.stringify({
    intent: r.classification.intent, confidence: r.classification.confidence,
    language: r.language, priority: r.urgency.priority, urgency: r.urgency.score,
    sensitive: r.sensitive, csatRisk: r.csat, routing: r.routing, suggestedReply: r.suggestedReply,
  }, null, 2);
});

const head = '<tr><th>actual \\ predicted</th>' + INTENTS.map(i => `<th>${esc(i)}</th>`).join('') + '</tr>';
const rows = INTENTS.map(a => '<tr><th>' + esc(a) + '</th>' + INTENTS.map(p => {
  const v = evaluation.confusion[a][p];
  return `<td class="${a === p ? 'diag' : v ? 'off' : ''}">${v}</td>`;
}).join('') + '</tr>').join('');
const perClass = INTENTS.map(i => {
  const m = evaluation.perClass[i];
  return `<tr><td>${esc(i)}</td><td>${pct(m.precision)}</td><td>${pct(m.recall)}</td><td>${pct(m.f1)}</td><td>${m.support}</td></tr>`;
}).join('');
const errors = evaluation.errors.map(e => `<li><strong>${esc(e.actual)} → ${esc(e.predicted)}</strong> (confidence ${pct(e.confidence)}): “${esc(e.text)}”</li>`).join('');
document.getElementById('eval').innerHTML = `
  <p><strong>Accuracy ${pct(evaluation.accuracy)} (${evaluation.correct}/${evaluation.total}) · Macro F1 ${evaluation.macroF1}</strong></p>
  <table><thead>${head}</thead><tbody>${rows}</tbody></table>
  <table><thead><tr><th>Intent</th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr></thead><tbody>${perClass}</tbody></table>
  <h3>Errors, shown honestly (${evaluation.errors.length})</h3><ul>${errors}</ul>`;
