---
id: lesson.devops.prometheus-metrics
title: "Metrics with Prometheus: types, scraping and PromQL"
type: text
track: devops
topics: [Monitoring]
est_min: 50
objectives:
  - Choose the right metric type - a counter for things that only add up, a gauge for a current level, a histogram for durations and sizes.
  - Expose metrics from any Python process (not only a web app) with `prometheus_client`, and read the text format it serves.
  - Run Prometheus locally, scrape a target and check it with the `up` metric.
  - Write the three PromQL queries most dashboards need - a rate, an error share and a 95th-percentile latency from a histogram.
prerequisites: [lesson.backend.deploy.logs-health-metrics]
real_world: >
  The earlier observability lesson added `/metrics` to a FastAPI app. In production, Prometheus (or a
  compatible service) scrapes every such endpoint every few seconds, keeps the numbers as time series, and
  answers questions such as "how many jobs per second are failing?" or "how slow is the slowest 5% of
  requests?". Dashboards and alerts are just saved PromQL queries.
visual: |
  worker.py ──serves──► :9101/metrics          Prometheus ──every 5 s──► GET :9101/metrics
    jobs_processed_total{outcome="ok"}  412       stores (time, value) per series
    jobs_queue_depth                     9                │
    job_duration_seconds_bucket{le=...} ...               ▼
                                                PromQL: rate(jobs_processed_total[1m])
                                                        = how fast the counter grew per second,
                                                          averaged over the last minute
visual_alt: >
  A Python worker serves its metrics on port 9101 at /metrics, including a counter of processed jobs, a gauge
  of queue depth and histogram buckets of job durations. Prometheus requests that page every five seconds and
  stores a time and value for every series. A PromQL query such as rate of jobs_processed_total over one
  minute turns the stored counter into how fast it grew per second over the last minute.
visual_caption: Apps only count; Prometheus pulls the counts on a schedule and does the maths at query time.
references:
  - {resource: prometheus-overview, role: primary, note: "Read the overview for the architecture and the pull model."}
  - {resource: yt-chai-devops, role: secondary, note: "A Hindi DevOps playlist, for a spoken explanation of the tools around this stage."}
walkthrough: |
  # pip install prometheus-client     (a Prometheus server runs in Docker below)

  # worker.py: a background worker that exposes its own metrics at http://localhost:9101/metrics
  import random
  import time

  from prometheus_client import Counter, Gauge, Histogram, start_http_server

  JOBS = Counter("jobs_processed_total", "Jobs finished", ["outcome"])     # only goes up
  QUEUE = Gauge("jobs_queue_depth", "Jobs waiting right now")              # goes up and down
  DURATION = Histogram("job_duration_seconds", "Time spent on one job",
                       buckets=[0.01, 0.025, 0.05, 0.1, 0.25])             # counts per bucket

  for outcome in ("ok", "failed"):
      JOBS.labels(outcome)                    # create both series at 0, so they exist before the first failure
  start_http_server(9101)   # serves /metrics in a background thread
  rng = random.Random(7)
  queue = 20
  while True:
      queue = max(0, queue + rng.randint(-2, 2))
      QUEUE.set(queue)
      with DURATION.time():                     # observes how long the block took
          time.sleep(rng.expovariate(1 / 0.03))  # on average 0.03 s of "work"
      JOBS.labels("failed" if rng.random() < 0.05 else "ok").inc()

  # prometheus.yml
  global:
    scrape_interval: 5s          # how often Prometheus pulls /metrics
  scrape_configs:
    - job_name: worker
      static_configs:
        - targets: ["localhost:9101"]

  # promq.py: ask Prometheus one PromQL question and print each result
  import json
  import sys
  import urllib.parse
  import urllib.request

  url = "http://localhost:9090/api/v1/query?" + urllib.parse.urlencode({"query": sys.argv[1]})
  for result in json.load(urllib.request.urlopen(url))["data"]["result"]:
      labels = {k: v for k, v in result["metric"].items() if k != "__name__"}
      print(labels, round(float(result["value"][1]), 4))

  # Terminal 1: start the worker. Terminal 2: look at what it serves.
  $ python3 worker.py
  $ curl -s localhost:9101/metrics | grep -E "^(jobs_|job_duration)" | grep -v _created
  # jobs_processed_total{outcome="ok"} 56.0
  # jobs_processed_total{outcome="failed"} 0.0
  # jobs_queue_depth 5.0
  # job_duration_seconds_bucket{le="0.01"} 14.0
  # job_duration_seconds_bucket{le="0.025"} 29.0
  # job_duration_seconds_bucket{le="0.05"} 43.0
  # job_duration_seconds_bucket{le="0.1"} 53.0
  # job_duration_seconds_bucket{le="0.25"} 56.0
  # job_duration_seconds_bucket{le="+Inf"} 56.0
  # job_duration_seconds_count 56.0
  # job_duration_seconds_sum 1.8922947619994375
  # (Values after 2 seconds; the library also writes *_created timestamps, filtered out here.)

  # Start Prometheus next to it (host networking, so "localhost:9101" is the worker), wait a minute.
  $ docker run -d --name prom --network host \
      -v "$PWD/prometheus.yml:/etc/prometheus/prometheus.yml:ro" prom/prometheus:v3.5.0
  $ python3 promq.py 'up'
  # {'instance': 'localhost:9101', 'job': 'worker'} 1.0
  $ python3 promq.py 'sum by (outcome) (rate(jobs_processed_total[1m]))'
  # {'outcome': 'ok'} 31.8545
  # {'outcome': 'failed'} 1.7818
  $ python3 promq.py 'histogram_quantile(0.95, sum by (le) (rate(job_duration_seconds_bucket[1m])))'
  # {} 0.0937
  $ python3 promq.py 'rate(job_duration_seconds_sum[1m]) / rate(job_duration_seconds_count[1m])'
  # {'instance': 'localhost:9101', 'job': 'worker'} 0.0297
  # Values from one run after about a minute; yours will differ. The worker sleeps 0.03 s per job on
  # average, so about 33 jobs a second and a mean of about 0.03 s are what the maths predicts.
