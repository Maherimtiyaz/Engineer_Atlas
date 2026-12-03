---
id: lesson.cs.networks.ip-addressing
title: IP addressing
type: note
track: networks
topics:
- IP addressing
est_min: 25
objectives:
- Read an IPv4 address and say how many bits it has.
- Recognise private address ranges and explain what NAT does.
- Explain why IPv6 exists.
prerequisites: []
real_world: Container networks, VPCs and Kubernetes clusters all hand out private addresses; you will configure
  CIDR ranges and debug 'no route to host' errors.
visual: "  IPv4: 192.168.1.20  =  11000000.10101000.00000001.00010100   (32 bits)\n\n  private ranges (RFC 1918)\
  \          your laptop ──┐\n  10.0.0.0/8                                       ├── router (NAT) ── 203.0.113.7\
  \ ── Internet\n  172.16.0.0/12                      your phone ───┘   private → one public address\n  192.168.0.0/16\n"
visual_alt: An IPv4 address shown in dotted decimal and as 32 bits, a list of the three private ranges, and a diagram
  of two home devices sharing one public address through a NAT router.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
quiz:
- id: q.cs.networks.ip-addressing.1
  stem: How many bits are in an IPv4 address?
  options:
  - '16'
  - '32'
  - '64'
  - '128'
  answer: 1
  explanation: Four octets of 8 bits each.
- id: q.cs.networks.ip-addressing.2
  stem: Which address is in a private range?
  options:
  - 8.8.8.8
  - 172.20.5.1
  - 1.1.1.1
  - 203.0.113.7
  answer: 1
  explanation: 172.16.0.0/12 covers 172.16.0.0 to 172.31.255.255.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## IPv4
An **IPv4 address** is 32 bits, written as four decimal numbers from 0 to 255 (`192.168.1.20`). That allows
about 4.3 billion addresses, which ran out long ago.

## Private addresses and NAT
Three ranges are reserved for **private networks**: `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16`.
They are not routed on the public Internet. A router doing **NAT** (network address translation) lets many
private devices share one public address by rewriting addresses and ports as traffic leaves and returns.

## IPv6
**IPv6** addresses are 128 bits, written in hexadecimal groups (`2001:db8::1`). The space is large enough
that NAT is not needed for address shortage.

## Special addresses
`127.0.0.1` (and `::1`) is **loopback**: this machine. `0.0.0.0` in a server config means "listen on every
interface", which is why `uvicorn --host 0.0.0.0` makes your app reachable from outside a container.
