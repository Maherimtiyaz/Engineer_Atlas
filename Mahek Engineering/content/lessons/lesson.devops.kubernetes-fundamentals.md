---
id: lesson.devops.kubernetes-fundamentals
title: "Kubernetes fundamentals: pods, deployments, services, configuration and probes"
type: text
track: devops
topics: [Containers, Deployment]
est_min: 65
objectives:
  - Describe a container as a Deployment, a Service, a ConfigMap and a Secret, and explain what the control loop does with each.
  - Choose startup, readiness and liveness probes that remove a sick pod from traffic without restarting healthy pods during a dependency outage.
  - Set CPU and memory requests and limits, and predict what happens when a container goes over each one.
  - Validate manifests offline against the Kubernetes API schemas and against team rules, so mistakes fail in CI instead of in the cluster.
prerequisites: [lesson.devops.cloud-deploy-iac, lesson.backend.deploy.logs-health-metrics, lesson.devops.services-and-supervision]
real_world: >
  Most companies that run more than a handful of containers run them on Kubernetes, either their own cluster
  or a managed one. The manifests are short, but small choices in them cause real outages - a liveness probe
  that checks the database restarts every pod during a database blip, a missing memory limit lets one pod
  starve a node, and a typo in a field can be silently ignored by older tools. Teams review manifests like
  code and check them in CI before anything reaches a cluster.
visual: |
  Service visits (ClusterIP, port 80) ──► endpoints = pods whose readinessProbe passes
        │ selector app=visits
        ▼
  Deployment visits  replicas: 3, RollingUpdate maxSurge 1 / maxUnavailable 0
        │ owns
        ▼
  ReplicaSet (one per image version) ──► Pod ──► container web  ghcr.io/example/visits:1.4.0
                                                   env from ConfigMap visits-config
                                                   DATABASE_URL from Secret visits-db
                                                   requests cpu 100m mem 128Mi │ limit mem 256Mi
  probes:  startup /health (may take 60 s)  ─► then  readiness /ready (fail: out of Service)
                                                    liveness  /health (fail 3x: restart)
visual_alt: >
  A Service named visits sends traffic only to pods whose readiness probe passes, chosen by the label
  app=visits. A Deployment with three replicas and a rolling update strategy owns one ReplicaSet per image
  version, and each ReplicaSet runs pods with one container. The container reads settings from a ConfigMap
  and the database URL from a Secret, requests 100 millicores and 128 MiB and is limited to 256 MiB. A
  startup probe gives it up to 60 seconds to start; after that a failed readiness probe takes it out of the
  Service and three failed liveness probes restart it.
visual_caption: You declare the desired state; controllers keep creating, replacing and routing pods until reality matches it.
references:
  - {resource: k8s-basics, role: primary, note: "Work through the modules on deploying, exposing, scaling and updating an app; they use the same objects as this lesson."}
  - {resource: docker-learn, role: secondary, note: Review images and tags; every pod runs an image you built and pushed earlier.}
  - {resource: yt-chai-devops, role: optional, note: Hindi DevOps series; use its Kubernetes videos as a second explanation if they are in the playlist.}
