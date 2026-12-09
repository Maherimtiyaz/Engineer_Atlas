---
id: lesson.devops.cloud-building-blocks
title: "Cloud building blocks: regions, compute, storage, databases and cost"
type: text
track: devops
topics: [Cloud fundamentals]
est_min: 45
objectives:
  - Explain regions and availability zones, and why spreading an app over two zones survives the loss of one data centre.
  - Choose between virtual machines, managed containers and functions for a given workload.
  - Tell object storage, block storage and a managed database apart, and say what each is for.
  - Estimate a monthly bill from a few unit prices, and name the costs that surprise people (idle machines, data sent out).
prerequisites: [lesson.backend.deploy.containerise-fastapi]
real_world: >
  Every cloud provider sells the same handful of building blocks under different names. Once you know the
  generic ideas (a region, a zone, a VM, a bucket, a managed database), you can read any provider's
  documentation and design a small, reliable deployment. Most surprise bills come from things nobody turned
  off and from data sent out to the internet, not from the app itself.
visual: |
  region "eu-west" (one city area, several data centres)
  ┌────────────────────────────────────────────────────────────────┐
  │  zone A                            zone B                      │
  │  ┌──────────────┐                  ┌──────────────┐            │
  │  │ API (VM or   │                  │ API (VM or   │            │
  │  │  container)  │                  │  container)  │            │
  │  │ DB primary   │ ── replicates ─► │ DB standby   │            │
  │  └──────────────┘                  └──────────────┘            │
  │            object storage bucket (copies kept across zones)    │
  └────────────────────────────────────────────────────────────────┘
  zone A burns down ──► zone B keeps serving; the standby becomes primary
visual_alt: >
  One region drawn as a box containing two zones, A and B. Each zone runs a copy of the API. Zone A holds the
  database primary, which replicates to a standby in zone B. An object storage bucket spans the region and
  keeps copies across zones. If zone A fails, zone B keeps serving and its standby database becomes the
  primary.
visual_caption: A region is a place; zones are separate data centres inside it. Two zones survive the loss of one.
references:
  - {resource: roadmap-sh, role: primary, note: "Use the DevOps roadmap to see where cloud services fit among the other DevOps topics."}
  - {resource: yt-chai-devops, role: secondary, note: "A Hindi DevOps playlist, for a spoken explanation of the tools around this stage."}
walkthrough: |
  # cloud_plan.py: a back-of-the-envelope plan for a small web app.
  # The prices are made-up round numbers for practice, not any provider's real prices.
  HOURS_PER_MONTH = 730

  PRICES = {
      "vm_per_hour": 0.04,           # one small VM (2 vCPU, 4 GB RAM)
      "db_per_hour": 0.10,           # one small managed PostgreSQL instance
      "storage_gb_month": 0.02,      # object storage, per GB stored per month
      "egress_gb": 0.09,             # data sent out to the internet, per GB
  }


  def monthly_cost(vms: int, dbs: int, stored_gb: int, egress_gb: int) -> dict[str, float]:
      return {
          "compute": vms * PRICES["vm_per_hour"] * HOURS_PER_MONTH,
          "database": dbs * PRICES["db_per_hour"] * HOURS_PER_MONTH,
          "object storage": stored_gb * PRICES["storage_gb_month"],
          "egress": egress_gb * PRICES["egress_gb"],
      }


  def availability(per_zone: float, zones: int) -> float:
      """Chance that at least one zone is up, if zones fail independently."""
      return 1 - (1 - per_zone) ** zones


  for zones in (1, 2):
      up = availability(0.999, zones)
      down_minutes = (1 - up) * 30 * 24 * 60
      print(f"{zones} zone(s): {up:.4%} up, about {down_minutes:.2f} minutes down per 30 days")

  plans = {
      "one zone": monthly_cost(vms=1, dbs=1, stored_gb=50, egress_gb=100),
      "two zones": monthly_cost(vms=2, dbs=2, stored_gb=50, egress_gb=100),  # standby DB in zone 2
  }
  for name, items in plans.items():
      detail = ", ".join(f"{k} {v:.2f}" for k, v in items.items())
      print(f"{name}: total {sum(items.values()):.2f} per month ({detail})")

  forgotten = monthly_cost(vms=4, dbs=0, stored_gb=0, egress_gb=0)["compute"]
  print(f"four test VMs left running for a month: {forgotten:.2f}")

  # $ python3 cloud_plan.py
  # 1 zone(s): 99.9000% up, about 43.20 minutes down per 30 days
  # 2 zone(s): 99.9999% up, about 0.04 minutes down per 30 days
  # one zone: total 112.20 per month (compute 29.20, database 73.00, object storage 1.00, egress 9.00)
  # two zones: total 214.40 per month (compute 58.40, database 146.00, object storage 1.00, egress 9.00)
  # four test VMs left running for a month: 116.80
  #
  # The 99.9% per zone is an assumption too. Zones are built to fail independently, but a bad
  # deploy or a region-wide problem takes down both copies, so treat the two-zone figure as an upper bound.
