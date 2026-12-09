---
id: lesson.pai.cost-latency-metrics
title: Measuring cost and latency per request
type: text
track: ai-engineering
topics: [Cost and latency, Observability]
est_min: 45
objectives:
  - Roll model-call log lines up into one record per user request, including failed attempts and retries.
  - Report latency as percentiles (p50, p95, p99) and explain why the mean hides slow requests.
  - Report cost per request, per 1,000 requests and per successful outcome, and find which model or step spends the money.
prerequisites: [lesson.ai.evals.logging-and-tracing]
real_world: >
  Users feel the slow requests, not the average one, and the bill arrives per token, not per feature. Before
  anyone can make an AI feature cheaper or faster, someone has to say what one request costs, how long the
  slowest one in twenty takes, and which step is responsible. Every later decision in this stage is
  measured against these numbers.
visual: |
  llm_call lines (one per model call, from the logging lesson)
     t000 small-model   282 ms  $0.000150
     t000 large-model  1448 ms  $0.009000       group by trace_id
     t001 small-model   458 ms  $0.000150  ──────────────────────►  one row per user request
                                                                     ms = sum, usd = sum, calls = count
  per-request rows ──► p50 / p95 / p99 latency    cost per request, per 1,000, per resolved request
                       share of spend per model
visual_alt: >
  Log lines, one per model call, each carry a trace id, model, milliseconds and cost. Grouping them by trace
  id gives one row per user request with the summed time, summed cost and number of calls. From those rows
  the report computes latency percentiles, cost per request, cost per 1,000 requests, cost per resolved
  request, and each model's share of the spend.
visual_caption: Users experience requests, not model calls, so measure per request.
references:
  - {resource: prometheus-overview, role: primary, note: "How metrics systems store latency as histograms and query percentiles, which is how you would run this report continuously."}
  - {resource: langchain-docs, role: secondary, note: "The LangSmith observability pages show the same cost and latency numbers per trace in a hosted tool."}
walkthrough: |
  # cost_report.py    python cost_report.py    (standard library only)
  import json
  import random
  import statistics
  from collections import defaultdict

  # Example prices in USD per million tokens (input, output). Check the current price list.
  PRICES = {"small-model": (0.10, 0.50), "large-model": (2.00, 10.00)}


  def fake_log(n_requests: int = 200) -> list[dict]:
      """Stand-in for the llm_call lines your app logs (see the logging lesson).
      Each request makes 1-2 model calls; a few are slow, a few fail and are retried."""
      rng = random.Random(7)                             # fixed seed: the same numbers every run
      lines = []
      for i in range(n_requests):
          trace = f"t{i:03d}"
          calls = [("small-model", 900, 120)]            # classify the question
          if rng.random() < 0.6:
              calls.append(("large-model", 2500, 400))   # 60% need a full answer
          for model, tin, tout in calls:
              ms = rng.lognormvariate(6.5 if model == "small-model" else 7.4, 0.5)
              if rng.random() < 0.03:                    # an error, then one retry
                  lines.append({"trace_id": trace, "model": model, "ms": 3000.0, "error": "Timeout",
                                "input_tokens": 0, "output_tokens": 0})
              lines.append({"trace_id": trace, "model": model, "ms": round(ms, 1),
                            "input_tokens": tin, "output_tokens": tout,
                            "resolved": rng.random() < 0.85})
      return lines


  def cost(line: dict) -> float:
      p_in, p_out = PRICES[line["model"]]
      return (line["input_tokens"] * p_in + line["output_tokens"] * p_out) / 1_000_000


  def pct(values: list[float], q: int) -> float:
      return statistics.quantiles(values, n=100, method="inclusive")[q - 1]


  if __name__ == "__main__":
      lines = fake_log()
      per_request = defaultdict(lambda: {"ms": 0.0, "usd": 0.0, "calls": 0, "resolved": False})
      for line in lines:                                 # roll the calls up to the user's request
          r = per_request[line["trace_id"]]
          r["ms"] += line["ms"]                          # calls run one after another here
          r["usd"] += cost(line)
          r["calls"] += 1
          r["resolved"] = line.get("resolved", r["resolved"])

      ms = [r["ms"] for r in per_request.values()]
      usd = [r["usd"] for r in per_request.values()]
      print(f"requests {len(per_request)}  model calls {len(lines)}")
      print(f"latency ms  mean {statistics.mean(ms):.0f}  p50 {pct(ms, 50):.0f}  "
            f"p95 {pct(ms, 95):.0f}  p99 {pct(ms, 99):.0f}  max {max(ms):.0f}")
      print(f"cost per request  mean ${statistics.mean(usd):.6f}  max ${max(usd):.6f}")
      print(f"cost per 1,000 requests ${1000 * statistics.mean(usd):.2f}")
      resolved = sum(r["resolved"] for r in per_request.values())
      print(f"resolved {resolved}/{len(per_request)}  cost per resolved request "
            f"${sum(usd) / resolved:.6f}")
      by_model = defaultdict(float)
      for line in lines:
          by_model[line["model"]] += cost(line)
      for model, total in sorted(by_model.items()):
          print(f"  {model:12s} ${total:.4f}  ({total / sum(usd):.0%} of spend)")

  # $ python cost_report.py
  # requests 200  model calls 332
  # latency ms  mean 1954  p50 1682  p95 4974  p99 5723  max 6664
  # cost per request  mean $0.005640  max $0.009150
  # cost per 1,000 requests $5.64
  # resolved 163/200  cost per resolved request $0.006920
  #   large-model  $1.0980  (97% of spend)
  #   small-model  $0.0300  (3% of spend)
