---
id: lesson.cs.networks.dns
title: DNS
type: note
track: networks
topics:
- DNS
est_min: 30
objectives:
- Trace how a name like api.example.com is resolved.
- Know the common record types and what TTL does.
prerequisites: []
real_world: A wrong DNS record or a long TTL is a classic cause of 'it works for me but not for users'; deployments
  that switch traffic by DNS must plan for caching.
visual: "  app → stub resolver → recursive resolver (ISP / 1.1.1.1 / 8.8.8.8)\n                              │ 1.\
  \ root:  \"ask the .com servers\"\n                              │ 2. .com:  \"ask example.com's name servers\"\
  \n                              │ 3. example.com: \"api → A 192.0.2.10, TTL 300\"\n                          \
  \    ▼\n                        answer cached for TTL seconds\n"
visual_alt: 'DNS resolution: the application asks a stub resolver, which asks a recursive resolver. The recursive
  resolver asks a root server, then the .com servers, then the domain''s authoritative servers, and caches the answer
  for its TTL.'
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
walkthrough: "import socket\n\n# Ask the operating system's resolver, as your HTTP client does before connecting.\n\
  for family, _, _, _, addr in socket.getaddrinfo(\"example.com\", 443, proto=socket.IPPROTO_TCP):\n    print(family.name,\
  \ addr[0])\n"
quiz:
- id: q.cs.networks.dns.1
  stem: Which record maps a name to an IPv6 address?
  options:
  - A
  - AAAA
  - CNAME
  - MX
  answer: 1
  explanation: AAAA records hold IPv6 addresses.
- id: q.cs.networks.dns.2
  stem: You change an A record whose TTL is 3600. What can users see?
  options:
  - The new address immediately
  - The old address for up to about an hour, until caches expire
  - An error until the TTL expires
  - Nothing changes until you restart the server
  answer: 1
  explanation: Resolvers keep cached answers for the TTL.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## What DNS does
The **Domain Name System** turns names into records, most often IP addresses. It is a distributed,
hierarchical, heavily cached database.

## Resolution step by step
Your program asks the operating system's **stub resolver**, which asks a **recursive resolver**. If the answer
is not cached, the recursive resolver asks a **root** server (which points to the `.com` servers), then the
**TLD** servers (which point to the domain's name servers), then the domain's **authoritative** servers, which
hold the actual records.

## Record types
- `A`: an IPv4 address. `AAAA`: an IPv6 address.
- `CNAME`: an alias to another name.
- `MX`: mail servers. `TXT`: free text, used for domain verification and email security.
- `NS`: the name servers for a zone.

## TTL and caching
Every record carries a **TTL** (time to live) in seconds. Resolvers cache the answer that long, so a changed
record can take up to the old TTL to be seen everywhere. Lower the TTL before a planned migration.
