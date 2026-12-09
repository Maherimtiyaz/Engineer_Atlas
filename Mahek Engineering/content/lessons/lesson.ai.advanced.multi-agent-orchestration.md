---
id: lesson.ai.advanced.multi-agent-orchestration
title: Multi-agent and long-running agents - planners, handoffs and checkpoints
type: text
track: ai-engineering
topics: [Multi-agent systems, AI agents, LangGraph]
est_min: 65
objectives:
  - Split a job into a planner and workers that run tasks from a dependency graph, with handoffs between workers.
  - Save the whole run state as an atomic checkpoint after every step, and resume after a crash without redoing finished work.
  - Separate transient from permanent errors, retry only the first, and stop tasks that depend on a failure.
  - Bound a run with step, attempt, handoff-depth and task-count limits, and explain which failure each limit stops.
prerequisites: [lesson.ai.agents.agent-loop, lesson.ai.evals.logging-and-tracing]
real_world: >
  Research assistants, coding agents and back-office automations run for minutes or hours and make dozens of
  model calls. Over that time something always goes wrong: the API is overloaded, the process is redeployed,
  a worker keeps passing the job to another worker, or one sub-task fails and the rest no longer make sense.
  The model's intelligence rarely decides whether such a system works in production. The orchestration
  around it does: saved state, limits, and clear rules about what is retried and what is given up.
visual: |
  goal ──► planner (1 model call) ──► tasks: r1  r2  w1 (needs r1, r2)
                                              │
       ┌──────────────── orchestrator loop ───┴──────────────────────────────┐
       │ pick a ready task ─► worker(role) ─► ok ──────────► done           │
       │                                  ├─ handoff ─────► new task r2.h  │
       │                                  ├─ transient ───► retry (≤ 3)    │
       │                                  └─ permanent ───► failed         │
       │ save checkpoint (tmp file + os.replace) after EVERY step          │
       └── limits: steps ≤ 20 · attempts ≤ 3 · handoff depth ≤ 2 · tasks ≤ 10
  crash ──► restart ──► load checkpoint ──► continue from the first unfinished task
visual_alt: >
  A goal goes to a planner, which makes one model call and returns tasks r1, r2 and w1, where w1 needs r1 and
  r2. An orchestrator loop picks a ready task and gives it to a worker for its role. A success marks it done,
  a handoff creates a new task, a transient error is retried up to three times, and a permanent error marks
  it failed. After every step the state is saved atomically. The loop is bounded by limits on steps, attempts,
  handoff depth and task count. After a crash, a restart loads the checkpoint and continues from the first
  unfinished task.
visual_caption: The model chooses what to do; the orchestrator owns state, retries and limits.
references:
  - {resource: yt-campusx-langgraph, role: primary, note: "Agentic AI with LangGraph; watch its multi-agent and persistence videos and map each idea to the plain Python here."}
  - {resource: langchain-academy, role: secondary, note: "The free LangGraph course covers state, checkpointers and human-in-the-loop, the framework version of this lesson."}
  - {resource: owasp-llm-top-10, role: deep, note: "Read the Excessive Agency and Unbounded Consumption entries; limits and narrow workers are the defence."}
