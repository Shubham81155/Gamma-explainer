"""Topic registry. The voice server picks a topic per request; unknown or missing ids mean the default topic."""
from .base import Topic

DEFAULT_TOPIC_ID = "solar-system"
_REGISTRY = {}


def register(topic: Topic) -> None:
    _REGISTRY[topic.id] = topic


def get(topic_id=None) -> Topic:
    return (_REGISTRY.get(topic_id) if isinstance(topic_id, str) else None) or _REGISTRY[DEFAULT_TOPIC_ID]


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