guided_exercise: >
  Run the script. Then answer three questions by changing the inputs, not by guessing. (1) How much does
  doubling egress to 200 GB add? (2) The database is the biggest line: what does the two-zone plan cost if
  you keep two API copies but only one database? What do you lose by doing that? (3) Change the per-zone
  availability to 0.99 and compare the downtime for one and two zones. Write one sentence for each answer.
independent_exercise: >
  Add a "functions" option to `monthly_cost`: an assumed price per million requests and per GB-second of run
  time, with zero cost when idle. Find, with a loop, the number of requests per month at which one always-on
  VM becomes cheaper than functions for an endpoint that runs 0.2 s with 0.5 GB of memory. State clearly
  that the prices are assumptions.
quiz:
  - id: q.devcloud.1
    stem: What is the difference between a region and an availability zone?
    options: ["They are two names for the same thing", "A zone contains several regions", "A region is a geographic area; zones are separate data centres inside it with their own power and network", "Regions are for storage and zones are for compute"]
    answer: 2
    explanation: Spreading copies over zones in one region protects against one data centre failing, while keeping latency between them low.
  - id: q.devcloud.2
    stem: Where should user-uploaded photos for a web app live?
    options: ["In object storage, with only the object key stored in the database", "On the local disk of the VM that received the upload", "In a database text column", "In an environment variable"]
    answer: 0
    explanation: Object storage is cheap, durable and shared by every copy of the app. A VM's disk disappears or diverges when you replace or add machines.
  - id: q.devcloud.3
    stem: Why do teams pay more for a managed database instead of running PostgreSQL on their own VM?
    options: ["Managed databases run SQL faster by default", "It is the only way to use PostgreSQL in the cloud", "Managed databases do not need a password", "The provider handles backups, patching, failover to a standby and monitoring"]
    answer: 3
    explanation: You still design the schema and queries; the provider takes over the operational chores that are easy to get wrong.
  - id: q.devcloud.4
    stem: A team's bill doubled although traffic did not change. Which cause is most likely?
    options: ["The app's Python version", "Resources left running after a test, such as VMs, disks or load balancers", "Too many log levels", "Using HTTPS instead of HTTP"]
    answer: 1
    explanation: Cloud resources are billed while they exist, whether used or not. Tag every resource with an owner and delete what you do not need.
assignment: >
  Write a one-page plan for deploying your notes API to a cloud provider of your choice: the region, how many
  zones, which compute option, which managed database, where uploads go, and a monthly cost estimate with
  every price marked as from the provider's pricing page (with the date) or as an assumption.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Places: regions and zones

A region is a geographic area, such as one city, where a provider runs several data centres. Each data
centre group with its own power, cooling and network is a zone. Run at least two copies of anything
important in two zones of the same region: one zone can fail while the other keeps serving, and the zones
are close enough for fast replication. Pick the region near your users and where the law allows their data
to be stored.

## Things you rent

Compute comes in three sizes of responsibility. A virtual machine (VM) is a whole server you patch and
manage. A managed container service runs your Docker image and scales the number of copies for you. A
function runs one handler per request and costs nothing while idle, but has start-up delays and time
limits. Storage comes in three kinds too: block storage is a disk attached to one VM; object storage
(buckets) holds files addressed by key over HTTPS and is shared by every copy of the app; a managed
database is a database server the provider backs up, patches and fails over for you.

## Paying for it

You pay for what exists, by the hour or second, plus data sent out of the provider (egress). Multiply unit
prices by hours, gigabytes and requests to estimate a bill before you build, set a budget alert in the
provider's console, label every resource with an owner, and delete test resources the same day. Reliability
costs money: the second zone roughly doubled the bill in the example, so decide on purpose.