walkthrough: |
  # orchestrator.py    standard library only
  import json
  import os
  from dataclasses import asdict, dataclass, field
  from pathlib import Path


  class TransientError(Exception):
      """Worth retrying: overloaded, timeout, rate limit."""


  class PermanentError(Exception):
      """Not worth retrying: bad input, refusal, a tool that does not exist."""


  class BudgetExceeded(Exception):
      pass


  @dataclass
  class Task:
      id: str
      role: str                          # which worker runs it: "research" or "write"
      input: str
      depends_on: list[str] = field(default_factory=list)
      depth: int = 0                     # how many handoffs led to this task
      status: str = "pending"            # pending -> done | failed
      attempts: int = 0
      result: str | None = None
      error: str | None = None


  @dataclass
  class RunState:
      run_id: str
      goal: str
      tasks: list[Task] = field(default_factory=list)
      steps: int = 0
      log: list[str] = field(default_factory=list)


  # ========== checkpoints: the run survives a crash ==========
  def save(state: RunState, path: Path) -> None:
      tmp = path.with_suffix(".tmp")
      tmp.write_text(json.dumps(asdict(state), indent=1))
      os.replace(tmp, path)              # atomic: a crash mid-write never leaves half a file


  def load(path: Path) -> RunState:
      raw = json.loads(path.read_text())
      raw["tasks"] = [Task(**t) for t in raw["tasks"]]
      return RunState(**raw)


  # ========== the orchestrator ==========
  @dataclass
  class Limits:
      max_steps: int = 20                # total worker calls in one run
      max_attempts: int = 3              # per task, for transient errors
      max_depth: int = 2                 # handoff chain length
      max_tasks: int = 10                # the planner and handoffs cannot grow the run forever


  def ready(state: RunState) -> Task | None:
      done = {t.id for t in state.tasks if t.status == "done"}
      for t in state.tasks:
          if t.status == "pending" and set(t.depends_on) <= done:
              return t
      return None


  def blocked(state: RunState) -> list[Task]:
      failed = {t.id for t in state.tasks if t.status == "failed"}
      return [t for t in state.tasks if t.status == "pending" and set(t.depends_on) & failed]


  def run(model, goal: str, ckpt: Path, limits: Limits = Limits(), crash_at_step: int | None = None) -> RunState:
      if ckpt.exists():
          state = load(ckpt)
          state.log.append(f"resumed at step {state.steps}")
      else:
          state = RunState(run_id=ckpt.stem, goal=goal)
          state.tasks = [Task(**t) for t in model.plan(goal)]   # the planner decides the work once
          state.log.append(f"planned {[t.id for t in state.tasks]}")
          save(state, ckpt)

      while (task := ready(state)) is not None:
          if state.steps >= limits.max_steps:
              raise BudgetExceeded(f"{state.steps} steps used; state kept in {ckpt}")
          if crash_at_step is not None and state.steps == crash_at_step:
              raise KeyboardInterrupt("simulated crash")          # the process dies here
          state.steps += 1
          task.attempts += 1
          inputs = {d: next(t.result for t in state.tasks if t.id == d) for d in task.depends_on}
          try:
              out = model.work(task.role, task.input, inputs)
          except TransientError as e:
              if task.attempts >= limits.max_attempts:
                  task.status, task.error = "failed", f"gave up after {task.attempts} attempts: {e}"
              state.log.append(f"{task.id} attempt {task.attempts}: {e}")
          except PermanentError as e:
              task.status, task.error = "failed", str(e)              # retrying will not help
              state.log.append(f"{task.id} failed: {e}")
          else:
              if "handoff" in out:                                    # the worker passes the job on
                  h = out["handoff"]
                  if task.depth + 1 > limits.max_depth or len(state.tasks) >= limits.max_tasks:
                      task.status, task.error = "failed", "handoff refused: limit reached"
                      state.log.append(f"{task.id} handoff refused")
                  else:
                      new = Task(id=f"{task.id}.h", role=h["role"], input=h["input"], depth=task.depth + 1)
                      state.tasks.append(new)
                      task.status, task.result = "done", f"handed off to {new.id}"
                      for t in state.tasks:                           # whoever waited on task now waits on new
                          if task.id in t.depends_on:
                              t.depends_on = [new.id if d == task.id else d for d in t.depends_on]
                      state.log.append(f"{task.id} -> handoff {new.id} ({h['role']})")
              else:
                  task.status, task.result = "done", out["text"]
                  state.log.append(f"{task.id} done")
          save(state, ckpt)                                           # checkpoint after every step

      for t in blocked(state):
          t.status, t.error = "failed", "a dependency failed"
          state.log.append(f"{t.id} skipped: a dependency failed")
      save(state, ckpt)
      return state


  # fake_model.py    a deterministic stand-in for the planner and worker models
  from orchestrator import PermanentError, TransientError

  NOTES = {
      "connection pool": "The pool holds 20 connections per worker; ERR_POOL_TIMEOUT after 5 s busy.",
      "rollback": "Run the rollback job with the previous image tag; about four minutes per region.",
  }


  class FakeModel:
      def __init__(self, flaky: dict[str, int] | None = None, broken: set[str] | None = None):
          self.flaky = dict(flaky or {})        # task input -> how many times to fail first
          self.broken = broken or set()         # task inputs that always fail permanently
          self.calls: list[tuple[str, str]] = []

      def plan(self, goal: str) -> list[dict]:
          # A real planner is a model call that returns JSON checked against a schema.
          return [
              {"id": "r1", "role": "research", "input": "connection pool"},
              {"id": "r2", "role": "research", "input": "deploy undo"},
              {"id": "w1", "role": "write", "input": goal, "depends_on": ["r1", "r2"]},
          ]

      def work(self, role: str, task_input: str, inputs: dict[str, str]) -> dict:
          self.calls.append((role, task_input))
          if task_input in self.broken:
              raise PermanentError(f"cannot research {task_input!r}")
          if self.flaky.get(task_input, 0) > 0:
              self.flaky[task_input] -= 1
              raise TransientError("overloaded (529)")
          if role == "research":
              if task_input in NOTES:
                  return {"text": NOTES[task_input]}
              # Not found: hand off to a narrower search with the corpus's own word.
              narrower = "rollback" if "undo" in task_input else task_input
              return {"handoff": {"role": "research", "input": narrower}}
          if role == "write":
              return {"text": " / ".join(inputs[k] for k in sorted(inputs))}
          raise PermanentError(f"unknown role {role!r}")


  # demo.py    python demo.py
  import tempfile
  from pathlib import Path

  from fake_model import FakeModel
  from orchestrator import BudgetExceeded, Limits, load, run

  GOAL = "Write a short incident note on pool timeouts and how to roll back"
  tmp = Path(tempfile.mkdtemp())

  print("1) flaky model: r1 fails twice, then works")
  state = run(FakeModel(flaky={"connection pool": 2}), GOAL, tmp / "run1.json")
  for line in state.log:
      print("   " + line)
  print("   answer:", state.tasks[2].result[:60], "...")

  print("\n2) crash after 2 steps, then resume from the checkpoint")
  model = FakeModel()
  try:
      run(model, GOAL, tmp / "run2.json", crash_at_step=2)
  except KeyboardInterrupt:
      print("   crashed; checkpoint says steps =", load(tmp / "run2.json").steps)
  state = run(model, GOAL, tmp / "run2.json")
  print("   worker calls across both runs:", [inp[:15] for _, inp in model.calls])
  print("   last log lines:", state.log[-3:])

  print("\n3) permanent error in r1")
  state = run(FakeModel(broken={"connection pool"}), GOAL, tmp / "run3.json")
  for t in state.tasks:
      print(f"   {t.id:5} {t.status:7} {t.error or ''}".rstrip())


  class Bouncer(FakeModel):
      def work(self, role, task_input, inputs):          # always passes the job on
          self.calls.append((role, task_input))
          return {"handoff": {"role": "research", "input": task_input}}


  print("\n4) a worker that only ever hands off")
  bouncer = Bouncer()
  state = run(bouncer, GOAL, tmp / "run4.json")
  print("   worker calls:", len(bouncer.calls), "| tasks:", [t.id for t in state.tasks])
  print("  ", state.log[-2:])

  print("\n5) a step budget smaller than the work")
  try:
      run(FakeModel(flaky={"connection pool": 2}), GOAL, tmp / "run5.json", Limits(max_steps=3))
  except BudgetExceeded as e:
      print("  ", e.args[0].split(";")[0])

  # 1) flaky model: r1 fails twice, then works
  #    planned ['r1', 'r2', 'w1']
  #    r1 attempt 1: overloaded (529)
  #    r1 attempt 2: overloaded (529)
  #    r1 done
  #    r2 -> handoff r2.h (research)
  #    r2.h done
  #    w1 done
  #    answer: The pool holds 20 connections per worker; ERR_POOL_TIMEOUT a ...
  #
  # 2) crash after 2 steps, then resume from the checkpoint
  #    crashed; checkpoint says steps = 2
  #    worker calls across both runs: ['connection pool', 'deploy undo', 'rollback', 'Write a short i']
  #    last log lines: ['resumed at step 2', 'r2.h done', 'w1 done']
  #
  # 3) permanent error in r1
  #    r1    failed  cannot research 'connection pool'
  #    r2    done
  #    w1    failed  a dependency failed
  #    r2.h  done
  #
  # 4) a worker that only ever hands off
  #    worker calls: 6 | tasks: ['r1', 'r2', 'w1', 'r1.h', 'r2.h', 'r1.h.h', 'r2.h.h']
  #    ['r2.h.h handoff refused', 'w1 skipped: a dependency failed']
  #
  # 5) a step budget smaller than the work
  #    3 steps used
