// The Build mode panel: a message area (lesson, hint or refusal), the parts tray and Undo / Reset / Power on / Exit.
// Built with the DOM passed in (`doc`) so it can be tested with a tiny fake.
export function buildBuildPanel(doc, panel, { title, intro, onPick, onUndo, onReset, onPower, onExit }) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const head = el('div', 'tp-head');
  head.append(el('span', 'tp-fold', title));
  const list = el('div', 'tp-list');
  const msg = el('p', 'tp-build-msg', intro);
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  const tray = el('div', 'tp-tray');
  const buttons = new Map();
  const actions = el('div', 'tp-build-actions');
  const mk = (label, fn, cls = 'tp-all') => { const b = el('button', cls, label); b.addEventListener('click', fn); return b; };
  const undo = mk('Undo', onUndo), reset = mk('Reset', onReset), power = mk('Power on', onPower, 'tp-all tp-power'), exit = mk('Exit', onExit);
  power.disabled = true;
  actions.append(undo, reset, power, exit);
  list.append(tray, actions, msg);   // the buttons stay in reach while a long lesson scrolls below them
  panel.replaceChildren(head, list);
  panel.classList.add('open', 'tp-building');
  return {
    setTray(items) {
      tray.replaceChildren();
      buttons.clear();
      for (const it of items) {
        const b = el('button', 'tp-part', it.label);
        b.dataset.step = it.id;
        b.addEventListener('click', () => onPick(it.id));
        buttons.set(it.id, b);
        tray.append(b);
      }
    },
    sync({ tray: items, holding, complete }) {
      for (const it of items) {
        const b = buttons.get(it.id);
        if (!b) continue;
        b.disabled = it.placed;
        b.setAttribute('aria-pressed', it.id === holding ? 'true' : 'false');
        b.classList.toggle('done', it.placed);
        b.textContent = it.placed ? `${it.label} ✓` : it.label;
      }
      power.disabled = !complete;
    },
    message(text, kind = 'info') { msg.textContent = text; msg.dataset.kind = kind; },
    destroy: () => { panel.classList.remove('open', 'tp-building'); panel.replaceChildren(); },
  };
}
