"""Topic registry. The voice server picks a topic per request; unknown or missing ids mean the default topic."""
from .base import Topic

DEFAULT_TOPIC_ID = "solar-system"
_REGISTRY = {}


def register(topic: Topic) -> None:
    _REGISTRY[topic.id] = topic


def get(topic_id=None) -> Topic:
    return (_REGISTRY.get(topic_id) if isinstance(topic_id, str) else None) or _REGISTRY[DEFAULT_TOPIC_ID]


# Planned topics with no scene yet: the landing offers them as "coming soon", and asking for one never navigates. (Empty now; add an id here, plus its NAV and NAMES entries, while a new topic is still being written.)
COMING_SOON = {}
# Spoken names that mean each topic, for "open the solar system" style requests. Order is the order shown on the landing.
NAV = {"solar-system": ("solar system", "planets"), "cpu": ("cpu", "processor", "computer chip")}
NAMES = {"solar-system": "Solar System", "cpu": "CPU"}
# Spoken while the browser transitions to a topic (falls back to "Opening the <name>."), and a one-line description for the language model.
INTROS = {"solar-system": "Opening the Solar System. Let's go and see the planets.",
          "cpu": "Opening the CPU. Let's look inside a computer."}
DESCRIPTIONS = {"solar-system": "the Sun, the planets and the Moon, their orbits, size and moons",
                "cpu": "the processor chip: cores, cache, buses, and how an instruction runs"}
# "The same idea in <to>": a short bridge line per (from, to) pair, said before the transition.
BRIDGES = {("solar-system", "cpu"): "An orbit's speed is a lot like the CPU clock: both set the rhythm everything else follows. Let's see it in the CPU.",
           ("cpu", "solar-system"): "The CPU clock keeps time like an orbit does: a steady cycle that everything else follows. Let's see the planets.",
           ("home", "cpu"): "Let's look at the CPU.", ("home", "solar-system"): "Let's look at the Solar System."}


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
