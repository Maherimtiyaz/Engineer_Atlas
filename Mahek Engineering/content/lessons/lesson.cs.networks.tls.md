---
id: lesson.cs.networks.tls
title: TLS
type: note
track: networks
topics:
- TLS
est_min: 30
objectives:
- List the three guarantees TLS gives.
- Describe what happens in a TLS 1.3 handshake at a high level.
- Explain how a client decides to trust a certificate.
prerequisites: []
real_world: Expired certificates, missing intermediate certificates and wrong hostnames are among the most common
  production outages; TLS termination at a proxy decides where traffic is decrypted.
visual: "  client                                   server\n    │ ClientHello: versions, ciphers, key share ─▶ │\n\
  \    │ ◀─ ServerHello + key share, certificate,     │\n    │     CertificateVerify, Finished              │  \
  \ (1 round trip in TLS 1.3)\n    │ Finished ─────────────────────────────────▶ │\n    │ ══════ encrypted application\
  \ data ═══════════\n"
visual_alt: 'A TLS 1.3 handshake: the client sends ClientHello with a key share; the server answers with ServerHello,
  its key share, certificate and Finished; the client sends Finished; then encrypted application data flows.'
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.tls.1
  stem: What does a certificate authority's signature on a certificate vouch for?
  options:
  - That the server is fast
  - That the public key belongs to the named host
  - That the traffic is compressed
  - That the server has no vulnerabilities
  answer: 1
  explanation: The CA binds the public key to the hostname.
- id: q.cs.networks.tls.2
  stem: How many round trips does a full TLS 1.3 handshake need before application data?
  options:
  - Zero
  - One
  - Two
  - Three
  answer: 1
  explanation: TLS 1.3 cut the full handshake to one round trip (TLS 1.2 needed two).
- id: q.cs.networks.tls.3
  stem: Which guarantees does TLS give a connection? Select all that apply.
  options:
  - Confidentiality
  - Integrity
  - Authentication of the server
  - Faster page loads
  answers:
  - 0
  - 1
  - 2
  explanation: TLS protects secrecy and integrity and proves the server's identity; it adds a handshake, so it does
    not make pages faster.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## What TLS guarantees
**TLS** (Transport Layer Security) gives a connection **confidentiality** (others cannot read it),
**integrity** (changes are detected) and **authentication** of the server (and optionally the client).

## The handshake
Client and server agree on a protocol version and cipher suite, then perform a key exchange (usually
**ECDHE**) to derive shared session keys that were never sent over the wire. In **TLS 1.3** this takes one
round trip; resumed connections can send data even sooner.

## Certificates and trust
The server proves its identity with a **certificate** that binds its public key to its hostname, signed by a
**certificate authority (CA)**. The client checks that the chain of signatures ends at a CA it already trusts,
that the hostname matches and that the certificate has not expired. Servers must send the **intermediate**
certificates too, or some clients fail to build the chain.

## Where TLS ends
A reverse proxy or load balancer often **terminates** TLS and forwards plain HTTP inside a private network.
That is simpler, but anything inside that network can read the traffic.
