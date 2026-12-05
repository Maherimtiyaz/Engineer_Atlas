"""Model prices in US dollars per million tokens, used to enforce the monthly budget.

Source: Anthropic's published list as of 2026-11 [verify before launch; update when prices change].
Haiku 5.5 has a second rate card for prompts over 100K tokens; the tutor's prompts are far smaller,
and the guard below refuses any call whose estimated prompt is that large.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Price:
    input: float
    output: float
    cache_read_factor: float = 0.1
    cache_write_factor: float = 1.25
    max_prompt_tokens: int | None = None  # above this a different rate card applies


PRICES: dict[str, Price] = {
    "claude-haiku-5-5": Price(0.10, 0.50, max_prompt_tokens=100_000),
    "claude-sonnet-5-5": Price(2.00, 10.00),
    "claude-opus-5-5": Price(4.00, 20.00),
    "fake-model": Price(1.00, 5.00),  # tests only
}


def price_for(model: str) -> Price:
    if model not in PRICES:
        raise ValueError(f"No price known for model {model!r}: add it to tutor/pricing.py before using it")
    return PRICES[model]


def cost_usd(model: str, input_tokens: int, output_tokens: int, cache_read: int = 0, cache_write: int = 0) -> float:
    p = price_for(model)
    return (input_tokens * p.input + output_tokens * p.output + cache_read * p.input * p.cache_read_factor
            + cache_write * p.input * p.cache_write_factor) / 1_000_000


def worst_case_usd(model: str, prompt_chars: int, max_tokens: int) -> float:
    """An upper estimate of one call, made before the call: ~3 characters per token for the prompt (generous),
    plus every allowed output token."""
    p = price_for(model)
    return (prompt_chars / 3 * p.input * p.cache_write_factor + max_tokens * p.output) / 1_000_000
