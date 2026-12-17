import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import chatHandler from './api/chat.js';
import transcribeHandler from './api/transcribe.js';
import healthHandler from './api/health.js';
import financialToolsHandler from './api/financial-tools.js';
import { normalizeUrlPrefix } from './src/utils/urlPrefix.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const basePrefix = normalizeUrlPrefix(process.env.BASE_PATH || process.env.VITE_BASE_PATH);
  const mountPath = basePrefix === '/' ? '/' : basePrefix.slice(0, -1);

  app.use(express.json({ limit: '25mb' }));

  // Mount Vercel-compatible serverless API routes under configured URL prefix
  const apiRouter = express.Router();
  apiRouter.all('/api/health', (req, res) => healthHandler(req, res));
  apiRouter.all('/api/chat', (req, res) => chatHandler(req, res));
  apiRouter.all('/api/transcribe', (req, res) => transcribeHandler(req, res));
  apiRouter.all('/api/financial-tools', (req, res) => financialToolsHandler(req, res));
  app.use(mountPath, apiRouter);

  const isProd =
    process.env.NODE_ENV === 'production' &&
    fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    if (basePrefix !== '/') {
      app.get('/', (_req, res) => res.redirect(302, basePrefix));
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(mountPath, express.static(distDir));
    if (basePrefix !== '/') {
      app.get('/', (_req, res) => res.redirect(302, basePrefix));
      app.get([mountPath, `${basePrefix}*`], (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SPLENDID AI server running on http://0.0.0.0:${PORT}${basePrefix}`);
  });
}

startServer();
