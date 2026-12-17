// Browser side of the Gamma voice loop.
//   mic -> (energy VAD) -> PCM16 16 kHz over WebSocket -> server (STT, scripted lesson logic / local LLM, TTS)
//   server events/audio -> orb states, actions on the 3D scene, spoken playback, captions.
// The server only ever sends whitelisted actions; this file maps them to window.solar functions.

// Over https (phone / AR) the page reaches the voice server through the dev server's /voice proxy (wss on the same host);
// on plain http://localhost it connects directly.
const WS_URL = location.protocol === 'https:'
  ? `wss://${location.host}/voice`
  : `ws://127.0.0.1:${import.meta.env.VITE_VOICE_PORT || 8765}`;

// Inline AudioWorklet: downsample mic audio to 16 kHz and emit 20 ms Int16 frames plus their RMS level.
const WORKLET = `
class Down extends AudioWorkletProcessor {
  constructor(){ super(); this.ratio = sampleRate/16000; this.pos = 0; this.out = new Int16Array(320); this.n = 0; this.sumsq = 0; }
  process(inputs){
    const ch = inputs[0][0]; if(!ch) return true;
    while(this.pos < ch.length){
      const i = Math.floor(this.pos), f = this.pos - i, a = ch[i], b = ch[Math.min(i+1, ch.length-1)];
      const v = Math.max(-1, Math.min(1, a + (b-a)*f));
      this.out[this.n++] = v < 0 ? v*32768 : v*32767; this.sumsq += v*v;
      if(this.n === 320){ this.port.postMessage({pcm: this.out.slice(), rms: Math.sqrt(this.sumsq/320)}); this.n = 0; this.sumsq = 0; }
      this.pos += this.ratio;
    }
    this.pos -= ch.length; return true;
  }
}
registerProcessor('down', Down);`;

