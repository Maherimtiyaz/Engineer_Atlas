# Build-first roadmap (AI / Backend)

Started 2026-11-30. Replaces the bottom-up Atlas path for the daily AI plans.
The Atlas site stays as a **reference map**: look topics up when the build needs them.

## The rule
Learn something only when the build needs it. **Every day ends with a commit to a real product.**

## The product: Reddit Pain Radar
`reddit-pain-radar-worker/` already fetches Reddit, pre-filters with regex, asks DeepSeek for
a theme + urgency + willingness-to-pay score, groups by theme and writes reports. 36 tests pass.
**What is missing is proof that it is right, and the AI features that make it stand out.**

## The 3-hour day
| Time | What |
|---|---|
| 30 min | One NeetCode 150 problem, in order (LeetCode 242 on 11-30, then 1, 49, 347, 238, 36, 271, 128, 125, 167, 15, 11, 42, 20, 155, 150, 22, 739, 853, 84, 704, …) |
| 15–20 min | Short videos: only the concept today's build needs |
| 110–120 min | Build, in numbered steps, ending in a commit |
| 15 min | Notes: what I built, what I measured, what I learned, in my own words |

## 8 weeks
| Week | Ship this | You learn |
|---|---|---|
| 1 | **Evals.** 100 hand-labelled posts; precision/recall of the regex pre-filter and the LLM; error on urgency/WTP scores | Evaluation, labelling guides, precision/recall, why recall of a pre-filter matters |
| 2 | **Better extraction, chosen with numbers.** Structured outputs; prompt v2; compare DeepSeek with one Claude model on the eval set: quality, cost per 1,000 posts, latency | Structured outputs, prompt iteration, model selection, token cost |
| 3 | **Embeddings.** Group pains by meaning (embeddings + pgvector) instead of by theme name; compare against the current LLM merge | Embeddings, cosine similarity, vector indexes, clustering |
| 4 | **Agent + MCP.** A Pain Radar MCP server (`search_pains`, `get_theme_evidence`, `generate_report`) and an agent that writes an opportunity report with cited quotes | Tool use, agent loops, MCP (your side project lands here) |
| 5 | **Production.** Tracing, retries, cost dashboard, caching, batch calls | Observability, reliability, cost control |
| 6 | **Real users.** 10 people use it; fix what they hit | Shipping, feedback loops |
| 7–8 | **Under the hood.** Fine-tune a small classifier on your labels and beat or match the LLM on cost; or build nanoGPT (Karpathy) | Transformers, training, fine-tuning — with a reason |

## Week 1 day by day
1. **Own the pipeline + start labelling.** Trace one post through the code; sample 100 posts; write a labelling guide; label 40.
2. **Finish labelling.** Label the other 60; re-label 10 blind to check your own consistency.
3. **Baseline.** Run `score_labels.py`; write the numbers in the worker README; read every missed post.
4. **Fix the biggest leak.** Usually the regex pre-filter's recall: test sending all sampled posts to the LLM and compare recall vs cost.
5. **Prompt v2.** JSON mode / structured output + clearer rules; rerun the eval; keep only if the numbers improve.
6. **Make it a command.** `radar eval` (or a pytest marker) so every change is measured.
7. **Review.** Write a short post: "How good is my pain detector? I measured it." No new material.

Starter code: `study/projects/pain-radar-evals/` (tested on a real Postgres with the worker's schema).
