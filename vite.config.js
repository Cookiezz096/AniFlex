import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import animedocHandler from './api/animedoc.js';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));

function animedocDevProxyPlugin(mode) {
  const env = loadEnv(mode, ROOT_DIR, '');

  const mountMiddleware = (middlewares) => {
    middlewares.use('/api/animedoc', async (req, res, next) => {
      try {
        // Keep ANIMEDOC_API_KEY strictly in the Node server process; never expose via VITE_ or define.
        if (env.ANIMEDOC_API_KEY && !process.env.ANIMEDOC_API_KEY) {
          process.env.ANIMEDOC_API_KEY = env.ANIMEDOC_API_KEY;
        }
        await animedocHandler(req, res);
      } catch (err) {
        next(err);
      }
    });
  };

  return {
    name: 'animedoc-dev-proxy',
    configureServer(server) {
      mountMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      mountMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: ROOT_DIR,
  plugins: [react(), animedocDevProxyPlugin(mode)],
}));
