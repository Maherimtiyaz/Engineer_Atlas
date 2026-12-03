---
id: lesson.cs.networks.tcp-and-udp
title: TCP and UDP
type: note
track: networks
topics:
- TCP and UDP
est_min: 30
objectives:
- Compare TCP's guarantees with UDP's.
- Describe the TCP three-way handshake.
- Choose a transport for a given application.
prerequisites: []
real_world: Every HTTP/1.1 and HTTP/2 call pays for a TCP handshake; connection pooling in your database driver
  and HTTP client exists to avoid paying it again for every request.
visual: "  client                         server\n    │ ── SYN (seq=x) ───────────────▶ │\n    │ ◀────────── SYN-ACK\
  \ (seq=y, ack=x+1)\n    │ ── ACK (ack=y+1) ─────────────▶ │\n    │      connection established     │\n    │ ══\
  \ data both ways, acknowledged ══\n"
visual_alt: 'A sequence diagram of the TCP three-way handshake: the client sends SYN, the server replies SYN-ACK,
  the client sends ACK, and then data flows in both directions.'
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.tcp-and-udp.1
  stem: Which statement about UDP is true?
  options:
  - It guarantees ordered delivery
  - It needs a three-way handshake
  - It sends datagrams without delivery guarantees
  - It cannot be used for DNS
  answer: 2
  explanation: UDP leaves reliability to the application.
- id: q.cs.networks.tcp-and-udp.2
  stem: Why do HTTP clients and database drivers keep connection pools?
  options:
  - To encrypt traffic
  - To avoid paying the TCP (and TLS) handshake cost on every request
  - To use UDP
  - To bypass DNS
  answer: 1
  explanation: Reusing an established connection skips the round trips of setting one up.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## TCP: a reliable byte stream
**TCP** gives two processes a connection that delivers bytes **in order**, **without loss** and **without
duplicates**. It does this with sequence numbers, acknowledgements and retransmission, plus **flow control**
(don't overwhelm the receiver) and **congestion control** (don't overwhelm the network).

A connection starts with the **three-way handshake**: SYN, SYN-ACK, ACK. That costs one round trip before any
data moves, which is why reusing connections matters.

## UDP: datagrams, no promises
**UDP** sends independent datagrams with no connection, no ordering and no retransmission. It is cheap and
fast, and the application decides what to do about loss. DNS queries, video calls and games use UDP.

## QUIC
**QUIC**, the transport under HTTP/3, runs on UDP and rebuilds reliability, encryption and multiplexing in
user space, avoiding some TCP limitations such as head-of-line blocking between streams.