walkthrough: |
  # The visits app from the Docker lessons, described for Kubernetes. The image name is a stand-in.
  # One object per file, so `kubectl apply -f k8s/` applies the folder. Lines starting with $ are typed.
  # file: k8s/configmap.yaml
  apiVersion: v1
  kind: ConfigMap
  metadata:
    name: visits-config
  data:
    LOG_LEVEL: "info"
    DB_POOL_SIZE: "5"
  # file: k8s/secret.yaml
  apiVersion: v1
  kind: Secret
  metadata:
    name: visits-db
  type: Opaque
  stringData:
    DATABASE_URL: "postgresql://visits:CHANGE-ME@db.internal:5432/visits"
  # file: k8s/deployment.yaml
  apiVersion: apps/v1
  kind: Deployment
  metadata:
    name: visits
    labels: {app: visits}
  spec:
    replicas: 3
    selector:
      matchLabels: {app: visits}
    strategy:
      type: RollingUpdate
      rollingUpdate: {maxSurge: 1, maxUnavailable: 0}
    template:
      metadata:
        labels: {app: visits}
      spec:
        terminationGracePeriodSeconds: 30
        securityContext:
          runAsNonRoot: true
          runAsUser: 10001
        containers:
          - name: web
            image: ghcr.io/example/visits:1.4.0
            ports:
              - {name: http, containerPort: 8000}
            envFrom:
              - configMapRef: {name: visits-config}
            env:
              - name: DATABASE_URL
                valueFrom:
                  secretKeyRef: {name: visits-db, key: DATABASE_URL}
            resources:
              requests: {cpu: 100m, memory: 128Mi}
              limits: {memory: 256Mi}
            startupProbe:
              httpGet: {path: /health, port: http}
              periodSeconds: 2
              failureThreshold: 30
            readinessProbe:
              httpGet: {path: /ready, port: http}
              periodSeconds: 5
              failureThreshold: 2
            livenessProbe:
              httpGet: {path: /health, port: http}
              periodSeconds: 10
              failureThreshold: 3
            securityContext:
              allowPrivilegeEscalation: false
              readOnlyRootFilesystem: true
  # file: k8s/service.yaml
  apiVersion: v1
  kind: Service
  metadata:
    name: visits
  spec:
    selector: {app: visits}
    ports:
      - {name: http, port: 80, targetPort: http}
  # A checker that needs no cluster: the official API schemas catch typos and wrong types, and a few
  # team rules catch manifests that are valid but unsafe to run.
  # file: check_manifests.py
  """Validate Kubernetes manifests offline: schema first, then the team's own rules.

  Usage: python check_manifests.py k8s/*.yaml
  Needs: pip install pyyaml jsonschema   (schemas are downloaded once into .schemas/)
  """
  import json
  import pathlib
  import sys
  import urllib.request

  import jsonschema
  import yaml

  K8S_VERSION = "v1.33.0"
  SCHEMA_URL = ("https://raw.githubusercontent.com/yannh/kubernetes-json-schema/master/"
                f"{K8S_VERSION}-standalone-strict/{{name}}.json")
  CACHE = pathlib.Path(".schemas")


  def schema_for(doc: dict) -> dict:
      group, _, version = doc["apiVersion"].rpartition("/")
      name = doc["kind"].lower() + (f"-{group.split('.')[0]}" if group else "") + f"-{version}"
      path = CACHE / f"{name}.json"
      if not path.exists():
          CACHE.mkdir(exist_ok=True)
          with urllib.request.urlopen(SCHEMA_URL.format(name=name), timeout=30) as resp:
              path.write_bytes(resp.read())
      return json.loads(path.read_text())


  def schema_errors(doc: dict) -> list[str]:
      validator = jsonschema.Draft7Validator(schema_for(doc))
      return [f"schema: {'.'.join(map(str, e.absolute_path)) or '(top)'}: {e.message}"
              for e in sorted(validator.iter_errors(doc), key=lambda e: list(map(str, e.absolute_path)))]


  def policy_errors(doc: dict) -> list[str]:
      """Rules the schema cannot express: things that are valid YAML but unsafe to run."""
      errs = []
      if doc["kind"] == "Secret" and (doc.get("data") or doc.get("stringData")):
          errs.append("warn: Secret has inline values; in production create it from a secret store")
      if doc["kind"] != "Deployment":
          return errs
      pod = doc["spec"]["template"]["spec"]
      if not pod.get("securityContext", {}).get("runAsNonRoot"):
          errs.append("policy: pod must set securityContext.runAsNonRoot: true")
      for c in pod["containers"]:
          image, name = c.get("image", ""), c["name"]
          if ":" not in image.rsplit("/", 1)[-1] or image.endswith(":latest"):
              errs.append(f"policy: {name}: image {image!r} needs a fixed version tag, not latest")
          for probe in ("readinessProbe", "livenessProbe"):
              if probe not in c:
                  errs.append(f"policy: {name}: missing {probe}")
          res = c.get("resources", {})
          if "memory" not in res.get("limits", {}):
              errs.append(f"policy: {name}: missing resources.limits.memory")
          if not {"cpu", "memory"} <= set(res.get("requests", {})):
              errs.append(f"policy: {name}: missing resources.requests for cpu and memory")
          live, ready = c.get("livenessProbe", {}), c.get("readinessProbe", {})
          if live and live == ready:
              errs.append(f"policy: {name}: liveness and readiness probes are identical")
      return errs


  def main(paths: list[str]) -> int:
      failed = False
      for path in paths:
          for doc in yaml.safe_load_all(pathlib.Path(path).read_text()):
              label = f"{path}: {doc.get('kind')}/{doc.get('metadata', {}).get('name')}"
              problems = schema_errors(doc) + policy_errors(doc)
              failed |= any(not p.startswith("warn:") for p in problems)
              print(label, "OK" if not problems else f"{len(problems)} finding(s)")
              for p in problems:
                  print("   ", p)
      return 1 if failed else 0


  if __name__ == "__main__":
      sys.exit(main(sys.argv[1:]))
  $ pip install pyyaml jsonschema
  $ python check_manifests.py k8s/configmap.yaml k8s/secret.yaml k8s/deployment.yaml k8s/service.yaml
  k8s/configmap.yaml: ConfigMap/visits-config OK
  k8s/secret.yaml: Secret/visits-db 1 finding(s)
      warn: Secret has inline values; in production create it from a secret store
  k8s/deployment.yaml: Deployment/visits OK
  k8s/service.yaml: Service/visits OK
  $ echo $?
  0

  # Break it the way people do: a typo in a field name, the latest tag, and no memory limit.
  $ sed -e 's/containerPort/containerport/' -e 's/visits:1.4.0/visits:latest/' -e '/limits:/d' k8s/deployment.yaml > bad-deployment.yaml
  $ python check_manifests.py bad-deployment.yaml
  bad-deployment.yaml: Deployment/visits 4 finding(s)
      schema: spec.template.spec.containers.0.ports.0: 'containerPort' is a required property
      schema: spec.template.spec.containers.0.ports.0: Additional properties are not allowed ('containerport' was unexpected)
      policy: web: image 'ghcr.io/example/visits:latest' needs a fixed version tag, not latest
      policy: web: missing resources.limits.memory
  $ echo $?
  1

  # Why liveness must not check the database: a simulation of what the kubelet does during a 70 s outage.
  # file: probe_sim.py
  """What the kubelet does with probe results while the database is down from t=20s to t=90s.

  Each pod answers /health (the process is alive) and /ready (the process can reach the database).
  A failed readiness probe takes the pod out of the Service; a failed liveness probe restarts it.
  A restarted pod spends STARTUP seconds starting before it answers anything.
  """
  DB_DOWN = range(20, 90)
  STARTUP = 15


  def run(liveness_path: str) -> None:
      pods = [{"up_at": 0, "fails": 0, "restarts": 0} for _ in range(3)]
      in_service_log = []
      for t in range(0, 120):
          in_service = 0
          for pod in pods:
              started = t >= pod["up_at"]
              ready = started and t not in DB_DOWN
              healthy = started and (ready if liveness_path == "/ready" else True)
              if t % 10 == 0 and started:                     # livenessProbe: periodSeconds 10
                  pod["fails"] = 0 if healthy else pod["fails"] + 1
                  if pod["fails"] == 3:                       # failureThreshold 3: restart
                      pod.update(up_at=t + STARTUP, fails=0, restarts=pod["restarts"] + 1)
              in_service += ready
          in_service_log.append(in_service)
      restarts = sum(p["restarts"] for p in pods)
      back = next(t for t in range(90, 120) if in_service_log[t] == 3)
      print(f"liveness={liveness_path:7} restarts={restarts}  all 3 pods serving again at t={back}s")


  run("/health")   # liveness checks only the process
  run("/ready")    # liveness also checks the database: the outage now restarts every pod
  $ python probe_sim.py
  liveness=/health restarts=0  all 3 pods serving again at t=90s
  liveness=/ready  restarts=6  all 3 pods serving again at t=95s

  # Not run in the sandbox that checked this lesson (it has no cluster). On a real or kind cluster:
  #   kubectl apply --dry-run=server -f k8s/      the API server validates, nothing is created
  #   kubectl apply -f k8s/
  #   kubectl rollout status deployment/visits    waits until all 3 new pods are ready
  #   kubectl get endpoints visits                only ready pods are listed
  #   kubectl rollout undo deployment/visits      back to the previous ReplicaSet
