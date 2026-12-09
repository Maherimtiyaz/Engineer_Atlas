---
id: lesson.devops.slos-alerts-oncall
title: "SLOs, error budgets, alerts and on-call"
type: text
track: devops
topics: [Monitoring]
est_min: 55
objectives:
  - Define an SLI (what you measure), an SLO (the target) and the error budget the target leaves you.
  - Compute a burn rate and explain why alerting on how fast the budget is spent beats alerting on any single error.
  - Write a Prometheus alerting rule with two windows, test it with `promtool`, and give it a severity and a runbook link.
  - Describe the basics of on-call - pages versus tickets, runbooks, mitigating before fixing, and blameless postmortems.
prerequisites: [lesson.devops.prometheus-metrics]
real_world: >
  An alert that fires on every 500 error wakes people up for nothing, and soon everyone ignores it. Teams
  that run services well agree on a target first (for example 99.9% of requests succeed over 30 days), page a
  human only when that target is really at risk, and send everything else to a ticket queue. The same numbers
  decide when to slow down feature work and fix reliability instead.
visual: |
  SLO 99.9% over 30 days  ──►  error budget = 0.1% of requests (12,000 of 12,000,000)

  error ratio   burn rate   budget gone in
     0.05%         0.5        60 days     fine
     0.10%         1.0        30 days     exactly on budget
     2.00%        20.0        36 hours    page someone
    10.00%       100.0        7.2 hours   page someone now

  page when  burn(1h) > 14.4  AND  burn(5m) > 14.4
             (real problem)        (still happening)
visual_alt: >
  An SLO of 99.9% over 30 days leaves an error budget of 0.1% of requests, which is 12,000 of 12 million. A
  table shows that an error ratio of 0.05% has burn rate 0.5 and would take 60 days to spend the budget, 0.1%
  has burn rate 1 and takes exactly 30 days, 2% has burn rate 20 and takes 36 hours, and 10% has burn rate
  100 and takes 7.2 hours. The paging rule fires when the burn rate over both the last hour and the last five
  minutes is above 14.4.
visual_caption: Alert on how fast the error budget is being spent, over a long and a short window together.
references:
  - {resource: prometheus-overview, role: primary, note: "Read where alerting rules and the Alertmanager fit in the Prometheus architecture."}
  - {resource: roadmap-sh, role: secondary, note: "Use the DevOps roadmap to see how monitoring and incident handling fit with the rest of operations work."}
