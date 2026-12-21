// The layer panel: one row per system (checkbox = layer on/off, name = isolate and explain) and a "Show all" button.
// Built with the DOM passed in (`doc`) so it can be tested with a tiny fake.
export function buildPanel(doc, panel, systems, { onToggle, onIsolate, onAll, animations = [], onAnimate = () => {}, onTempo = () => {}, slider = null }) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const head = el('div', 'tp-head');
  const fold = el('button', 'tp-fold', 'Layers');
  fold.addEventListener('click', () => panel.classList.toggle('open'));
  head.append(fold);
  const list = el('div', 'tp-list');
  // Animation strip: one toggle per animation and a tempo button. Nothing runs until one is pressed.
  const pressed = new Map();
  const animBtns = [];
  const tempoBtn = el('button', 'tp-tempo', '1x');
  tempoBtn.title = 'Animation speed';
  tempoBtn.addEventListener('click', onTempo);
  if (animations.length) {
    const strip = el('div', 'tp-anims');
    for (const a of animations) {
      const b = el('button', 'tp-anim', a.label);
      b.dataset.animation = a.id;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => onAnimate(a.id, !pressed.get(a.id)));
      animBtns.push(b);
      strip.append(b);
    }
    strip.append(tempoBtn);
    list.append(strip);
  }
  // Optional slider row (for example "Explode"): a range input from 0 to 1.
  let sliderInput = null;
  if (slider) {
    const row = el('label', 'tp-slider');
    row.append(el('span', 'tp-slider-label', slider.label));
    sliderInput = el('input'); sliderInput.type = 'range'; sliderInput.min = '0'; sliderInput.max = '1'; sliderInput.step = '0.01'; sliderInput.value = '0';
    sliderInput.dataset.slider = slider.label.toLowerCase();
    sliderInput.addEventListener('input', () => slider.onInput(Number(sliderInput.value)));
    row.append(sliderInput);
    list.append(row);
  }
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
    syncAnimations: (isRunning, tempo) => {
      for (const b of animBtns) { const on = !!isRunning(b.dataset.animation); pressed.set(b.dataset.animation, on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
      tempoBtn.textContent = `${tempo}x`;
    },
    syncSlider: (v) => { if (sliderInput) sliderInput.value = String(v); },
    destroy: () => panel.replaceChildren(),
  };
}
