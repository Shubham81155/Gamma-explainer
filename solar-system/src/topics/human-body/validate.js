// Data checks for human-body.json. Pure: no Three.js, so node tests and the build can both use it.
export const FORBIDDEN_WORDS = ['diagnos', 'treat', 'cure', 'symptom', 'disease', 'medicine'];
export const SYSTEM_IDS = ['skeletal', 'muscular', 'nervous', 'circulatory', 'respiratory', 'digestive', 'urinary', 'endocrine', 'lymphatic', 'integumentary'];
const MAX_SUMMARY = 160, MAX_FACT = 120;

// Scene radius of a part: about 1 unit per 17.5 cm of its largest dimension (the body is 20 units, about 175 cm), never tiny.
export const radiusOf = (item) => Math.max(0.3, item.sizeCm / 17.5);

// Returns a list of problems (empty when the data is valid). `otherIds` are ids owned by other topics.
export function validateHumanBody(data, otherIds = []) {
  const problems = [];
  const systems = new Set((data.systems ?? []).map((s) => s.id));
  const items = data.bodies ?? [];
  const ids = new Set();
  const paths = new Set((data.paths ?? []).map((p) => p.id));
  const other = new Set(otherIds);
  const word = (text, where) => {
    const t = String(text).toLowerCase();
    for (const w of FORBIDDEN_WORDS) if (t.includes(w)) problems.push(`${where}: forbidden word "${w}"`);
  };

  for (const s of data.systems ?? []) {
    word(s.summary, `system ${s.id}`); (s.facts ?? []).forEach((f) => word(f, `system ${s.id}`));
  }
  for (const p of data.paths ?? []) {
    if (!Array.isArray(p.points) || p.points.length < 3) problems.push(`path ${p.id}: needs at least 3 points`);
    if (!(p.radius > 0)) problems.push(`path ${p.id}: radius must be positive`);
    if (p.reverse !== undefined && typeof p.reverse !== 'boolean') problems.push(`path ${p.id}: reverse must be true or false`);
  }
  for (const it of items) {
    if (ids.has(it.id)) problems.push(`duplicate id ${it.id}`);
    ids.add(it.id);
    if (other.has(it.id)) problems.push(`${it.id}: id also used by the solar system topic`);
    if (!it.systems?.length || !it.systems.every((s) => systems.has(s))) problems.push(`${it.id}: unknown system in ${JSON.stringify(it.systems)}`);
    if ((it.summary ?? '').length > MAX_SUMMARY) problems.push(`${it.id}: summary over ${MAX_SUMMARY} characters`);
    if (!Array.isArray(it.facts) || it.facts.length < 2 || it.facts.length > 3) problems.push(`${it.id}: needs 2 or 3 facts`);
    for (const f of it.facts ?? []) if (f.length > MAX_FACT) problems.push(`${it.id}: fact over ${MAX_FACT} characters`);
    if (!(it.sizeCm > 0)) problems.push(`${it.id}: sizeCm must be positive`);
    if (!it.stats?.Location || !it.stats?.Size) problems.push(`${it.id}: stats need Location and Size`);
    if (it.gen?.path && !paths.has(it.gen.path)) problems.push(`${it.id}: unknown path ${it.gen.path}`);
    word(it.summary, it.id); (it.facts ?? []).forEach((f) => word(f, it.id));
  }
  for (const j of data.joints ?? []) {
    if (!ids.has(j.id)) problems.push(`joint ${j.id}: not an item`);
    for (const b of j.bones ?? []) if (!ids.has(b)) problems.push(`joint ${j.id}: unknown bone ${b}`);
    if (!Array.isArray(j.axis) || !Math.hypot(...j.axis)) problems.push(`joint ${j.id}: axis needs a direction`);
  }
  validateJoints(data, items, problems);
  return problems;
}

// Joint hierarchy for the animations: `parent` (a joint or null), `paired` (acts on one side at a time) and `moves` (skeletal items
// that rotate with the joint, including every child joint's marker and moves, so a limb follows the joints above it).
function validateJoints(data, items, problems) {
  const joints = data.joints ?? [];
  if (!joints.some((j) => 'moves' in j)) return;                      // data from before the animations
  const byId = new Map(joints.map((j) => [j.id, j]));
  const item = new Map(items.map((i) => [i.id, i]));
  for (const j of joints) {
    if (j.parent !== null && !byId.has(j.parent)) problems.push(`joint ${j.id}: unknown parent ${j.parent}`);
    if (typeof j.paired !== 'boolean') problems.push(`joint ${j.id}: paired must be true or false`);
    if (j.direction !== undefined && j.direction !== 1 && j.direction !== -1) problems.push(`joint ${j.id}: direction must be 1 or -1`);
    if (!Array.isArray(j.moves) || !j.moves.length) { problems.push(`joint ${j.id}: moves must list the parts it rotates`); continue; }
    for (const m of j.moves) {
      const it = item.get(m);
      if (!it) problems.push(`joint ${j.id}: unknown part ${m} in moves`);
      else if (!it.systems.includes('skeletal')) problems.push(`joint ${j.id}: ${m} in moves is not a skeletal part`);   // in the skeletal layer, even if its first system is another (the bone marrow)
      else if (j.paired && !it.gen?.mirror) problems.push(`joint ${j.id}: paired joint moves ${m}, which has no mirror twin`);
    }
    for (let p = byId.get(j.parent), hops = 0; p; p = byId.get(p.parent), hops++) {
      if (p.id === j.id || hops > joints.length) { problems.push(`joint ${j.id}: parent chain is a cycle`); break; }
    }
    const parent = byId.get(j.parent);
    if (parent && Array.isArray(parent.moves)) {
      const missing = [j.id, ...j.moves].filter((m) => !parent.moves.includes(m));
      if (missing.length) problems.push(`joint ${parent.id}: moves must include child ${j.id}'s parts (${missing.join(', ')})`);
    }
  }
}
