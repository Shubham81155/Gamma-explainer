// Topic metadata that needs no Three.js: ids, aliases and the body ids each topic owns.
// Used to turn a URL hash such as #saturn or #solar into (topic, body).
export const TOPIC_META = [
  {
    id: 'solar-system',
    aliases: ['solar'],
    bodyIds: ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'],
  },
  // The body has ~170 part ids that live in human-body.json; only the topic itself is a deep link (#human-body, #body).
  { id: 'human-body', aliases: ['body', 'human'], bodyIds: [] },
];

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
