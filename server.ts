import 'dotenv/config';
import express from 'express';
import http from 'http';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import authRoutes from './src/routes/auth.ts';
import chatRoutes from './src/routes/chat.ts';
import filesRoutes from './src/routes/files.ts';
import workspaceRoutes from './src/routes/workspace.ts';
import billingRoutes from './src/routes/billing.ts';
import adminRoutes from './src/routes/admin.ts';
import mediaRoutes from './src/routes/media.ts';
import { DEFAULT_CHAT_MODEL } from './src/services/geminiClient.ts';
import { setupLiveWebSocket } from './src/services/liveSocketService.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  app.use(express.json({ limit: '12mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Terlalu banyak permintaan. Tunggu sebentar ya.' },
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const hasGemini = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const hasSql = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME);

    res.json({
      status: 'ok',
      ai_status: hasGemini ? 'configured' : 'unconfigured',
      db_status: hasSql ? 'configured' : 'unconfigured',
      model: DEFAULT_CHAT_MODEL,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', chatRoutes);
  app.use('/api', filesRoutes);
  app.use('/api', workspaceRoutes);
  app.use('/api', billingRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', mediaRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const httpServer = http.createServer(app);
  setupLiveWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NexCode Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
