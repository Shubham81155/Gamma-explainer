// Surface detail drawn in code: nothing is downloaded. With no canvas available (tests, servers) each texture is a small flat placeholder.
// The four textures are tiled by the extruded slabs' own coordinates, so `repeat` maps one texture onto one whole part.
export function createTextures(THREE, doc = globalThis.document) {
  let seed = 20261221;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  function make(width, height, draw, fallback, repeat) {
    let tex;
    const canvas = doc?.createElement?.('canvas');
    const ctx = canvas?.getContext?.('2d');
    if (ctx) {
      canvas.width = width; canvas.height = height;
      draw(ctx, width, height);
      tex = new THREE.CanvasTexture(canvas);
    } else {
      tex = new THREE.DataTexture(new Uint8Array([...fallback, 255]), 1, 1);
      tex.needsUpdate = true;
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
    tex.anisotropy = 4;
    return tex;
  }

  // Board: green base, signal traces that bend at 45 degrees, vias, and a faint silkscreen grid.
  const board = make(1024, 683, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#12503a'); g.addColorStop(1, '#0c3526');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 260; i++) {
      let x = rnd() * w, y = rnd() * h;
      c.strokeStyle = rnd() < 0.5 ? 'rgba(207,168,76,0.28)' : 'rgba(90,170,130,0.22)';
      c.lineWidth = 1.5 + rnd() * 2;
      c.beginPath(); c.moveTo(x, y);
      for (let s = 0; s < 3; s++) {
        const len = 30 + rnd() * 90, dir = Math.floor(rnd() * 8) * Math.PI / 4;
        x += Math.cos(dir) * len; y += Math.sin(dir) * len; c.lineTo(x, y);
      }
      c.stroke();
    }
    for (let i = 0; i < 160; i++) {
      c.fillStyle = 'rgba(214,180,90,0.5)';
      c.beginPath(); c.arc(rnd() * w, rnd() * h, 2 + rnd() * 2, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 1;
    for (let x = 0; x < w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y < h; y += 64) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  }, [15, 61, 42], [1 / 60, 1 / 40]);

  // Die: silicon grey with a fine grid of blocks, like the patterns seen under a microscope.
  const die = make(512, 341, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#6a7686'); g.addColorStop(1, '#4b5666');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(rnd() * 16) * (w / 16), y = Math.floor(rnd() * 11) * (h / 11);
      c.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + rnd() * 0.08})`;
      c.fillRect(x, y, w / 16, h / 11);
    }
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y <= h; y += h / 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  }, [93, 104, 119], [1 / 18, 1 / 12]);

  // Lid: brushed metal, many thin lines running one way.
  const lidBrushed = make(512, 512, (c, w, h) => {
    c.fillStyle = '#b9bec6'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = 150 + Math.floor(rnd() * 80);
      c.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; c.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(rnd() * w, rnd() * h, 60 + rnd() * 120, 1); }
  }, [185, 190, 198], [1 / 20, 1 / 20]);

  // Copper: warm metal with fine streaks.
  const copperDetail = make(256, 256, (c, w, h) => {
    c.fillStyle = '#b87333'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '255,200,150' : '90,40,10'},${0.05 + rnd() * 0.12})`;
      c.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 80, 1 + rnd() * 2);
    }
  }, [184, 115, 51], [1, 1]);

  const all = [board, die, lidBrushed, copperDetail];
  return { board, die, lidBrushed, copperDetail, dispose() { all.forEach((t) => t.dispose()); } };
}