export function createVoice({ orb, getSelected, getTopic, ui }) {
  let ws = null, retry = 0, sttAvailable = false, connected = false;
  let ctx = null, analyser = null, level = 0;
  let micOn = false, micStream = null, micNode = null, micSrc = null, workletLoaded = false;

  // ----- orb helper: some transitions must pass through LISTENING (e.g. IDLE -> PROCESSING is not allowed)
  const restState = () => (micOn ? 'LISTENING' : 'IDLE');
  function goto(state) {
    if (orb.getState() === state) return;
    if (!orb.setState(state, 'voice') && state === 'PROCESSING') { orb.setState('LISTENING', 'voice'); orb.setState('PROCESSING', 'voice'); }
  }

  // ----- playback (Web Audio, gapless scheduling) -----
  let nextTime = 0, sources = new Set(), accepting = false, ended = true, playRate = 22050;
  function ensureCtx() {
    if (!ctx) {
      ctx = new AudioContext();
      analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      analyser.connect(ctx.destination);
      setInterval(meter, 40);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }
  // Phones: the speaker is right next to the mic, so Gamma's own voice would be picked up and cut her off.
  // On touch devices the mic is therefore deaf while she speaks (half duplex); desktop keeps barge-in.
  const HALF_DUPLEX = matchMedia('(pointer: coarse)').matches;
  let doneTimer = null;
  function checkAudioState() {
    if (ctx && ctx.state !== 'running') ui.setStatus(`Audio is ${ctx.state}. Tap the page once to enable sound.`, false);
    else if (connected) ui.setStatus('', true);
  }
  const buf = new Float32Array(512);
  function meter() {
    if (!sources.size) { level *= 0.7; if (level < 0.01) level = 0; }
    else {
      analyser.getFloatTimeDomainData(buf);
      let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      level = Math.min(1, Math.sqrt(s / buf.length) * 5);
    }
    if (orb.getState() === 'SPEAKING') orb.setLevel(level);
  }
  function playPcm(ab) {
    const c = ensureCtx();
    const i16 = new Int16Array(ab);
    const f32 = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 32768;
    const b = c.createBuffer(1, f32.length, playRate);
    b.copyToChannel(f32, 0);
    const src = c.createBufferSource();
    src.buffer = b; src.connect(analyser);
    nextTime = Math.max(c.currentTime + 0.03, nextTime);
    src.start(nextTime); nextTime += b.duration;
    sources.add(src);
    src.onended = () => { sources.delete(src); if (!sources.size && ended) playbackDone(); };
  }
  function playbackDone() { orb.setLevel(0); if (orb.getState() === 'SPEAKING') goto(restState()); }
  function stopPlayback() {
    accepting = false; ended = true;
    for (const s of sources) { s.onended = null; try { s.stop(); } catch {} }
    sources.clear(); nextTime = 0; orb.setLevel(0);
  }

  // ----- actions: server request -> existing scene API (whitelist) -----
  function runAction(name, args) {
    const s = window.solar; if (!s) return;
    if (name === 'topic') { if (typeof args?.id === 'string') s.setTopic(args.id); return; }
    if (s.topic() === 'home') return;          // on the landing there is no scene to act on
    if (name === 'select' && args?.id) s.select(args.id);
    else if (name === 'speed') s.speedBy(args?.direction === 'up' ? 1 : -1);
    else if (name === 'pause') s.pause(true);
    else if (name === 'play') s.pause(false);
    else if (name === 'reset') s.reset();
    else if (name === 'layer' && typeof args?.id === 'string') s.layer(args.id, args.visible === true);
    else if (name === 'isolate' && typeof args?.id === 'string') s.isolate(args.id);
    else if (name === 'animate' && typeof args?.id === 'string') { if (args.id === 'all') s.stopAnimations(); else s.animate(args.id, args.on === true); }
    else if (name === 'joint' && typeof args?.id === 'string') s.joint(args.id, typeof args.side === 'string' ? args.side : 'both');
    else if (name === 'tempo' && (args?.direction === 'up' || args?.direction === 'down')) s.tempo(args.direction);
  }

  // ----- socket -----
  function connect() {
    ws = new WebSocket(WS_URL); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { retry = 0; };
    ws.onmessage = (e) => (typeof e.data === 'string' ? onEvent(JSON.parse(e.data)) : (accepting && playPcm(e.data)));
    ws.onclose = () => {
      connected = false; sttAvailable = false; ui.setStatus('Voice server offline. Retrying…', false);
      ui.setMic(false, false); if (micOn) stopMic(); stopPlayback();
      if (orb.getState() !== 'ERROR') orb.setState('RECONNECTING', 'socket closed');
      setTimeout(connect, Math.min(1000 * 2 ** retry++, 8000));
    };
    ws.onerror = () => {};
  }
  function onEvent(d) {
    switch (d.type) {
      case 'ready':
        connected = true; sttAvailable = !!d.stt;
        if (orb.getState() === 'RECONNECTING') orb.setState('IDLE', 'reconnected');
        ui.setStatus(sttAvailable ? `Voice ready (STT ${d.stt}, LLM ${d.llm})` : 'Voice server ready, but speech recognition is unavailable.', true);
        ui.setMic(true, sttAvailable); break;
      case 'state': if (d.state === 'PROCESSING') goto('PROCESSING'); else if (d.state === 'LISTENING') goto(restState()); break;
      case 'transcript': ui.caption('You', d.text); ui.sources([]); break;
      case 'sources': ui.sources(d.items || []); break;
      case 'action': runAction(d.name, d.args); break;
      case 'say': ui.caption('Gamma', d.text, true); break;
      case 'audio.start':
        playRate = d.sampleRate; accepting = true; ended = false; nextTime = 0; clearTimeout(doneTimer);
        ensureCtx(); setTimeout(checkAudioState, 400); goto('SPEAKING'); break;
      case 'audio.end':
        ended = true; if (!sources.size) playbackDone();
        else {                                                            // safety net: never stay 'speaking' if onended is lost
          const left = Math.max(0, nextTime - (ctx?.currentTime ?? 0));
          doneTimer = setTimeout(() => { if (ended) { sources.clear(); playbackDone(); } }, left * 1000 + 1500);
        }
        break;
      case 'metrics': console.info('[gamma] metrics', d); break;
      case 'error': ui.setStatus(d.message, false); ui.caption('Gamma', d.message); goto(restState()); break;
    }
  }
  const send = (o) => ws?.readyState === 1 && ws.send(JSON.stringify(o));

  // ----- microphone + energy VAD -----
  let floor = 0.004, inSpeech = false, loud = 0, quiet = 0, preroll = [], sent = 0;
  const FRAME_MS = 20;
  function onFrame({ pcm, rms }) {
    if (!micOn) return;                                                   // ignore stray frames from a stopped session
    const speaking = orb.getState() === 'SPEAKING' || sources.size > 0;
    if (HALF_DUPLEX && speaking && !inSpeech) { loud = 0; preroll.length = 0; return; }
    const thr = Math.max(0.015, floor * 3.5) * (speaking ? 2.5 : 1);   // harder to trigger while Gamma talks (echo)
    const isLoud = rms > thr;
    if (!inSpeech) {
      floor = floor * 0.97 + Math.min(rms, 0.05) * 0.03;
      preroll.push(pcm); if (preroll.length > 15) preroll.shift();
      loud = isLoud ? loud + 1 : 0;
      if (loud >= (speaking ? 12 : 5)) {                                  // ~240 ms / 100 ms of speech
        inSpeech = true; quiet = 0; sent = 0;
        if (speaking) { stopPlayback(); send({ type: 'interrupt' }); }    // barge-in
        goto('LISTENING');
        for (const p of preroll) { ws.send(p.buffer); sent += p.length; }
        preroll = [];
      }
    } else {
      ws.send(pcm.buffer); sent += pcm.length;
      orb.setLevel(Math.min(1, rms * 8));
      quiet = isLoud ? 0 : quiet + 1;
      if (quiet >= 800 / FRAME_MS || sent > 16000 * 15) {                 // 800 ms of silence or 15 s max
        inSpeech = false; loud = 0; orb.setLevel(0);
        send({ type: 'utterance.end', selected: getSelected(), topic: getTopic() });
      }
    }
  }
  addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume().then(checkAudioState).catch(() => {}); });   // any tap re-enables sound
  async function startMic() {
    if (micOn || !connected || !sttAvailable) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const c = ensureCtx();
      if (!workletLoaded) {                                               // register the processor only once per page
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
        try { await c.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
        workletLoaded = true;
      }
      micNode = new AudioWorkletNode(c, 'down');
      micNode.port.onmessage = (e) => onFrame(e.data);
      micSrc = c.createMediaStreamSource(micStream);
      micSrc.connect(micNode);                                            // not connected to destination: no feedback
    } catch (e) {
      releaseMic(); ui.setStatus(`Microphone failed: ${e.name || e.message}`, false); ui.setMic(connected, sttAvailable, false); return;
    }
    loud = 0; quiet = 0; preroll = []; inSpeech = false;
    micOn = true; ui.setMic(true, true, true); goto('LISTENING');
  }
  function releaseMic() {
    if (micNode) micNode.port.onmessage = null;                           // old node must never reach the VAD again
    try { micSrc?.disconnect(); } catch {}
    try { micNode?.disconnect(); } catch {}
    micStream?.getTracks().forEach((t) => t.stop());
    micSrc = micNode = micStream = null;
  }
  function stopMic() {
    const wasSpeaking = inSpeech;
    micOn = false; inSpeech = false; loud = 0; quiet = 0; preroll = [];
    releaseMic();
    if (wasSpeaking) send({ type: 'audio.clear' });                       // drop a half-captured utterance on the server
    ui.setMic(connected, sttAvailable, false);
    if (orb.getState() === 'LISTENING') goto('IDLE');
  }

  connect();
  return { startMic, stopMic, toggleMic: () => (micOn ? stopMic() : startMic()), isMicOn: () => micOn };
}
