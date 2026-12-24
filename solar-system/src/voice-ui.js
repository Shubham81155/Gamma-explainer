// The page elements the voice loop writes to: the Talk button, the status line, the captions and the sources list.
// Returns { talkBtn, ui } where `ui` is what createVoice() expects.
export function createVoiceUi(doc = document) {
  const talkBtn = doc.getElementById('talk');
  const statusEl = doc.getElementById('voice-status');
  const captionEl = doc.getElementById('caption');
  const sourcesEl = doc.getElementById('sources');
  let captionTimer = null;
  const ui = {

    setStatus: (t, ok) => { statusEl.textContent = ok ? '' : t; statusEl.hidden = ok; statusEl.classList.toggle('bad', !ok); },   // only show problems
    setMic: (enabled, sttOk, on = false) => {
      talkBtn.disabled = !enabled || !sttOk;
      talkBtn.textContent = on ? 'Mic on' : 'Talk';
      talkBtn.classList.toggle('sel', on);
      talkBtn.title = sttOk ? 'Toggle microphone. Headphones recommended.' : 'Speech recognition unavailable';
    },
    sources: (items) => {
      sourcesEl.replaceChildren();
      const good = items.filter((i) => typeof i.url === 'string' && /^https:\/\/(en\.wikipedia\.org|science\.nasa\.gov|nssdc\.gsfc\.nasa\.gov)\//.test(i.url));
      sourcesEl.hidden = good.length === 0;
      if (!good.length) return;
      sourcesEl.append('Sources: ');
      good.forEach((i, n) => {
        const a = doc.createElement('a'); a.href = i.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = i.title;
        const lic = i.url.includes('wikipedia.org') ? 'Wikipedia, CC BY-SA 4.0' : 'NASA';
        sourcesEl.append(a, ` (${lic})`, n < good.length - 1 ? ' · ' : '');
      });
    },
    caption: (who, text, append = false) => {
      clearTimeout(captionTimer);
      captionEl.hidden = false;
      if (append && captionEl.dataset.who === who) captionEl.lastChild.textContent += ' ' + text;
      else {
        captionEl.replaceChildren();
        const w = doc.createElement('b'); w.textContent = who + ': ';
        const t = doc.createElement('span'); t.textContent = text;
        captionEl.append(w, t); captionEl.dataset.who = who;
      }
      captionTimer = setTimeout(() => { captionEl.hidden = true; }, 12000);
    },
  };
  return { talkBtn, ui };
}
