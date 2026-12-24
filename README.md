# AI Support Triage Lab

**Lab project by Ayomide Titus Alonge (Ibadan, Nigeria).** A support-inbox triage system built from scratch with zero dependencies: a transparent **rule-based + TF-IDF centroid classifier** — honestly labelled as such. **It is not an LLM, and no LLM is claimed.** All tickets, customers and companies are synthetic (`.example` domains); no real support conversation is reproduced and no real-world accuracy is claimed.

## The problem

Support inboxes mix refunds, outages, password resets, complaints and sales leads in one queue. Manual triage is slow and inconsistent; fully automated replies are risky. The useful middle ground is **assisted triage**: classify, prioritise, detect duplicates and sensitive cases, suggest a reply — and route anything uncertain or sensitive to a human who approves before anything is sent.

## What it does

- **Intent classification** into 6 intents — `billing`, `bug`, `how-to`, `account`, `complaint`, `sales` — via TF-IDF centroids trained on 72 synthetic examples (12/intent), plus small transparent phrase-rule boosts. Every decision shows all six scores.
- **Confidence heuristic** from top score + margin (explicitly *not* a calibrated probability). Below the 0.55 floor → human review.
- **Urgency scoring** (0–100 → P1–P4) from intent base, impact/time/money/security signals, plan tier, repeat contacts and shouting — with a written reason for every point.
- **Language stub**: English vs Nigerian Pidgin marker detection (`abeg`, `wetin`, `no dey`, …). Pidgin tickets route to an agent who can reply in kind. Labelled a stub — it is a marker list, not a language model.
- **Sensitive-case routing**: data erasure/privacy, account compromise, legal/chargeback, money movement, credentials, safety — always human, however confident the classifier is. Complaints always get a human owner.
- **SLA timers** by priority (P1 1h, P2 4h, P3 8h, P4 24h first response) with on-track / at-risk / breached states.
- **Duplicate/merge detection** by TF-IDF cosine similarity (+ same-customer boost), grouped with union-find. The seeded inbox contains one true duplicate pair (T-1001 ↔ T-1009, similarity 0.83).
- **CSAT-risk flags** from negative language, complaint intent, repeat contacts, wait time and urgency.
- **Suggested replies** from a per-intent template library with variable filling (`{name}`, `{ticketId}`, `{company}`, `{slaHours}`) and safe fallbacks. **Suggested for agent approval — never auto-sent.**

## Evaluation (held out, shown honestly)

Training (72) and evaluation (60, 10/intent) sets are separate; a test asserts no overlap. On the synthetic held-out set:

| Metric | Result |
|---|---|
| Accuracy | **90.0% (54/60)** |
| Macro F1 | **0.899** |

| Intent | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| billing | 100% | 90% | 0.947 | 10 |
| bug | 90% | 90% | 0.900 | 10 |
| how-to | 90.9% | 100% | 0.952 | 10 |
| account | 88.9% | 80% | 0.842 | 10 |
| complaint | 80% | 80% | 0.800 | 10 |
| sales | 90.9% | 100% | 0.952 | 10 |

The 6 errors are listed in the UI, not hidden. **5 of the 6 fall below the 0.55 confidence floor**, so the routing design would send them to a human rather than act on a wrong label — that is the point of human-in-the-loop triage. These numbers describe this synthetic set only; they are not a claim about performance on real tickets.

## Human-in-the-loop design

Routing to `human-review` happens when **any** of these hold: sensitive flag, confidence < 0.55, complaint intent, P1 urgency, high CSAT risk, or Pidgin markers. Everything else is `auto-suggest`: a queue, a priority and a draft reply for an agent to approve or edit. In the seeded 14-ticket inbox, 9 route to humans and 5 are auto-suggested. The system never sends anything itself.

## Architecture

```
src/data.js    synthetic training/eval/inbox data, templates, SLA table
src/core.js    tokenizer+stemmer, TF-IDF model, rules, urgency, language stub,
               sensitivity, CSAT risk, SLA, routing, dedupe, evaluation
server.js      zero-dependency Node server: static UI + JSON API
public/        vanilla HTML/CSS/JS dashboard (same core.js the tests run)
test/          32 tests, Node built-ins only
```

The browser UI and the Node tests run the **same** `core.js` engine — tested code is shipped code. API: `GET /api/health`, `GET /api/inbox`, `GET /api/evaluate`, `POST /api/triage`.

## How to run

```bash
npm test     # 32 tests + eval summary
npm start    # http://127.0.0.1:4192
```

Requires Node ≥ 18. No install step — zero dependencies.

## Limitations

- Synthetic data throughout; real tickets are messier (threads, attachments, sarcasm, mixed intents, other languages).
- TF-IDF centroids + phrase rules will not match a fine-tuned transformer or LLM on nuance; confidence is a heuristic, not calibrated.
- Language detection is a marker-list stub for English/Pidgin only.
- Templates are single-paragraph drafts, not resolution-quality answers; no knowledge-base retrieval.
- In-memory, single-process, no auth, no helpdesk integration, no persistence.
- Urgency/CSAT weights are stated heuristics, not fitted to outcomes.

## Production next steps

1. Replace/augment the classifier with an LLM behind guardrails: structured output, confidence + rationale, PII redaction before any external call, and the same human-routing rules on top — the routing layer is the safety product, the model is interchangeable.
2. Retrieval over a real knowledge base for suggested replies, with citations and "I don't know" behaviour.
3. Calibrate confidence on labelled real tickets; monitor drift, per-intent precision and override rate as the quality metrics.
4. Integrate with the helpdesk (Zendesk/Intercom/Freshdesk webhooks), persist decisions + agent overrides as training signal.
5. Proper language ID and reply drafting in the customer's language, with native-speaker review for Pidgin.

## Interview talking points

- Why assisted triage beats auto-reply: the cost of a wrong automated refund/complaint response vs the cost of a human glance.
- Why show all six scores and every urgency point: agents trust systems they can audit.
- Held-out evaluation discipline and why errors below the confidence floor are a feature, not a failure.
- Where TF-IDF ends and an LLM begins — and what guardrails must wrap the LLM either way.

---
*Lab / portfolio project. Synthetic data only. Author: Ayomide Titus Alonge, Ibadan.*
