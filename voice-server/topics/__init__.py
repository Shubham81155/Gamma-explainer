"""Topic registry. The voice server picks a topic per request; unknown or missing ids mean the default topic."""
import json
from pathlib import Path

from .base import Topic

DEFAULT_TOPIC_ID = "solar-system"
_REGISTRY = {}


def register(topic: Topic) -> None:
    _REGISTRY[topic.id] = topic


def get(topic_id=None) -> Topic:
    return (_REGISTRY.get(topic_id) if isinstance(topic_id, str) else None) or _REGISTRY[DEFAULT_TOPIC_ID]


# Planned topics with no scene yet: the landing offers them as "coming soon", and asking for one never navigates. (Empty now; add an id here, plus its NAV and NAMES entries, while a new topic is still being written.)
COMING_SOON = {}
# Everything about which topics exist (names, spoken forms, intro lines, descriptions, bridges) lives in one manifest shared with the web app:
# solar-system/src/data/topics.json. To add a topic, add an entry there, a topic module here, and a builder in the web app.
_MANIFEST = json.loads((Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "topics.json").read_text(encoding="utf-8"))
# Spoken names that mean each topic, for "open the solar system" style requests. Order is the order shown on the landing.
NAV = {t["id"]: tuple(t["navNames"]) for t in _MANIFEST["topics"]}
NAMES = {t["id"]: t["name"] for t in _MANIFEST["topics"]}
# Spoken while the browser transitions to a topic (falls back to "Opening the <name>."), and a one-line description for the language model.
INTROS = {t["id"]: t["intro"] for t in _MANIFEST["topics"]}
DESCRIPTIONS = {t["id"]: t["description"] for t in _MANIFEST["topics"]}
# "The same idea in <to>": a short bridge line per (from, to) pair, said before the transition.
BRIDGES = {(b["from"], b["to"]): b["say"] for b in _MANIFEST["bridges"]}


def intro(topic_id):
    name = display_name(topic_id)
    return INTROS.get(topic_id) or (f"Opening the {name}." if name else "Okay.")


def bridge(src, dst):
    return BRIDGES.get((src, dst))


def topic_of(body_id):
    """Id of the registered topic that owns a body id, or None."""
    for topic in _REGISTRY.values():
        if body_id in topic.bodies:
            return topic.id
    return None


def suggest(visited, current=None):
    """Id of a registered topic not yet seen (and not the open one), else None."""
    for tid in NAV:
        if tid in _REGISTRY and tid not in visited and tid != current:
            return tid
    return None


def registered_ids() -> list:
    return list(_REGISTRY)


def display_name(topic_id):
    topic = _REGISTRY.get(topic_id) if isinstance(topic_id, str) else None
    return NAMES.get(topic_id) or COMING_SOON.get(topic_id) or (topic.title if topic else None)


def all_topics() -> list:
    return list(_REGISTRY.values())


def find_body(body_id):
    """Look a body id up across every registered topic (used for remembered ids that may belong to another topic)."""
    for topic in _REGISTRY.values():
        if body_id in topic.bodies:
            return topic.bodies[body_id]
    return None


from .solar_system import TOPIC as _SOLAR  # noqa: E402  (registers the default topic)
register(_SOLAR)
from .cpu import TOPIC as _CPU  # noqa: E402
register(_CPU)