walkthrough: |
  # slo.py: turn an SLO into an error budget, a burn rate and a paging rule.
  SLO = 0.999                  # 99.9% of requests succeed, measured over 30 days
  DAYS = 30
  BUDGET = 1 - SLO             # so 0.1% of requests are allowed to fail

  requests = 400_000 * DAYS    # assumption: 400,000 requests a day
  print(f"budget: {BUDGET:.1%} of {requests:,} requests = {round(requests * BUDGET):,} failures")

  for error_ratio in (0.0005, 0.001, 0.02, 0.10):
      burn = error_ratio / BUDGET              # 1.0 = spending the budget exactly on schedule
      hours_left = DAYS * 24 / burn            # time until a full budget is gone at this pace
      print(f"errors {error_ratio:6.2%}: burn rate {burn:5.1f}, budget gone in {hours_left:6.1f} h")

  PAGE_BURN = 0.02 * DAYS * 24 / 1             # 2% of the month's budget spent in 1 hour
  print(f"page when burn rate > {PAGE_BURN:.1f}, i.e. error ratio > {PAGE_BURN * BUDGET:.2%}")

  # Two hours of per-minute error ratios: normal, then a bad deploy at minute 60, rolled back at minute 85.
  minutes = [0.0005] * 60 + [0.05] * 25 + [0.0005] * 35


  def ratio(window: int, t: int) -> float:     # average of the last `window` minutes (equal traffic)
      last = minutes[max(0, t - window + 1): t + 1]
      return sum(last) / len(last)


  threshold = PAGE_BURN * BUDGET
  for t in (59, 70, 76, 84, 90, 119):
      long_hot = ratio(60, t) > threshold
      short_hot = ratio(5, t) > threshold
      print(f"minute {t:3}: 1h {ratio(60, t):.3%} 5m {ratio(5, t):.3%} -> "
            f"{'PAGE' if long_hot and short_hot else 'quiet'}"
            f"{'  (1h window alone would still page)' if long_hot and not short_hot else ''}")

  # $ python3 slo.py
  # budget: 0.1% of 12,000,000 requests = 12,000 failures
  # errors  0.05%: burn rate   0.5, budget gone in 1440.0 h
  # errors  0.10%: burn rate   1.0, budget gone in  720.0 h
  # errors  2.00%: burn rate  20.0, budget gone in   36.0 h
  # errors 10.00%: burn rate 100.0, budget gone in    7.2 h
  # page when burn rate > 14.4, i.e. error ratio > 1.44%
  # minute  59: 1h 0.050% 5m 0.050% -> quiet
  # minute  70: 1h 0.958% 5m 5.000% -> quiet
  # minute  76: 1h 1.453% 5m 5.000% -> PAGE
  # minute  84: 1h 2.113% 5m 5.000% -> PAGE
  # minute  90: 1h 2.113% 5m 0.050% -> quiet  (1h window alone would still page)
  # minute 119: 1h 2.113% 5m 0.050% -> quiet  (1h window alone would still page)

  # The same rule for Prometheus, using http_requests_total from the observability lesson.
  # slo-rules.yml
  groups:
    - name: notes-api-slo
      rules:
        - record: job:http_error_ratio:rate5m
          expr: sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))
        - record: job:http_error_ratio:rate1h
          expr: sum(rate(http_requests_total{status=~"5.."}[1h])) / sum(rate(http_requests_total[1h]))
        - alert: ErrorBudgetBurningFast
          expr: job:http_error_ratio:rate1h > (14.4 * 0.001) and job:http_error_ratio:rate5m > (14.4 * 0.001)
          for: 2m
          labels:
            severity: page
          annotations:
            summary: "notes-api is spending its monthly error budget more than 14x too fast"
            runbook_url: "https://runbooks.example.com/notes-api/error-budget"

  # slo-rules.test.yml: a unit test for the rule, with made-up input series
  rule_files: [slo-rules.yml]
  evaluation_interval: 1m
  tests:
    - interval: 1m
      input_series:
        # 100 requests a minute; from minute 60 on, 5 of them fail (5%).
        - series: 'http_requests_total{status="200"}'
          values: '0+100x59 6000+95x60'
        - series: 'http_requests_total{status="500"}'
          values: '0x59 0+5x60'
      alert_rule_test:
        - eval_time: 59m
          alertname: ErrorBudgetBurningFast
          exp_alerts: []
        - eval_time: 70m              # 10 bad minutes: the 1h ratio is still under 1.44%
          alertname: ErrorBudgetBurningFast
          exp_alerts: []
        - eval_time: 100m
          alertname: ErrorBudgetBurningFast
          exp_alerts:
            - exp_labels:
                severity: page
              exp_annotations:
                summary: "notes-api is spending its monthly error budget more than 14x too fast"
                runbook_url: "https://runbooks.example.com/notes-api/error-budget"

  $ docker run --rm -v "$PWD:/w" -w /w --entrypoint promtool prom/prometheus:v3.5.0 check rules slo-rules.yml
  # Checking slo-rules.yml
  #   SUCCESS: 3 rules found
  $ docker run --rm -v "$PWD:/w" -w /w --entrypoint promtool prom/prometheus:v3.5.0 test rules slo-rules.test.yml
  #   SUCCESS