guided_exercise: >
  Run `python demo.py` and match each block of output to the code path that produced it. Then break it on
  purpose, one change at a time. (1) Replace the `save(state, ckpt)` inside the loop with `pass` and run
  again: block 2 now says the checkpoint has `steps = 0`, and the worker calls show `connection pool` and
  `deploy undo` twice, because the resumed run started again from the plan. (2) Put it back and run block 1
  with `Limits(max_attempts=2)`: r1 fails with "gave up after 2 attempts" and w1 is skipped because a
  dependency failed. (3) Run block 4 with `Limits(max_depth=5)`: the task limit of 10 stops it instead, after
  9 worker calls. Explain in one sentence why both limits are needed.
independent_exercise: >
  Make the orchestrator production-ready in three ways and add a pytest test for each. (a) Wait before a
  retry with exponential backoff and jitter, injecting the sleep function so tests do not sleep. (b) Add a
  `fail_fast` option that marks every pending task failed as soon as any task fails permanently, so no money
  is spent on work that will be thrown away (check that r2 is never called in block 3). (c) Pass
  `idempotency_key = f"{run_id}:{task.id}:{task.attempts}"` to the worker and have a fake worker with side
  effects record keys, then show that a crash between the worker call and the checkpoint repeats the call with
  the same task id, so the side effect must be safe to repeat.
