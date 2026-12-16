import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:ar` serves over HTTPS on the local network so an Android phone can start a WebXR AR session.
// Plain `npm run dev` stays http://localhost (desktop).
const ar = process.env.AR === '1';
const voicePort = process.env.VITE_VOICE_PORT || 8765;

// The voice server only accepts localhost origins and listens on 127.0.0.1. A phone reaches it through this proxy
// (wss://<pc>:5173/voice -> ws://127.0.0.1:8765), so the voice server never has to be exposed to the network.
const voiceProxy = {
  '/voice': {
    target: `ws://127.0.0.1:${voicePort}`,
    ws: true,
    rewrite: () => '/',
    configure: (proxy) => proxy.on('proxyReqWs', (req) => req.setHeader('origin', 'http://localhost:5173')),
  },
};

export default defineConfig({
  plugins: ar ? [basicSsl()] : [],
  server: { ...(ar ? { host: true, https: true } : {}), proxy: voiceProxy },
});
