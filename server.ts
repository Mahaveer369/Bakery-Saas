import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './src/server/app.js';
import { closeDbConnections, ensureDbReady } from './src/server/db.js';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();

  // Warm database connection & schema on startup so first visitor gets instant catalog loads
  await ensureDbReady();

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    // The headers Vercel puts on every page, so that a local production run is held to the same page policy.
    const { headers: rules } = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    app.use((req, res, next) => {
      for (const rule of rules) {
        if (!new RegExp(`^${rule.source}$`).test(req.path)) continue;
        for (const { key, value } of rule.headers) res.setHeader(key, value);
      }
      next();
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gurukrupa Bakery server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, closing Gurukrupa Bakery server...`);
    server.close(async () => {
      await closeDbConnections();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
