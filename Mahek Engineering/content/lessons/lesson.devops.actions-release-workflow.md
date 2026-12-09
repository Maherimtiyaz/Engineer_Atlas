---
id: lesson.devops.actions-release-workflow
title: A release workflow with tags, images and GitHub Releases
type: text
track: devops
topics: [CI/CD, GitHub Actions]
est_min: 55
objectives:
  - Start a release from a version tag such as `v1.4.0`, and check in Python that the tag matches the version in `pyproject.toml`.
  - Build and push a versioned Docker image to GitHub Container Registry with the built-in `GITHUB_TOKEN` and the smallest permissions each job needs.
  - Create a GitHub Release with generated notes, and explain how versioned images make a rollback a redeploy of an older tag.
prerequisites: [lesson.devops.actions-cache-secrets-environments, lesson.devops.docker-images-multistage]
real_world: >
  A release should be boring: someone pushes a tag, and a few minutes later there is a tested, versioned
  image in a registry and a release page listing what changed. When releases are manual, people forget a
  step, ship an untested image or overwrite the image that production is running. An automated, tag-driven
  workflow with approvals and narrow permissions is how most teams ship services, and it makes rolling back
  as easy as deploying the previous version.
visual: |
  git tag -a v1.4.0 && git push origin v1.4.0
        │  on: push: tags: ["v*.*.*"]
        ▼
  verify          tag == pyproject version?  tests in the image's test stage
        │ needs
        ▼
  publish-image   environment: production (approval)   permissions: packages: write
                  ghcr.io/OWNER/REPO:1.4.0  and  :1.4     (never overwrite 1.4.0)
        │ needs
        ▼
  github-release  permissions: contents: write   gh release create v1.4.0 --generate-notes

  rollback = deploy ghcr.io/OWNER/REPO:1.3.2 again
visual_alt: >
  Pushing the tag v1.4.0 starts the workflow. The verify job checks that the tag matches the version in
  pyproject.toml and runs the tests in the image's test stage. The publish-image job waits for approval in
  the production environment, then pushes the image tagged 1.4.0 and 1.4 to GitHub Container Registry,
  with permission to write packages only. The github-release job, with permission to write contents only,
  creates the release with generated notes. Rolling back means deploying an older image tag.
visual_caption: One tag, three jobs, each with only the permissions it needs.
references:
  - {resource: github-actions-docs, role: primary, note: "Read the pages on publishing Docker images, on the GITHUB_TOKEN and its permissions, and on events for tags."}
  - {resource: pro-git, role: secondary, note: "Read the section on tagging in the Git Basics chapter for annotated tags."}
  - {resource: docker-learn, role: optional, note: "Background on registries and image tags."}
walkthrough: |
  # A scratch git repository with the visits app from the Docker lessons (app/, tests/, Dockerfile, ...).
  # Lines starting with $ are typed; the rest is output.
  # file: pyproject.toml
  [project]
  name = "visits"
  version = "1.4.0"
  requires-python = ">=3.12"

  # file: scripts/check_version.py
  # Usage: python scripts/check_version.py v1.4.0
  import re
  import sys
  import tomllib

  tag = sys.argv[1]
  match = re.fullmatch(r"v(\d+\.\d+\.\d+)", tag)
  if not match:
      sys.exit(f"error: tag {tag!r} is not of the form vMAJOR.MINOR.PATCH")
  with open("pyproject.toml", "rb") as f:
      version = tomllib.load(f)["project"]["version"]
  if match.group(1) != version:
      sys.exit(f"error: tag {tag} does not match version {version} in pyproject.toml")
  print(f"ok: tag {tag} matches version {version}")

  # file: .github/workflows/release.yml
  name: Release

  on:
    push:
      tags: ["v*.*.*"]

  permissions:
    contents: read

  jobs:
    verify:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v6
        - uses: actions/setup-python@v6
          with:
            python-version: "3.13"
        - name: The tag must match pyproject.toml
          run: python scripts/check_version.py "$GITHUB_REF_NAME"
        - name: Lint and tests in the image's test stage
          run: docker build --target test .

    publish-image:
      needs: verify
      runs-on: ubuntu-latest
      environment: production
      permissions:
        contents: read
        packages: write
      steps:
        - uses: actions/checkout@v6
        - uses: docker/setup-buildx-action@v4
        - uses: docker/login-action@v4
          with:
            registry: ghcr.io
            username: ${{ github.actor }}
            password: ${{ secrets.GITHUB_TOKEN }}
        - id: meta
          uses: docker/metadata-action@v6
          with:
            images: ghcr.io/${{ github.repository }}
            tags: |
              type=semver,pattern={{version}}
              type=semver,pattern={{major}}.{{minor}}
        - uses: docker/build-push-action@v7
          with:
            context: .
            push: true
            tags: ${{ steps.meta.outputs.tags }}
            labels: ${{ steps.meta.outputs.labels }}

    github-release:
      needs: publish-image
      runs-on: ubuntu-latest
      permissions:
        contents: write
      steps:
        - uses: actions/checkout@v6
        - name: Create the release with generated notes
          env:
            GH_TOKEN: ${{ github.token }}
          run: gh release create "$GITHUB_REF_NAME" --title "$GITHUB_REF_NAME" --generate-notes --verify-tag

  $ git init -q
  $ actionlint
  $ echo $?
  0
  $ git add . && git commit -qm "visits 1.4.0"
  $ git tag -a v1.4.0 -m "visits 1.4.0"
  $ git describe --tags
  v1.4.0
  # The same check the verify job runs, where GITHUB_REF_NAME is the tag's name:
  $ GITHUB_REF_NAME=$(git describe --tags) && python3 scripts/check_version.py "$GITHUB_REF_NAME"
  ok: tag v1.4.0 matches version 1.4.0
  $ python3 scripts/check_version.py v1.5.0; echo "exit code $?"
  error: tag v1.5.0 does not match version 1.4.0 in pyproject.toml
  exit code 1
  $ python3 scripts/check_version.py 1.4; echo "exit code $?"
  error: tag '1.4' is not of the form vMAJOR.MINOR.PATCH
  exit code 1
  # The image tags the metadata step would produce for v1.4.0, as plain docker commands:
  $ docker build -q -t ghcr.io/example/visits:1.4.0 -t ghcr.io/example/visits:1.4 . > /dev/null
  $ docker image ls ghcr.io/example/visits --format '{{.Repository}}:{{.Tag}}'
  ghcr.io/example/visits:1.4
  ghcr.io/example/visits:1.4.0
  # On GitHub you would now run `git push origin main v1.4.0`; the push of the tag starts the workflow.