guided_exercise: >
  Run the checker on the four manifests, then make these changes one at a time and predict the result
  before you run it - change `targetPort: http` in the Service to `targetPort: web` (valid to the schema, but
  no container port has that name, so a cluster would send traffic nowhere; add a rule that catches it), and
  change `replicas: 3` to the string `"3"` (the schema rejects it). In probe_sim.py set `STARTUP = 40` and
  explain, by listing the probe times, why the /ready case now shows 3 restarts instead of 6. Then make the
  outage `range(20, 25)` (and start the recovery search at 25) and show that a short blip causes no restarts
  in either case, because three failures 10 seconds apart are needed.
independent_exercise: >
  Extend check_manifests.py with three rules and a test for each with pytest - every Deployment has at
  least 2 replicas and `maxUnavailable: 0`; every container sets `allowPrivilegeEscalation: false`; and every
  Service `targetPort` given as a name matches a named container port in a Deployment whose pod labels match
  the Service selector. Run the rules over a folder that contains a correct and a broken copy of each file.
quiz:
  - id: q.devadv.1
    stem: A pod's readiness probe starts failing while its liveness probe keeps passing. What does Kubernetes do?
    options: ["Restarts the container straight away", "Rolls the Deployment back to the previous version", "Removes the pod from the Service's endpoints but keeps it running, and adds it back when the probe passes", "Deletes the pod and schedules a new one on another node"]
    answer: 2
    explanation: Readiness controls traffic only. Restarting is what a failed liveness probe does.
  - id: q.devadv.2
    stem: A team's liveness probe calls /ready, which checks the database. The database is unreachable for five minutes. What happens to the web pods?
    options: ["Every pod fails liveness and is restarted, again and again, so recovery is slower and logs show crash loops unrelated to the real cause", "Nothing, because liveness probes ignore HTTP 503", "Only one pod is restarted, because Kubernetes protects the others", "The pods keep serving traffic normally"]
    answer: 0
    explanation: The restart cannot fix the database, so it only adds start-up time and noise. Liveness should check the process itself; readiness should check dependencies.
  - id: q.devadv.3
    stem: "A container has `requests: {cpu: 100m, memory: 128Mi}` and `limits: {cpu: 500m, memory: 256Mi}`. It tries to use 2 CPUs and 400 MiB. What happens?"
    options: ["Both are allowed, because limits are only advice", "It is throttled to half a CPU, and when it goes past 256 MiB it is killed (OOMKilled) and restarted", "It is killed for the CPU and throttled for the memory", "The scheduler moves it to a bigger node"]
    answer: 1
    explanation: CPU is compressible, so going over the limit means waiting; memory is not, so going over the limit ends the process.
  - id: q.devadv.4
    stem: "Why use `maxSurge: 1` and `maxUnavailable: 0` for a 3-replica web Deployment?"
    options: ["It makes the rollout skip readiness checks", "It runs the old and new versions on different nodes", "It deletes all old pods first so the new version starts cleanly", "The rollout adds one new pod, waits until it is ready, then removes one old pod, so capacity never drops below 3 ready pods"]
    answer: 3
    explanation: The price is room in the cluster for one extra pod during the rollout.
