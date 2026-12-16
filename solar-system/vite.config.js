import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:ar` serves over HTTPS on the local network so an Android phone can start a WebXR AR session.
// Plain `npm run dev` stays http://localhost (desktop).
const ar = process.env.AR === '1';
export default defineConfig({
  plugins: ar ? [basicSsl()] : [],
  server: ar ? { host: true, https: true } : {},
});