quiz:
  - id: q.aieadv.5
    stem: "Why does `save` write to a temporary file and then call `os.replace` instead of writing the checkpoint file directly?"
    options: ["It is faster", "JSON cannot be written in place", "It compresses the file", "os.replace swaps the file in one step, so a crash mid-write leaves the old complete checkpoint, never half a JSON file"]
    answer: 3
    explanation: "A torn checkpoint is worse than an old one, because the run cannot resume at all."
  - id: q.aieadv.6
    stem: "A worker gets HTTP 529 (overloaded) on one call and a refusal on another. How should the orchestrator treat them?"
    options: ["Retry the 529 with a limit (it is transient); mark the refused task failed (retrying the same input will not change the answer)", "Retry both until they work", "Fail the whole run on either", "Ignore both and mark the tasks done"]
    answer: 0
    explanation: "Only transient errors deserve retries. Retrying a permanent error just spends money to get the same failure."
  - id: q.aieadv.7
    stem: "Two workers keep handing the same task to each other. Which limit stops this most directly?"
    options: ["max_attempts", "The model's max_tokens", "A handoff depth limit (with a cap on total tasks as a backstop)", "The checkpoint interval"]
    answer: 2
    explanation: "Each handoff creates a deeper task, so a depth limit cuts the chain; the task cap stops any other way of growing the run."
  - id: q.aieadv.8
    stem: "The process crashes after a worker sent an email but before the checkpoint was saved. What happens on resume, and what protects you?"
    options: ["Nothing; the checkpoint knows the email was sent", "The task runs again (at-least-once), so the email step must be idempotent, for example keyed by run id and task id", "The orchestrator rolls the email back", "The planner is called again and skips it"]
    answer: 1
    explanation: "Checkpoints after a step give at-least-once execution. Side effects need an idempotency key or a check before acting."
assignment: >
  Turn the agent from the agents stage into a planner plus two workers on top of this orchestrator, using
  your real model client behind the same `plan` and `work` interface. Keep the fake model for tests, log a
  trace id and the task id on every model call, and write a short runbook: how to resume a run, how to tell
  a stuck run from a slow one, and which limits you chose and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Planner, workers and handoffs

One model call that tries to do everything gets worse as the job grows. A planner turns the goal into a
small list of tasks with dependencies, and each worker has a narrow role, its own prompt and only the tools
that role needs. A handoff is a worker saying "this belongs to someone else" by returning a new task instead
of an answer. Keep the plan as data (a list of task records checked against a schema), not as free text, so
code decides what runs next and you can test it with a deterministic fake model, as here.

## State, checkpoints and recovery

A long-running agent must assume it will be killed. Store everything needed to continue, task statuses,
results, attempt counts and the log, in one state object, and save it atomically after every step. Resuming
then means loading the file and picking the next ready task. Saving after a step gives at-least-once
execution: a crash between a worker call and the save repeats that call, so any side effect needs an
idempotency key. Frameworks such as LangGraph provide the same thing as a checkpointer behind a graph API.

## Limits and errors

Every unbounded quantity is a way to burn money: total steps, retries per task, handoff depth and the number
of tasks. Give each one a limit and a clear error that keeps the saved state for a human to inspect. Retry
only transient errors (overload, timeouts, rate limits) and only with backoff; fail permanent ones at once,
and stop dependent tasks instead of running them on missing inputs. Multi-agent designs multiply calls and
failure points, so use them only when one agent loop with good tools has been measured and found lacking.
