import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ensureProductionSecurityConfig } from './server/auth.ts';
import { initDatabase } from './server/db.ts';
import { createApiRouter, runAutomatedExpiryChecks } from './server/routes.ts';
import { seedDemoDataIfEmpty, seedUpgradeDemoDataIfMissing } from './server/seed.ts';

async function startServer() {
  ensureProductionSecurityConfig();
  initDatabase();
  seedDemoDataIfEmpty();
  seedUpgradeDemoDataIfMissing();
  await runAutomatedExpiryChecks();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', createApiRouter());

  // Error handler for Multer & JSON errors
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Bad request.' });
      return;
    }
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VendorPulse server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VendorPulse server:', err);
  process.exit(1);
});
