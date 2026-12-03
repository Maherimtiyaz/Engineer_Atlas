---
id: lesson.cs.networks.subnetting
title: Subnetting and CIDR
type: note
track: networks
topics:
- Subnetting
est_min: 35
objectives:
- Read CIDR notation and compute the number of addresses in a block.
- Decide whether two addresses are in the same subnet.
prerequisites: []
real_world: Cloud VPCs, Docker networks and firewall rules are all written in CIDR; sizing a subnet wrongly means
  running out of addresses for your pods or instances.
visual: "  10.0.1.0/24   →  first 24 bits = network, last 8 bits = hosts\n                    2^8 = 256 addresses\
  \ (10.0.1.0 – 10.0.1.255)\n                    usable hosts: 254  (.0 = network, .255 = broadcast)\n\n  split\
  \ into four /26 blocks (2^6 = 64 addresses each):\n  10.0.1.0/26   10.0.1.64/26   10.0.1.128/26   10.0.1.192/26\n"
visual_alt: 10.0.1.0/24 has 24 network bits and 8 host bits, giving 256 addresses with 254 usable hosts. It can
  be split into four /26 blocks of 64 addresses starting at .0, .64, .128 and .192.
references:
- resource: yt-chai-computer-network
  role: primary
  note: Hindi playlist covering this topic.
- resource: yt-neso-computer-networks
  role: alt
  note: English playlist covering this topic.
walkthrough: 'import ipaddress


  net = ipaddress.ip_network("10.0.1.0/24")

  print(net.num_addresses)                                # 256

  print(net.netmask)                                      # 255.255.255.0

  print(ipaddress.ip_address("10.0.1.77") in net)         # True

  print([str(s) for s in net.subnets(new_prefix=26)])     # four /26 blocks

  '
independent_exercise: Using only the `ipaddress` module, write `same_subnet(a, b, prefix)` that returns True when
  two IPv4 addresses share the same /prefix network. Test it with 10.0.1.10 and 10.0.1.200 for /24 (True) and /25
  (False).
quiz:
- id: q.cs.networks.subnetting.1
  stem: How many addresses does a /26 block contain?
  options:
  - '26'
  - '32'
  - '64'
  - '128'
  answer: 2
  explanation: 32 − 26 = 6 host bits, and 2⁶ = 64.
- id: q.cs.networks.subnetting.2
  stem: Are 10.0.1.10 and 10.0.1.200 in the same /25 subnet?
  options:
  - 'Yes'
  - 'No'
  answer: 1
  explanation: A /25 splits the /24 into .0–.127 and .128–.255, so they are in different halves.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- assignment
review_by: '2027-12-01'
---
## CIDR notation
`10.0.1.0/24` means "the first **24 bits** are the network part". The remaining 32 − 24 = 8 bits number the
hosts, so the block has 2⁸ = **256** addresses. In a classic IPv4 subnet, the first address names the network
and the last is the broadcast address, leaving **254** usable hosts. (Cloud providers often reserve a few more.)

## The mask
The **subnet mask** is the same information as bits: /24 is `255.255.255.0`, /26 is `255.255.255.192`.
Two addresses are on the same subnet when `address AND mask` gives the same result for both.

## Splitting and sizing
Each extra prefix bit halves the block: a /24 splits into two /25s or four /26s. To size a subnet, count the
hosts you need, add room to grow, and round up to a power of two.