guided_exercise: >
  Set up the scratch repository with the visits app, `pyproject.toml`, the script and the workflow, and get
  actionlint clean. Then make the release go wrong locally in the ways the verify job is there to catch: bump
  `version` to `1.5.0` without a new tag, and tag `v1.5` without the patch number; run `check_version.py`
  each time and read the message. If you have a GitHub repository, create a `production` environment with
  yourself as reviewer, push the workflow and a tag, approve the deployment, and find the image under your
  profile's Packages and the release under Releases. Check the permissions the jobs asked for in the
  "Set up job" section of each log.
independent_exercise: >
  Add a `pre-release` path: tags such as `v1.5.0-rc.1` should run the same workflow but create the release
  with `--prerelease` and must not move the `1.5` image tag. Extend `check_version.py` to accept an optional
  `-rc.N` suffix (and test it with at least five tags, valid and invalid, using pytest's `parametrize`), and
  change the workflow with `if:` conditions on `contains(github.ref_name, '-rc.')`. Check it with
  actionlint, and write down which job each kind of tag runs.
quiz:
  - id: q.devcicd.9
    stem: Why does the workflow tag the image with the exact version `1.4.0` instead of only `latest`?
    options: ["An exact, never-reused tag says exactly what is running, and rolling back means deploying an older tag such as 1.3.2", "latest is not allowed on ghcr.io", "Exact tags build faster", "Docker requires three numbers"]
    answer: 0
    explanation: A moving tag like latest changes under you. Immutable version tags make deploys and rollbacks repeatable.
  - id: q.devcicd.10
    stem: "The workflow sets `permissions: contents: read` at the top, and `packages: write` only in publish-image. What is the benefit?"
    options: ["Jobs run faster", "It is required for tags", "It hides the logs", "Each job's GITHUB_TOKEN can do only what that job needs, so a compromised step in another job cannot push images or edit releases"]
    answer: 3
    explanation: Least privilege. The release job gets contents write, the image job packages write, and nothing else gets either.
  - id: q.devcicd.11
    stem: Which event starts the release workflow?
    options: ["Every push to main", "Pushing a tag that matches `v*.*.*`, such as v1.4.0", "Opening a pull request", "Creating a branch called release"]
    answer: 1
    explanation: Tags mark the exact commit being released. Pushing commits to main runs CI but does not release.
  - id: q.devcicd.12
    stem: Someone tags `v1.5.0` but forgot to change `version` in pyproject.toml, which still says 1.4.0. What does the workflow do?
    options: ["Publishes an image called 1.5.0 that reports itself as 1.4.0", "The verify job fails at check_version.py, so the later jobs never run and nothing is published", "It edits pyproject.toml automatically", "It deletes the tag"]
    answer: 1
    explanation: Checking consistency before publishing is cheap, and a failed check before any side effect is easy to fix.
assignment: >
  Add a tag-driven release workflow to your own project: verify (version check and tests), publish a
  versioned image to GitHub Container Registry behind a `production` environment, and create a GitHub Release
  with generated notes. Write a `RELEASING.md` with the exact steps to cut a release, how to roll back to the
  previous image, and why each job has the permissions it has.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Releases start from tags

A tag such as `v1.4.0` names one exact commit. A workflow with `on: push: tags: ["v*.*.*"]` runs only when
such a tag is pushed, and `GITHUB_REF_NAME` holds the tag's name. Use semantic versions: increase the major
number for breaking changes, the minor number for new features and the patch number for fixes. Check in the
first job that the tag agrees with the version the code declares, and run the tests, so a mistake fails the
run before anything is published.

## Images, registries and least privilege

GitHub Container Registry (`ghcr.io`) stores images next to the repository, and the built-in `GITHUB_TOKEN`
can log in to it when the job has `packages: write`. Give the workflow `contents: read` by default and add
write permissions only to the job that needs them. Tag each image with its exact version and never push a
different image under an existing version; a shorter tag such as `1.4` may move to the newest patch.
Putting the publishing job behind a `production` environment adds an approval before anything ships.

## Release notes and rollback

`gh release create TAG --generate-notes` creates a release page whose notes list the pull requests merged
since the previous release; in a workflow it uses `GH_TOKEN` from `github.token`, which needs
`contents: write`. Because every version is its own image, rolling back is deploying the previous version's
tag again, with no rebuild. Practise it before you need it.