guided_exercise: >
  Run `slo.py`, then change the incident to 15 bad minutes (`[0.05] * 15 + [0.0005] * 45`) and run it
  again: nothing pages, because 15 minutes at 5% spends less than 2% of the monthly budget. Decide whether
  that is acceptable and what slower rule (for example a 6-hour window with a lower threshold) would open a
  ticket for it. Then break the Prometheus rule on purpose: change `14.4` to `50` in the alert and run
  `promtool test rules` again. The test now fails at 1h40m with "got:[]", which proves the test really checks
  the threshold. Put it back.
independent_exercise: >
  Add a second, slower alert to `slo-rules.yml`: burn rate above 6 over both 6 hours and 30 minutes, with
  `severity: ticket`. Add a test case that triggers the ticket alert but not the page (a long, mild error
  rate) and one where neither fires. Then change the recording rules so health checks and `/metrics` scrapes
  (`path` "/health" and "/metrics") are not counted in the SLI, and explain why.
quiz:
  - id: q.devmon.9
    stem: A service has an SLO of 99.9% successful requests over 30 days and serves 12 million requests in that time. What is its error budget?
    options: ["120 failed requests", "1,200 failed requests", "12,000 failed requests", "120,000 failed requests"]
    answer: 2
    explanation: The budget is 0.1% of 12,000,000 = 12,000. Spending it on purpose (risky deploys, experiments) is allowed.
  - id: q.devmon.10
    stem: The error ratio is 2% and the SLO is 99.9%. What is the burn rate?
    options: ["0.02", "2", "20", "200"]
    answer: 2
    explanation: Burn rate = error ratio / budget = 0.02 / 0.001 = 20. At that pace a 30-day budget is gone in 36 hours.
  - id: q.devmon.11
    stem: Why does the paging rule also require the 5-minute window to be above the threshold?
    options: ["To make the alert fire sooner", "Prometheus cannot evaluate a 1-hour window alone", "So the page stops soon after the problem is fixed, instead of firing for up to an hour while the 1-hour average comes down", "To reduce the cost of the query"]
    answer: 2
    explanation: In the walkthrough the 1-hour window was still above the line at minute 119, long after the rollback at minute 85.
  - id: q.devmon.12
    stem: You are paged at night for this alert. What comes first?
    options: ["Mitigate - for example roll back the latest deploy as the runbook says - then investigate once users are no longer affected", "Find the root cause in the code before touching anything", "Silence the alert and look in the morning", "Restart the database"]
    answer: 0
    explanation: Stop the damage first, then find the cause. The postmortem afterwards looks for system fixes, not someone to blame.
assignment: >
  Write an SLO document for your notes API: the SLIs (success ratio and the share of requests under 300 ms),
  the targets, the error budget in requests per month at your expected traffic (label it as an assumption),
  the alert rules with severities, a one-page runbook for the paging alert, and a postmortem template with
  sections for impact, timeline, cause, what went well and action items.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## SLI, SLO and the error budget

A service level indicator (SLI) is a measurement users would care about, such as the share of requests that
succeed or that finish under 300 ms. A service level objective (SLO) is the target for it over a window, such
as 99.9% over 30 days. One hundred percent is never the goal: what is left, 0.1% here, is the error budget.
While budget remains, ship features; when it runs out, spend effort on reliability.

## Alert on burn rate

The burn rate is how many times faster than allowed the budget is being spent. Burn rate 1 spends exactly
the budget in the window; 14.4 spends 2% of a 30-day budget in one hour. Page when the burn rate is high over
a long window (it is a real problem) and a short window (it is still happening). Use slower windows and lower
thresholds for tickets. Alert on symptoms users feel, such as errors and latency, not on causes such as high
CPU, and test every rule with `promtool` like any other code.

## On-call basics

A page must be urgent, real and actionable; anything else becomes a ticket. Every paging alert links a
runbook: what it means, how to check, and the first safe actions such as rolling back. Mitigate first, then
investigate. After a real incident, write a blameless postmortem: what happened, the impact, the timeline,
the contributing causes and the action items that make the system harder to break, each with an owner.
