// The body's layer panel: one row per system (checkbox = layer on/off, name = isolate and explain) and a "Show all" button.
// Built with the DOM passed in (`doc`) so it can be tested with a tiny fake.
export function buildPanel(doc, panel, systems, { onToggle, onIsolate, onAll }) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const head = el('div', 'tp-head');
  const fold = el('button', 'tp-fold', 'Layers');
  fold.addEventListener('click', () => panel.classList.toggle('open'));
  head.append(fold);
  const list = el('div', 'tp-list');
  const boxes = [];
  for (const s of systems) {
    const row = el('label', 'tp-row');
    const box = el('input'); box.type = 'checkbox'; box.dataset.system = s.id;
    box.addEventListener('change', () => onToggle(s.id, box.checked));
    const dot = el('span', 'tp-dot'); dot.style = `background:${s.colour}`;
    const name = el('button', 'tp-name', s.name.replace(/ system$/, ''));
    name.title = `Show only the ${s.name.toLowerCase()} and explain it`;
    name.addEventListener('click', (e) => { e.preventDefault(); onIsolate(s.id); });
    row.append(box, dot, name);
    list.append(row);
    boxes.push(box);
  }
  const all = el('button', 'tp-all', 'Show all');
  all.addEventListener('click', onAll);
  list.append(all);
  panel.replaceChildren(head, list);
  return {
    sync: (isOn) => boxes.forEach((b) => { b.checked = !!isOn(b.dataset.system); }),
    destroy: () => panel.replaceChildren(),
  };
}
