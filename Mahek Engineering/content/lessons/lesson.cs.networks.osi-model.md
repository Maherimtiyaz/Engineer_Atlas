---
id: lesson.cs.networks.osi-model
title: The OSI model
type: note
track: networks
topics:
- OSI model
est_min: 25
objectives:
- Name the seven OSI layers in order and what each is responsible for.
- Place everyday protocols (Ethernet, IP, TCP, TLS, HTTP) on the right layer.
prerequisites: []
real_world: 'When a request fails, asking ''which layer broke?'' turns a vague outage into a short checklist: cable
  or Wi-Fi, IP route, port, TLS certificate, or the HTTP response.'
visual: "  7 Application    HTTP, DNS, SMTP          what the program means\n  6 Presentation   encoding, (TLS)\
  \          how data is represented\n  5 Session        connection lifetimes     who is talking, for how long\n\
  \  4 Transport      TCP, UDP                 process to process, ports\n  3 Network        IP, ICMP          \
  \       host to host, routing\n  2 Data link      Ethernet, Wi-Fi frames   one hop, MAC addresses\n  1 Physical\
  \       copper, fibre, radio     bits on a medium\n"
visual_alt: A table of the seven OSI layers from 7 Application at the top to 1 Physical at the bottom, each with
  example protocols and a one-line responsibility.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.osi-model.1
  stem: At which OSI layer does IP routing happen?
  options:
  - Data link (2)
  - Network (3)
  - Transport (4)
  - Application (7)
  answer: 1
  explanation: 'IP moves packets between hosts across networks: that is the network layer.'
- id: q.cs.networks.osi-model.2
  stem: A load balancer that routes by URL path works at which layer?
  options:
  - Layer 3
  - Layer 4
  - Layer 7
  - Layer 2
  answer: 2
  explanation: Reading the URL path needs the HTTP request, which is application-layer (7) data.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## A model, not a protocol
The **OSI model** splits networking into seven layers so that each layer only has to talk to the one above
and below it. Nobody implements OSI as written; the Internet runs on the simpler TCP/IP model (next note).
OSI is still the shared vocabulary: "a layer 4 load balancer", "a layer 7 firewall".

## Encapsulation
Going down the stack, each layer wraps the data from above with its own header: an HTTP request becomes the
payload of a TCP segment, which becomes the payload of an IP packet, which travels inside an Ethernet frame.
The receiver unwraps in reverse order.

## Where things really sit
TLS is usually drawn between transport and application. Sessions (layer 5) and presentation (layer 6) are
mostly handled inside applications today, which is why the TCP/IP model merges them into one layer.
