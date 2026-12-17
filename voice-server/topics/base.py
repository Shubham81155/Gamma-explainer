"""Topic definition shared by the voice rules. A topic bundles a lesson data file with the topic-specific wording and rules."""
import re
from dataclasses import dataclass, field
from typing import Callable, Optional


def has(t, *phrases):
    """True if any phrase appears in the normalized text t as whole words."""
    return any(re.search(r"\b" + re.escape(p) + r"\b", t) for p in phrases)


@dataclass(frozen=True)
class Topic:
    id: str
    title: str
    data: dict                      # the lesson JSON
    bodies: dict                    # id -> body dict (from data["bodies"])
    noun: str                       # "planet" / "organ", for spoken prompts
    attrs: list                     # [(kind, phrases_tuple)] attribute-question kinds
    attribute_answer: Callable[[str, dict], Optional[str]]
    superlative: Callable[[str], Optional[tuple]]   # normalized text -> (body, sentence) or None
    stt_prompt: str
    not_sure: str
    greeting: str
    help_say: list
    reset_say: str
    time_controls: bool             # whether speed / pause / play actions apply
    # Topic-specific extras on top of the neutral phrase lists in lesson.py:
    reset_phrases: tuple = ()       # extra "show everything" phrases, e.g. ("whole solar system",)
    help_phrases: tuple = ()        # extra "what can you do" phrases, e.g. ("what planets",)
    filler: frozenset = frozenset() # extra words ignored when deciding whether a request is just "tell me about X"
    # Topic-only commands. `rules(t, topic, mentioned, form)` gets the normalized text, the id of the part named in it (or None) and
    # the phrase that matched, and returns None or (actions, say, matched) where actions are (name, args) pairs.
    # `actions` maps an action name to a validator(args) -> cleaned args or None; `intent_hints` extend the language-model prompt.
    rules: Optional[Callable] = None
    actions: dict = field(default_factory=dict)
    intent_hints: tuple = ()
