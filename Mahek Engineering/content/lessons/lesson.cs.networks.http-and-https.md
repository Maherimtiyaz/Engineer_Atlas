---
id: lesson.cs.networks.http-and-https
title: HTTP and HTTPS
type: note
track: networks
topics:
- HTTP and HTTPS
est_min: 30
objectives:
- Read an HTTP request and response line by line.
- Explain what HTTP/2 and HTTP/3 change.
- Explain what HTTPS adds.
prerequisites: []
real_world: Every backend endpoint you write is an HTTP handler; status codes, headers such as Cache-Control and
  Authorization, and connection reuse decide how fast and correct your API is.
visual: "  request                               response\n  GET /notes/42 HTTP/1.1                HTTP/1.1 200\
  \ OK\n  Host: api.example.com                 Content-Type: application/json\n  Authorization: Bearer eyJ... \
  \         Cache-Control: no-store\n  Accept: application/json              Content-Length: 41\n  (blank line)\
  \                          (blank line)\n                                        {\"id\": 42, \"title\": \"TCP\
  \ handshake\"}\n"
visual_alt: An HTTP request with a method, path, version and headers, next to an HTTP response with a status line,
  headers, a blank line and a JSON body.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.http-and-https.1
  stem: Which status code means the client is not authenticated?
  options:
  - '401'
  - '403'
  - '404'
  - '500'
  answer: 0
  explanation: 401 Unauthorized means credentials are missing or invalid; 403 means authenticated but not allowed.
- id: q.cs.networks.http-and-https.2
  stem: What does HTTP/2 multiplexing allow?
  options:
  - Many concurrent requests over one TCP connection
  - Running HTTP over UDP
  - Encrypting traffic
  - Caching responses on the client
  answer: 0
  explanation: Streams are interleaved on one connection instead of waiting in line.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Request and response
HTTP is a **request/response** protocol. A request has a **method** (`GET`, `POST`, `PUT`, `PATCH`,
`DELETE`), a **path**, **headers** and an optional **body**. A response has a **status code**, headers and a
body. Status classes: `2xx` success, `3xx` redirect, `4xx` client error, `5xx` server error.

HTTP is **stateless**: each request stands alone. Sessions are built on top with cookies or tokens.

## Versions
- **HTTP/1.1**: text-based; keep-alive reuses a TCP connection, but requests on it wait in line.
- **HTTP/2**: binary framing and **multiplexing**: many requests share one TCP connection at once.
- **HTTP/3**: HTTP over **QUIC** (on UDP), avoiding TCP head-of-line blocking.

## HTTPS
**HTTPS** is HTTP sent inside a **TLS** connection, by default on port 443. TLS adds encryption, integrity and
server authentication (next note). The HTTP messages themselves are unchanged.
