// Topic metadata that needs no Three.js: ids, aliases and the body ids each topic owns, from the shared manifest data/topics.json
// (the voice server reads the same file). Used to turn a URL hash such as #saturn or #solar into (topic, body).
import manifest from '../data/topics.json' with { type: 'json' };

export const TOPIC_META = manifest.topics.map(({ id, aliases, bodyIds }) => ({ id, aliases, bodyIds }));

export function resolveHash(hash, topics = TOPIC_META) {
  const name = String(hash ?? '').replace(/^#/, '').trim().toLowerCase();
  if (!name) return null;
  for (const t of topics) {
    if (t.id === name || t.aliases.includes(name)) return { topicId: t.id, bodyId: null };
  }
  for (const t of topics) {
    if (t.bodyIds.includes(name)) return { topicId: t.id, bodyId: name };
  }
  return null;
}
