"""Provider-independent model adapter (AI_TUTOR_DESIGN.md §4).

The tutor talks to `ModelAdapter.create`; provider details stay inside each implementation. Blocks are kept as
plain dicts so a turn's tool loop can send the model's own content (thinking blocks included) back unchanged.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read: int = 0
    cache_write: int = 0


@dataclass
class ToolCall:
    id: str
    name: str
    input: dict[str, Any]


@dataclass
class ModelResult:
    blocks: list[dict[str, Any]]
    stop_reason: str
    usage: Usage
    model: str
    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)


class ModelAdapter(Protocol):
    model: str

    def create(self, *, system: str, messages: list[dict], tools: list[dict], max_tokens: int, effort: str,
               allow_tools: bool) -> ModelResult: ...


class ModelUnavailable(Exception):
    """The provider could not answer (network, overload, auth). The message is safe to show."""


class AnthropicAdapter:
    def __init__(self, model: str, client: Any = None):
        import anthropic

        self._anthropic = anthropic
        self.model = model
        # Credentials come from the environment (ANTHROPIC_API_KEY); never from the browser.
        self.client = client or anthropic.Anthropic(max_retries=2, timeout=60.0)

    def create(self, *, system, messages, tools, max_tokens, effort, allow_tools) -> ModelResult:
        a = self._anthropic
        try:
            resp = self.client.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                messages=messages,
                tools=tools,
                tool_choice={"type": "auto"} if allow_tools else {"type": "none"},
                output_config={"effort": effort},
            )
        except a.AuthenticationError as exc:
            raise ModelUnavailable("The tutor's model key is missing or invalid.") from exc
        except a.RateLimitError as exc:
            raise ModelUnavailable("The model provider is rate-limiting requests. Try again in a minute.") from exc
        except a.APIStatusError as exc:
            raise ModelUnavailable(f"The model provider returned an error ({exc.status_code}).") from exc
        except a.APIConnectionError as exc:
            raise ModelUnavailable("Could not reach the model provider.") from exc
        blocks = [b.to_dict(mode="json", exclude_none=True) for b in resp.content]
        u = resp.usage
        return ModelResult(
            blocks=blocks,
            stop_reason=resp.stop_reason or "end_turn",
            usage=Usage(u.input_tokens, u.output_tokens, u.cache_read_input_tokens or 0,
                        u.cache_creation_input_tokens or 0),
            model=resp.model,
            text="".join(b.text for b in resp.content if b.type == "text"),
            tool_calls=[ToolCall(b.id, b.name, dict(b.input)) for b in resp.content if b.type == "tool_use"],
        )


Script = Callable[[dict[str, Any]], dict[str, Any]]


def default_answer(req: dict[str, Any]) -> dict[str, Any]:
    """When no script is given (LAB_TUTOR_PROVIDER=fake, used by the browser tests): a fixed reply that names the
    mode and cites the lesson or problem in the request, so the app's rendering can be checked end to end."""
    import re

    first = req["messages"][0]["content"]
    mode = re.search(r"Mode: ([a-z]+)(, hint level \d)?", first)
    cited = re.search(r"\[\[([^\]]+)\]\]", first)
    ref = cited.group(1) if cited else "lesson.cs.dbms.acid"
    label = (mode.group(1) + (mode.group(2) or "")) if mode else "chat"
    return {"text": f"Test tutor answer ({label}). Start with [[{ref}]].\n```python\nprint('example')\n```"}


class FakeAdapter:
    """A scripted model for tests. Each step receives the request and returns either
    {"text": "..."} or {"tool": name, "input": {...}} (optionally with "usage": (in, out)).
    Every request is recorded in `calls` so tests can inspect exactly what would have been sent."""

    model = "fake-model"

    def __init__(self, steps: list[Script | dict] | None = None):
        self.steps = list(steps or [])
        self.calls: list[dict[str, Any]] = []

    def create(self, *, system, messages, tools, max_tokens, effort, allow_tools) -> ModelResult:
        req = {"system": system, "messages": messages, "tools": tools, "max_tokens": max_tokens, "effort": effort,
               "allow_tools": allow_tools}
        self.calls.append(req)
        step = self.steps.pop(0) if self.steps else default_answer(req)
        out = step(req) if callable(step) else step
        usage = Usage(*out.get("usage", (1000, 200)))
        if "tool" in out and allow_tools:
            call = ToolCall(f"toolu_{len(self.calls)}", out["tool"], out.get("input", {}))
            return ModelResult([{"type": "tool_use", "id": call.id, "name": call.name, "input": call.input}],
                               "tool_use", usage, self.model, "", [call])
        if out.get("refusal"):
            return ModelResult([], "refusal", usage, self.model)
        text = out.get("text", "")
        return ModelResult([{"type": "text", "text": text}], "end_turn", usage, self.model, text)
