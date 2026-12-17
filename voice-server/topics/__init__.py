"""Topic registry. The voice server picks a topic per request; unknown or missing ids mean the default topic."""
from .base import Topic

DEFAULT_TOPIC_ID = "solar-system"
_REGISTRY = {}


def register(topic: Topic) -> None:
    _REGISTRY[topic.id] = topic


def get(topic_id=None) -> Topic:
    return (_REGISTRY.get(topic_id) if isinstance(topic_id, str) else None) or _REGISTRY[DEFAULT_TOPIC_ID]


# Planned topics with no scene yet: the landing offers them as "coming soon", and asking for one never navigates. (Empty now that
# the human body is built; add an id here, plus its NAV and NAMES entries, while a new topic is still being written.)
COMING_SOON = {}
# Spoken names that mean each topic, for "open the solar system" style requests. Order is the order shown on the landing.
NAV = {"solar-system": ("solar system", "planets"), "human-body": ("human body", "anatomy")}
NAMES = {"solar-system": "Solar System", "human-body": "Human Body"}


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
from .human_body import TOPIC as _BODY  # noqa: E402
register(_SOLAR)
register(_BODY)