guided_exercise: >
  Run everything above, then open `http://localhost:9090` and type the same queries into the query box,
  switching to the Graph tab. Stop the worker with Ctrl+C and query `up` again after 10 seconds: it is now 0,
  which is how Prometheus tells you a target is down (the basis of the simplest alert). Start the worker
  again and watch the rate recover. Finally change `rng.random() < 0.05` to `< 0.30`, restart, and write the
  PromQL for the failed share of jobs:
  `sum(rate(jobs_processed_total{outcome="failed"}[1m])) / sum(rate(jobs_processed_total[1m]))`. Check it
  settles near 0.3. Clean up with `docker rm -f prom`.
independent_exercise: >
  Add a second kind of job to the worker (for example "email" and "thumbnail") as a `kind` label on the
  counter and the histogram. Write PromQL for the job rate per kind and for the 95th-percentile duration per
  kind (keep `kind` in the `sum by`). Then explain in two sentences why adding a `user_id` label would be a
  mistake, and count how many series `/metrics` would serve for 1,000 users.
quiz:
  - id: q.devmon.1
    stem: Which metric type fits "number of jobs waiting in the queue right now"?
    options: ["Counter", "Histogram", "Gauge", "None; it belongs in the logs"]
    answer: 2
    explanation: A gauge is a current level that goes up and down. A counter only ever increases (until the process restarts).
  - id: q.devmon.2
    stem: Why do dashboards show `rate(jobs_processed_total[1m])` instead of the raw counter value?
    options: ["A counter only grows, so its raw value says little; the per-second increase is what changes when the system is busy or failing", "The raw value is secret", "rate() makes the numbers smaller to store", "Counters cannot be graphed"]
    answer: 0
    explanation: rate() also handles counter resets when the process restarts, which a simple difference would not.
  - id: q.devmon.3
    stem: How does Prometheus normally collect metrics?
    options: ["The app pushes each event to Prometheus", "Prometheus reads the app's log files", "The app writes into Prometheus's database directly", "Prometheus pulls (scrapes) each target's /metrics page on a fixed interval"]
    answer: 3
    explanation: The pull model means a target that stops answering shows up immediately as `up == 0`.
  - id: q.devmon.4
    stem: "What does `histogram_quantile(0.95, sum by (le) (rate(job_duration_seconds_bucket[1m])))` estimate?"
    options: ["The average job duration", "The duration that 95% of jobs in the last minute finished within", "The number of jobs that took 0.95 seconds", "The slowest job ever"]
    answer: 1
    explanation: It interpolates inside the bucket boundaries you chose, so pick buckets around the latencies you care about.
assignment: >
  Instrument a background job runner of your own (or the job worker from the auth and jobs stage) with a
  counter by outcome, a gauge for queue depth and a duration histogram with buckets you justify. Run
  Prometheus against it and save three PromQL queries with a screenshot or the printed values of each.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Three metric types

A counter only goes up: jobs processed, requests served, errors. A gauge is a level that rises and falls:
queue depth, memory in use, open connections. A histogram counts observations into buckets (how many jobs
took at most 0.01 s, 0.025 s, ...) and also keeps their sum and count, which is enough to work out averages
and percentiles later. Labels split a metric into series, such as `outcome="ok"` and `outcome="failed"`.
Every distinct combination of label values is a separate series, so keep label values to a small fixed set.

## Scraping

`prometheus_client` keeps the numbers in the process and serves them as text at `/metrics`;
`start_http_server` does that for scripts and workers without a web framework. Prometheus reads a list of
targets from its configuration (or discovers them from a platform), requests each one on a schedule, and
stores every value with its time. It adds an `up` series per target: 1 if the scrape worked, 0 if not.

## PromQL in three queries

`rate(counter[1m])` is the per-second increase over the last minute. Divide the rate of failures by the rate
of everything to get an error share. `histogram_quantile(0.95, sum by (le) (rate(x_bucket[5m])))` estimates
the 95th percentile: the time that 95% of requests beat. Prefer percentiles to averages for latency, because
an average hides the slow requests users actually notice.
