---
id: lesson.devops.cloud-deploy-iac
title: Deploy a container to the cloud and describe it as code
type: text
track: devops
topics: [Cloud fundamentals, Deployment]
est_min: 50
objectives:
  - List, in order, the steps to run a Docker image on a managed container platform - registry, service, configuration, secrets, health check, traffic and rollback.
  - Tag images with the commit they were built from, so every running version can be traced and rolled back.
  - Explain infrastructure as code - desired state in files, a plan that shows the difference, an apply that is safe to repeat.
  - Recognise drift (a change made by hand outside the code) and how a plan reveals it.
prerequisites: [lesson.devops.cloud-iam-networking, lesson.backend.deploy.ci-github-actions]
real_world: >
  Clicking through a cloud console works once, but nobody can review it, repeat it in a second environment
  or tell what changed last Tuesday. Teams describe their infrastructure in files, review changes in pull
  requests like code, and let a tool apply them. The deploy itself becomes a short, boring list of steps
  that CI runs the same way every time.
visual: |
  git push ─► CI: test ─► docker build ─► push  registry/notes-api:3f2c1ab
                                                        │
  infra/*.tf (desired state) ─► plan: "update image" ───┤ reviewed in a PR
                                                        ▼
                               apply ─► platform pulls 3f2c1ab, starts new copies
                                        /ready passes? ─► yes: move traffic, stop old copies
                                                       └► no:  keep old copies, deploy fails
  rollback = apply again with the previous tag (9b7e004)
visual_alt: >
  A git push runs CI, which tests, builds a Docker image and pushes it to a registry tagged with the commit
  id 3f2c1ab. Infrastructure files describing the desired state produce a plan that says "update image",
  which is reviewed in a pull request. Applying it makes the platform pull the new image and start new
  copies. If the readiness check passes, traffic moves to the new copies and the old ones stop; if not, the
  old copies keep serving and the deploy fails. Rolling back means applying again with the previous tag.
visual_caption: The image is built once and tagged by commit; the infrastructure code says which tag should run.
references:
  - {resource: docker-learn, role: primary, note: "Read the parts on images, tags and registries."}
  - {resource: k8s-basics, role: secondary, note: "One widely used platform that runs containers from a desired state; read it after this lesson to see the same ideas in a real tool."}
walkthrough: |
  # iac_toy.py: the core loop of infrastructure as code, in plain Python.
  # Real tools (Terraform, OpenTofu, Pulumi, CloudFormation) work the same way at heart:
  # read the desired state from files, read the real state from the cloud, plan the difference, apply it.
  import copy

  # The "cloud": in real life this is the provider's API. Here it is a dict we can inspect.
  cloud: dict[str, dict] = {}

  desired = {
      "bucket/notes-uploads": {"versioning": True, "public": False},
      "service/notes-api": {"image": "registry.example.com/notes-api:3f2c1ab",
                            "min_instances": 2, "port": 8000},
  }


  def plan(desired: dict, actual: dict) -> list[tuple[str, str]]:
      changes = []
      for name, spec in desired.items():
          if name not in actual:
              changes.append(("create", name))
          elif actual[name] != spec:
              changed = sorted(k for k in spec if actual[name].get(k) != spec[k])
              changes.append((f"update {','.join(changed)}", name))
      for name in actual:
          if name not in desired:
              changes.append(("delete", name))
      return changes


  def apply(desired: dict, actual: dict) -> None:
      changes = plan(desired, actual)
      for action, name in changes:
          if action == "delete":
              del actual[name]
          else:
              actual[name] = copy.deepcopy(desired[name])
      print("  applied:", changes or "nothing to do")


  print("1. first plan:", plan(desired, cloud))
  apply(desired, cloud)
  print("2. plan again:", plan(desired, cloud))           # idempotent: nothing left to change

  desired["service/notes-api"]["image"] = "registry.example.com/notes-api:9b7e004"
  print("3. new image in code:", plan(desired, cloud))

  cloud["bucket/notes-uploads"]["public"] = True          # someone clicks in the web console
  print("4. drift found:", plan(desired, cloud))
  apply(desired, cloud)
  print("5. after apply:", plan(desired, cloud), cloud["bucket/notes-uploads"])

  # $ python3 iac_toy.py
  # 1. first plan: [('create', 'bucket/notes-uploads'), ('create', 'service/notes-api')]
  #   applied: [('create', 'bucket/notes-uploads'), ('create', 'service/notes-api')]
  # 2. plan again: []
  # 3. new image in code: [('update image', 'service/notes-api')]
  # 4. drift found: [('update public', 'bucket/notes-uploads'), ('update image', 'service/notes-api')]
  #   applied: [('update public', 'bucket/notes-uploads'), ('update image', 'service/notes-api')]
  # 5. after apply: [] {'versioning': True, 'public': False}
guided_exercise: >
  Rehearse the registry step locally, with no cloud account. Start a private registry with
  `docker run -d -p 5000:5000 --name registry registry:2`. Tag the image from the Docker lesson with a commit
  id and push it: `docker tag notes-api localhost:5000/notes-api:3f2c1ab` then
  `docker push localhost:5000/notes-api:3f2c1ab`. Check the registry knows the tag with
  `curl -s localhost:5000/v2/notes-api/tags/list` (it prints `{"name":"notes-api","tags":["3f2c1ab"]}`).
  Delete your local copy with `docker rmi localhost:5000/notes-api:3f2c1ab`, then `docker pull` it again:
  that pull is what a cloud platform does when you deploy. Remove the registry with
  `docker rm -f registry` when done.
independent_exercise: >
  Extend `iac_toy.py`. Add a `depends_on` field so that `service/notes-api` is created after
  `database/notes` and deleted before it, and make `plan` print changes in that order. Then add a
  `prevent_destroy` flag that makes `plan` raise an error instead of deleting the database. Show both with
  printed plans.
quiz:
  - id: q.devcloud.9
    stem: Why tag images with the git commit id (for example `notes-api:3f2c1ab`) instead of always using `latest`?
    options: ["Registries reject the `latest` tag", "Commit tags make images smaller", "Each tag then names exactly one build, so you know what is running and can roll back to a known tag", "`latest` images cannot be pulled by cloud platforms"]
    answer: 2
    explanation: "`latest` moves every time you push, so two machines can run different code under the same name and there is no earlier version to return to."
  - id: q.devcloud.10
    stem: You run `apply` twice in a row with no change to the code. What should the second run do?
    options: ["Nothing, because the real state already matches the desired state", "Create a second copy of every resource", "Delete everything and recreate it", "Fail with an error"]
    answer: 0
    explanation: Applying desired state is idempotent. The plan compares desired with real and finds no difference.
  - id: q.devcloud.11
    stem: Someone made a bucket public by hand in the web console. What does the next plan show?
    options: ["Nothing; hand-made changes are invisible", "A new bucket", "An error that the state file is corrupt", "A change that sets the bucket back to private, because the code still says private"]
    answer: 3
    explanation: That is drift. The plan reveals it and apply restores the reviewed setting; if the change was wanted, put it in the code instead.
  - id: q.devcloud.12
    stem: During a deploy the new copies never pass their readiness check. What should a managed platform do?
    options: ["Send traffic to them anyway", "Keep the old copies serving and mark the deploy as failed", "Delete the old and the new copies", "Restart the database"]
    answer: 1
    explanation: Health and readiness checks are what make rolling deploys safe. Without them a broken image takes the whole service down.
assignment: >
  Write `DEPLOY.md` for your notes API as a numbered list a teammate could follow on a managed container
  platform of your choice: build and tag, push, the service settings (image, port, CPU and memory, minimum and
  maximum copies, environment variables, secrets from a secret manager, health and readiness paths, the role
  it runs as), traffic over HTTPS, how to roll back, and how to delete everything afterwards. Mark any step
  you could not try yourself.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Deploying a container, step by step

Every managed container platform asks for the same things. (1) Build the image once in CI and tag it with
the commit id. (2) Push it to the provider's container registry. (3) Create a service: the image tag, the
port the app listens on, CPU and memory, the minimum and maximum number of copies, and the zones to spread
them over. (4) Pass settings as environment variables and secrets from the provider's secret manager, never
baked into the image. (5) Give the service a role with only the permissions it needs. (6) Point the health
and readiness checks at `/health` and `/ready`. (7) Put an HTTPS load balancer and a domain in front. A new
version is a new tag: the platform starts new copies, waits for readiness, then moves traffic. To roll back,
deploy the previous tag.

## Infrastructure as code

Instead of clicking, you write the desired state in files (Terraform or OpenTofu files, a Pulumi program, a
CloudFormation template). The tool reads the real state from the provider, shows a plan of what it will
create, change or delete, and applies it after review. It records what it manages in a state file, which
must be stored safely and shared by the team. Because apply only fixes differences, running it again
changes nothing: it is idempotent.

## Drift and review

Drift is any change made outside the code, such as a setting edited in the console during an incident. The
next plan shows it, so either apply to undo it or copy the change into the code. Review every plan in a pull
request before it is applied, look hardest at deletes and anything that makes data public, and keep separate
state for development and production.
