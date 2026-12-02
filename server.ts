import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function resolveExistingPath(candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function readFirebaseClientConfig(): Record<string, string> {
  const cfgPath = resolveExistingPath([
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ]);
  if (!cfgPath) {
    return {};
  }
  const raw = fs.readFileSync(cfgPath, 'utf-8');
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return {
    apiKey: String(parsed.apiKey ?? ''),
    authDomain: String(parsed.authDomain ?? ''),
    projectId: String(parsed.projectId ?? ''),
    storageBucket: String(parsed.storageBucket ?? ''),
    messagingSenderId: String(parsed.messagingSenderId ?? ''),
    appId: String(parsed.appId ?? ''),
    firestoreDatabaseId: String(parsed.firestoreDatabaseId ?? '(default)'),
  };
}

function sendHtmlFile(res: Response, filename: string): void {
  const target = resolveExistingPath([
    path.resolve(__dirname, filename),
    path.resolve(__dirname, 'dist', filename),
    path.resolve(process.cwd(), filename),
  ]);
  if (!target) {
    res.status(404).send(`${filename} not found`);
    return;
  }
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(target);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/firebase-config', (_req: Request, res: Response) => {
    try {
      const config = readFirebaseClientConfig();
      if (!config.projectId || !config.apiKey) {
        res.status(500).json({ error: 'Firebase configuration is missing.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.json(config);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load Firebase config';
      res.status(500).json({ error: message });
    }
  });

  // Primary HTML + CSS + JS Entry Points
  app.get('/', (_req: Request, res: Response) => sendHtmlFile(res, 'user.html'));
  app.get('/user', (_req: Request, res: Response) => sendHtmlFile(res, 'user.html'));
  app.get('/user.html', (_req: Request, res: Response) => sendHtmlFile(res, 'user.html'));

  app.get('/admin', (_req: Request, res: Response) => sendHtmlFile(res, 'admin.html'));
  app.get('/admin.html', (_req: Request, res: Response) => sendHtmlFile(res, 'admin.html'));

  // Static campus/gallery assets & public icons
  const assetsDir = resolveExistingPath([
    path.resolve(__dirname, 'src/assets'),
    path.resolve(__dirname, 'dist/src/assets'),
  ]);
  if (assetsDir) {
    app.use('/src/assets', express.static(assetsDir, { maxAge: '1d' }));
  }

  const publicDir = resolveExistingPath([
    path.resolve(__dirname, 'public'),
    path.resolve(__dirname, 'dist'),
  ]);
  if (publicDir) {
    app.use(express.static(publicDir, { index: false }));
  }

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
    }
  }

  app.use((req: Request, res: Response) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    if (req.path.startsWith('/admin')) {
      sendHtmlFile(res, 'admin.html');
      return;
    }
    sendHtmlFile(res, 'user.html');
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Noor Kamil Madrasah server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
