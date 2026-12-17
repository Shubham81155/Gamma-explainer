"""Test-only topic with one body ('foo'), no time controls and an attribute_answer that never answers.
Importing this module registers it as topic id 'stub'."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import topics  # noqa: E402
from topics.base import Topic  # noqa: E402

FOO = {"id": "foo", "name": "Foo", "type": "Thing", "summary": "A foo is a test thing.",
       "facts": ["Foo is only used in tests.", "Foo has no moons."], "stats": {}}

FOO_BAR = {"id": "foo-bar", "name": "Foo Bar", "type": "Thing", "aliases": ["fubar"], "summary": "A foo bar is a longer test thing.",
           "facts": ["Foo bar is also only used in tests.", "Foo bar has two names."], "stats": {}}

STUB = Topic(
    id="stub", title="Stub", data={"title": "Stub", "bodies": [FOO, FOO_BAR]}, bodies={"foo": FOO, "foo-bar": FOO_BAR}, noun="thing",
    attrs=[("size", ("how big", "size"))], attribute_answer=lambda kind, body: None,
    superlative=lambda t: None, stt_prompt="Stub. Foo.", not_sure="Stub not sure.",
    greeting="Hi from the stub topic.", help_say=["Stub help."], reset_say="Stub reset.", time_controls=False,
    reset_phrases=("whole stub",), help_phrases=("what things",), filler=frozenset({"thing", "things"}),
)
topics.register(STUB)
