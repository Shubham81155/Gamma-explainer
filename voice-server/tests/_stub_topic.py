"""Test-only topic with one body ('foo'), no time controls and an attribute_answer that never answers.
Importing this module registers it as topic id 'stub'."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import topics  # noqa: E402
from topics.base import Topic  # noqa: E402

FOO = {"id": "foo", "name": "Foo", "type": "Thing", "summary": "A foo is a test thing.",
       "facts": ["Foo is only used in tests.", "Foo has no moons."], "stats": {}}

STUB = Topic(
    id="stub", title="Stub", data={"title": "Stub", "bodies": [FOO]}, bodies={"foo": FOO}, noun="thing",
    attrs=[("size", ("how big", "size"))], attribute_answer=lambda kind, body: None,
    superlative=lambda t: None, stt_prompt="Stub. Foo.", not_sure="Stub not sure.",
    greeting="Hi from the stub topic.", help_say=["Stub help."], reset_say="Stub reset.", time_controls=False,
)
topics.register(STUB)