guided_exercise: >
  Run `python cost_report.py`. The mean latency (1954 ms) is higher than the median (1682 ms), and the p95 is
  about three times the median: a few slow requests pull the mean up, and one user in twenty waits about 5
  seconds. The large model makes 97% of the spend although every request calls the small one. Now change
  the share of requests that need the large model from `0.6` to `0.3` and run again: in our run the cost per
  1,000 requests fell from $5.64 to $3.08 and the median from 1682 ms to 877 ms. The prices are examples;
  put in the current prices of the models you use and compare.
independent_exercise: >
  Extend the report to group by a `feature` field and print the same numbers per feature, then add time to
  first token: give each fake call a `ttft_ms` smaller than `ms` and report its p50 and p95 for streamed
  replies. Write one sentence per feature saying whether cost or latency is its bigger problem.
quiz:
  - id: q.paicost.1
    stem: Why report p95 latency instead of only the mean?
    options: ["p95 is easier to compute", "A few very slow requests hide inside the mean; p95 says how long the slowest 1 in 20 requests take", "The mean is always wrong", "Providers bill by p95"]
    answer: 1
    explanation: Latency is usually skewed. Percentiles show what real users at the slow end experience.
  - id: q.paicost.2
    stem: One user question triggers a classifier call, an answer call and one retry after a timeout. What is the cost of that request?
    options: ["The cost of the answer call only", "The sum of all three attempts, including the failed one if it was billed", "The average of the three", "Zero, because one call failed"]
    answer: 1
    explanation: Roll up every call under the same trace id. Retries and extra steps are part of what the request really costs.
  - id: q.paicost.3
    stem: Why is "cost per resolved request" useful next to "cost per request"?
    options: ["It is always lower", "A cheaper setup that resolves fewer questions can cost more per useful outcome", "It removes the need for evals", "Providers report it"]
    answer: 1
    explanation: What you pay for is the outcome. Divide spend by successful outcomes to compare options fairly.
  - id: q.paicost.4
    stem: A report shows one model is 97% of the spend. What does that tell you first?
    options: ["Delete that model", "That model's step is where cost work pays off; reducing calls or tokens there matters most", "The other model is broken", "Nothing; spend shares are random"]
    answer: 1
    explanation: Optimise the biggest share first. Halving a 3% share saves almost nothing.
assignment: >
  Write a report script for the AI feature you built earlier that reads its llm_call log lines and prints,
  per feature and per day, the number of requests, p50 and p95 latency, cost per request, cost per 1,000
  requests and each model's share of spend.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requests, not calls

One user request often makes several model calls: a classifier, an answer, a retry after an error. Group
the logged calls by trace id so each row is one user request with its total time, total cost and number of
calls. Count failed attempts too; you waited for them and may have paid for them. When steps run one after
another, their times add up; when they run in parallel, the request takes as long as the slowest one.

## Percentiles

Latency is skewed: most requests are quick and a few are very slow. The mean mixes both and describes
nobody. Report the median (p50) for the typical request and p95 or p99 for the slow end, which is where
complaints come from. For streamed replies also measure time to first token, because that is when the user
sees something happen.

## Cost numbers that matter

Work out cost from the token counts the API returns, times the prices in one table you update when prices
change. Report cost per request and per 1,000 requests for budgeting, and cost per successful outcome for
comparing designs. Break spend down by model and by step to find where savings are possible. All prices in
this lesson are examples; always check the provider's current price list.
