---
id: lesson.cs.networks.load-balancers
title: Load balancers
type: note
track: networks
topics:
- Load balancers
est_min: 25
objectives:
- Compare layer 4 and layer 7 load balancing.
- Name common balancing algorithms and health checks.
prerequisites: []
real_world: Scaling an API horizontally means putting several instances behind a load balancer; sticky sessions,
  health checks and timeouts decide whether a deploy is smooth or drops requests.
visual: "                 ┌─▶ app-1  ✓ healthy\n  clients ─▶ LB ─┼─▶ app-2  ✓ healthy     round robin: 1, 2, 3,\
  \ 1, 2, 3 …\n                 └─▶ app-3  ✗ failing      health check removes app-3\n"
visual_alt: Clients send traffic to a load balancer that distributes it to three app servers. Two are healthy and
  one is failing; the health check removes the failing server from rotation.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.load-balancers.1
  stem: Which balancer can route `/api/*` and `/static/*` to different services?
  options:
  - Layer 4
  - Layer 7
  - Either
  - Neither
  answer: 1
  explanation: Routing by path requires reading HTTP.
- id: q.cs.networks.load-balancers.2
  stem: Requests vary from 5 ms to 5 s. Which algorithm usually spreads load better than round robin?
  options:
  - Least connections
  - Random IP
  - Alphabetical
  - Hash of the URL length
  answer: 0
  explanation: It accounts for servers still busy with slow requests.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Layer 4 and layer 7
- A **layer 4** balancer forwards TCP or UDP connections using addresses and ports. It is fast and protocol-agnostic.
- A **layer 7** balancer understands HTTP: it can route by path or header, terminate TLS, retry and add headers.

## Algorithms
- **Round robin**: each server in turn.
- **Least connections**: the server with the fewest active connections; better for uneven request times.
- **Hashing** (for example on client IP or a key): the same client goes to the same server ("sticky"), which
  helps caches but can unbalance load.

## Health checks
The balancer probes each server (for example `GET /health`) and stops sending traffic to failing ones. A
**readiness** check that also confirms the database is reachable avoids sending traffic to an instance that is
up but useless. Graceful shutdown drains connections before a server stops.
