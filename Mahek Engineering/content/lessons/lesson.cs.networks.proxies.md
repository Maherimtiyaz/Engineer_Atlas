---
id: lesson.cs.networks.proxies
title: Proxies
type: note
track: networks
topics:
- Proxies
est_min: 20
objectives:
- Tell a forward proxy from a reverse proxy.
- List what a reverse proxy commonly does in front of an API.
prerequisites: []
real_world: Nginx, Caddy, Traefik, Cloudflare and API gateways are all reverse proxies; headers like X-Forwarded-For
  exist because your app sees the proxy, not the user.
visual: "  forward proxy (acts for clients)        reverse proxy (acts for servers)\n  client ─▶ proxy ─▶ any site\
  \            client ─▶ proxy ─▶ app server 1\n  client ─┘                                         └──▶ app server\
  \ 2\n"
visual_alt: Two diagrams. A forward proxy sits next to clients and forwards their requests to any website. A reverse
  proxy sits in front of servers and forwards client requests to one of several app servers.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.proxies.1
  stem: Nginx in front of three FastAPI instances, routing by path, is a…
  options:
  - Forward proxy
  - Reverse proxy
  - DNS resolver
  - NAT router
  answer: 1
  explanation: It acts on behalf of the servers.
- id: q.cs.networks.proxies.2
  stem: Why must an app only trust X-Forwarded-For from its own proxy?
  options:
  - The header is encrypted
  - Clients can send a forged value
  - It slows requests
  - It breaks HTTP/2
  answer: 1
  explanation: Any client can set any header; only your proxy's value is trustworthy.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Forward proxy
A **forward proxy** sits on the client side and makes requests on clients' behalf: a company proxy that
filters web traffic, or a proxy that routes a tool's outbound HTTPS. The destination sees the proxy's address.

## Reverse proxy
A **reverse proxy** sits in front of servers. Clients think they are talking to the site; the proxy forwards
to backend servers. Common jobs:
- **TLS termination** and certificate management.
- **Routing** by host or path to different services.
- **Load balancing**, **caching**, **compression**, **rate limiting**, request size limits.

## Headers to know
Behind a proxy, your app sees the proxy's IP. Proxies add `X-Forwarded-For` (client IP) and
`X-Forwarded-Proto` (original scheme), or the standard `Forwarded` header. Only trust these headers when they
come from your own proxy, otherwise clients can forge them.