assignment: >
  Write manifests for your bookmarks API and its worker - a Deployment and Service for the API, a
  Deployment without a Service for the worker, one ConfigMap, and a Secret created by a command instead of
  a file in the repository. Give each container probes, requests and a memory limit, add the checker to your
  CI workflow, and explain in the README why the worker has no readiness probe.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Desired state and controllers

You never start a container on Kubernetes directly. You send objects that describe what you want, and
controllers work to make it true. A Deployment says "three copies of this pod template"; it creates a
ReplicaSet for each version of the template, and the ReplicaSet keeps that many pods alive, replacing any
that die or whose node disappears. A Service gives the pods one stable name and address and sends traffic
only to pods that are ready. ConfigMaps hold plain settings and Secrets hold sensitive ones; both reach the
container as environment variables or files. A Secret is only base64-encoded, not encrypted, so the real
values come from a secret store or a command, never from a file committed to git. YAML files that hold
several objects separate them with a line of three dashes; one object per file avoids that and diffs well.

## Probes and resources

A startup probe protects slow starters: until it passes, the other probes do not run. A readiness probe
decides traffic: a failing pod is taken out of the Service, which is what you want when its database is
down or it is overloaded. A liveness probe decides restarts, so it must only fail when a restart would help,
such as a deadlocked process. Requests are what the scheduler reserves on a node; limits are a ceiling.
Over the CPU limit a container is slowed (throttled), which shows up as latency; over the memory limit it is
killed. Many teams set a memory limit and a CPU request, and leave out a CPU limit to avoid throttling, at
the cost of less predictable sharing on busy nodes.

## Check before you apply

The schema check in the walkthrough is what tools such as kubeconform do: validate each object against the
API's JSON schemas, with no cluster needed. Strict schemas reject unknown fields, so a misspelt field fails
loudly instead of being dropped. Team rules (no latest tags, probes and limits present, non-root user) are
policy, and in real clusters they are also enforced at admission time by tools such as Kyverno or OPA
Gatekeeper. `kubectl apply --dry-run=server` is the last check: the real API server validates the objects
without creating them. This lesson's checks ran in a sandbox without a cluster; the kubectl commands are
shown for reference and were not run.
