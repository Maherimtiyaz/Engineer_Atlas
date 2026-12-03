---
id: lesson.cs.networks.tcp-ip-model
title: The TCP/IP model
type: note
track: networks
topics:
- TCP/IP
est_min: 20
objectives:
- Map the four TCP/IP layers to the OSI layers.
- Explain why the Internet uses this model instead of OSI.
prerequisites: []
real_world: Every API call you make goes through this stack; knowing it explains why one slow DNS lookup or TLS
  handshake adds latency before your code even runs.
visual: "  TCP/IP layer       OSI layers   examples\n  Application   ←→   7, 6, 5      HTTP, DNS, TLS*, SSH\n  Transport\
  \     ←→   4            TCP, UDP, (QUIC over UDP)\n  Internet      ←→   3            IPv4, IPv6, ICMP\n  Link\
  \          ←→   2, 1         Ethernet, Wi-Fi\n"
visual_alt: 'A mapping table: the TCP/IP Application layer covers OSI layers 7 to 5, Transport is layer 4, Internet
  is layer 3, and Link covers layers 2 and 1.'
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.tcp-ip-model.1
  stem: What identifies which process on a host should receive a TCP segment?
  options:
  - The MAC address
  - The IP address
  - The port number
  - The DNS name
  answer: 2
  explanation: The IP address picks the host; the destination port picks the process.
- id: q.cs.networks.tcp-ip-model.2
  stem: How many layers does the TCP/IP model have?
  options:
  - '4'
  - '5'
  - '7'
  - '3'
  answer: 0
  explanation: Link, internet, transport and application.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Four layers
The **TCP/IP model** (also called the Internet protocol suite) has four layers: **link**, **internet**,
**transport** and **application**. It grew out of the protocols that were actually built, so it matches real
systems better than OSI.

## Each layer's job
- **Link**: deliver a frame to the next device on the same network.
- **Internet**: deliver a packet from one host to another across many networks (IP).
- **Transport**: deliver data between *processes*, identified by port numbers (TCP or UDP).
- **Application**: everything the program defines: HTTP, DNS, SSH.

## Why ports matter to backend engineers
An IP address finds the machine; the **port** finds the program. Your FastAPI server listening on port 8000
and Postgres on 5432 share one IP address but receive different traffic.
