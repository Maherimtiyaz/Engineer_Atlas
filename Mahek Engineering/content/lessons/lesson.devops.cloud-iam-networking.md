---
id: lesson.devops.cloud-iam-networking
title: "Cloud access: IAM, least privilege and private networks"
type: text
track: devops
topics: [Cloud fundamentals]
est_min: 50
objectives:
  - Explain how a cloud decides whether a caller may act on a resource - default deny, allow statements, and an explicit deny that always wins.
  - Write a least-privilege policy for an app's service account, and give machines roles with short-lived credentials instead of long-lived keys.
  - Split a private network into public and private subnets with CIDR ranges, and keep the database reachable only from the app.
  - Read firewall (security group) rules as "who may connect in, on which port".
prerequisites: [lesson.devops.cloud-building-blocks, lesson.cs.networks.subnetting]
real_world: >
  Many serious cloud breaches start with a leaked access key that could do far more than its job needed, or a
  database or storage bucket left open to the whole internet. Least-privilege roles and a private network
  turn the same mistakes into small incidents: a leaked key for an upload service cannot read billing data,
  and a database in a private subnet cannot be reached from outside at all.
visual: |
  internet ──443──► [ load balancer ]  public subnet 10.0.0.0/24
                           │ 8000
                           ▼
                    [ API containers ]  private subnet 10.0.1.0/24 ── role: notes-api
                           │ 5432                                       may: Get/Put bucket/notes-uploads/*
                           ▼                                            may not: anything else
                    [ PostgreSQL ]      private subnet, no public address
  internet ──5432──► ✗ blocked (no rule allows it, and the database has no public IP)
visual_alt: >
  Traffic from the internet reaches only a load balancer on port 443 in the public subnet 10.0.0.0/24. The
  load balancer forwards to the API containers on port 8000 in the private subnet 10.0.1.0/24. The API runs
  as the role notes-api, which may only get and put objects under bucket/notes-uploads. The API connects to
  PostgreSQL on port 5432 in a private subnet. A direct connection from the internet to port 5432 is blocked.
visual_caption: Two separate locks - IAM decides what a caller may do; the network decides who can even connect.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Search the cheat sheets for secrets management and access control."}
  - {resource: roadmap-sh, role: secondary, note: "Use the DevOps roadmap to see how cloud networking and security fit together."}
walkthrough: |
  # access.py: how a cloud decides "may this caller do this?" and "may this packet get in?"
  # A simplified model for learning; real IAM and firewall engines have more rules.
  import ipaddress
  from fnmatch import fnmatchcase

  # 1. IAM: the policy attached to the API's service account (its role).
  API_POLICY = [
      {"effect": "allow", "actions": ["storage:GetObject", "storage:PutObject"],
       "resources": ["bucket/notes-uploads/*"]},
      {"effect": "deny", "actions": ["storage:*"],
       "resources": ["bucket/notes-uploads/admin/*"]},
  ]


  def is_allowed(policy: list[dict], action: str, resource: str) -> bool:
      allowed = False                      # default: deny anything not allowed
      for st in policy:
          if any(fnmatchcase(action, a) for a in st["actions"]) and any(
              fnmatchcase(resource, r) for r in st["resources"]
          ):
              if st["effect"] == "deny":
                  return False             # an explicit deny always wins
              allowed = True
      return allowed


  for action, resource in [
      ("storage:PutObject", "bucket/notes-uploads/u42/photo.png"),
      ("storage:DeleteObject", "bucket/notes-uploads/u42/photo.png"),
      ("storage:GetObject", "bucket/notes-uploads/admin/keys.txt"),
      ("storage:GetObject", "bucket/billing-exports/2026-11.csv"),
  ]:
      print(f"{action:22} {resource:40} {'ALLOW' if is_allowed(API_POLICY, action, resource) else 'DENY'}")

  # 2. Networking: one private network split into a public and a private subnet.
  vpc = ipaddress.ip_network("10.0.0.0/16")
  public, private = list(vpc.subnets(new_prefix=24))[:2]
  print(f"\nnetwork {vpc}: {vpc.num_addresses} addresses; public {public}, private {private}")

  # Firewall rules (security groups): what may connect IN, by port and source range.
  RULES = {
      "load-balancer": [(443, "0.0.0.0/0")],      # HTTPS from anywhere
      "api":           [(8000, str(public))],     # only from the load balancer's subnet
      "database":      [(5432, str(private))],    # only from the API's subnet
  }


  def may_connect(target: str, port: int, source_ip: str) -> bool:
      ip = ipaddress.ip_address(source_ip)
      return any(port == p and ip in ipaddress.ip_network(src) for p, src in RULES[target])


  for target, port, src in [
      ("load-balancer", 443, "203.0.113.7"),   # a user on the internet
      ("api", 8000, "203.0.113.7"),            # the same user trying to skip the load balancer
      ("api", 8000, "10.0.0.10"),              # the load balancer
      ("database", 5432, "10.0.1.25"),         # the API
      ("database", 5432, "203.0.113.7"),       # the internet
  ]:
      print(f"{src:12} -> {f'{target}:{port}':18} {'open' if may_connect(target, port, src) else 'blocked'}")

  # $ python3 access.py
  # storage:PutObject      bucket/notes-uploads/u42/photo.png       ALLOW
  # storage:DeleteObject   bucket/notes-uploads/u42/photo.png       DENY
  # storage:GetObject      bucket/notes-uploads/admin/keys.txt      DENY
  # storage:GetObject      bucket/billing-exports/2026-11.csv       DENY
  #
  # network 10.0.0.0/16: 65536 addresses; public 10.0.0.0/24, private 10.0.1.0/24
  # 203.0.113.7  -> load-balancer:443  open
  # 203.0.113.7  -> api:8000           blocked
  # 10.0.0.10    -> api:8000           open
  # 10.0.1.25    -> database:5432      open
  # 203.0.113.7  -> database:5432      blocked
guided_exercise: >
  Run the script. Then make three changes and predict each result before you run it. (1) Add
  `"storage:DeleteObject"` to the allow statement: the delete on `u42/photo.png` becomes ALLOW, but the read
  of `admin/keys.txt` stays DENY, because a deny wins over any allow. (2) Change the database rule source to
  `"0.0.0.0/0"` and see the internet line turn to `open`; put it back. (3) Print
  `ipaddress.ip_network("10.0.1.0/24").num_addresses` and `ipaddress.ip_network("10.0.1.0/28").num_addresses`
  (256 and 16). Providers keep a few addresses of every subnet for themselves, so decide which size you would
  pick for up to 10 API containers that may later double, and say why.
independent_exercise: >
  Add a third subnet for background workers (the next /24 in the network) and rules so that workers can reach
  the database but not the other way round, and the load balancer cannot reach the workers. Then write the
  smallest policy for a nightly backup job that may only read from `bucket/notes-uploads/*` and write to
  `bucket/backups/*`, and print a table of six allowed and denied checks that proves it.
quiz:
  - id: q.devcloud.5
    stem: A policy allows `storage:*` on `bucket/app/*` and denies `storage:GetObject` on `bucket/app/secret/*`. Can the caller read `bucket/app/secret/key.txt`?
    options: ["Yes, because the allow statement comes first", "Yes, because `*` matches everything", "No, because an explicit deny always wins over an allow", "Only if the caller is an administrator"]
    answer: 2
    explanation: Cloud IAM engines check every statement; any matching deny refuses the request whatever the allows say.
  - id: q.devcloud.6
    stem: How should an API running in the cloud get permission to write to a storage bucket?
    options: ["Attach a role (service account) to the service that allows only that write; the platform hands it short-lived credentials", "Put an administrator's access key in the Docker image", "Paste a key into the source code and rotate it yearly", "Make the bucket public so no key is needed"]
    answer: 0
    explanation: Roles avoid long-lived keys entirely, and least privilege limits what a stolen credential could do.
  - id: q.devcloud.7
    stem: Which setup keeps a managed PostgreSQL safest from the internet?
    options: ["A public IP with a strong password", "Port 5432 open to 0.0.0.0/0 with TLS", "A different port number such as 15432", "A private subnet with no public address, and a firewall rule that allows port 5432 only from the API's subnet"]
    answer: 3
    explanation: A strong password still leaves the server exposed to scanning and new vulnerabilities. If nothing outside can connect, there is nothing to attack.
  - id: q.devcloud.8
    stem: How many addresses does the CIDR block 10.0.0.0/16 contain?
    options: ["16", "256", "65,536", "4,294,967,296"]
    answer: 2
    explanation: A /16 fixes 16 of the 32 bits, leaving 16 bits, which is 2 to the power 16 = 65,536 addresses.
assignment: >
  Draw (in ASCII or on paper) the network and roles for your notes API: subnets with CIDR ranges, firewall
  rules for each component, and the exact actions each role may perform. Then write the policies and rules
  as Python data and extend `access.py` with checks that prove the database and the bucket are not reachable
  from the internet.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Who may do what: IAM

Identity and access management (IAM) answers one question for every API call: may this principal (a person,
or a machine identity such as a role or service account) perform this action on this resource? Requests are
denied unless a policy allows them, and an explicit deny beats any allow. Least privilege means granting
exactly the actions and resources a job needs and nothing else. Give people their own accounts with
multi-factor sign-in, and give machines roles: the platform hands the running service short-lived
credentials, so there is no long-lived key to leak from code, images or laptops.

## Who can connect: private networks

A virtual private network (often called a VPC) is your own address range inside the provider, written in
CIDR, such as 10.0.0.0/16. You split it into subnets. A public subnet has a route to the internet and holds
only what must be reached from outside, such as the load balancer. Private subnets hold the app and the
database, which have no public addresses; they reach the internet, if at all, through a gateway that only
allows outgoing connections.

## Firewall rules

Firewall rules (security groups) list who may connect in, by port and source range. Allow 443 from anywhere
to the load balancer, the app port only from the load balancer's subnet, and 5432 only from the app's
subnet. IAM and network rules are separate locks: a leaked database password is useless if nothing outside
can connect, and an open network is less dangerous if every role can do very little.
