import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import authRoutes from './src/server/routes/auth.ts';
import commonRoutes from './src/server/routes/common.ts';
import studentRoutes from './src/server/routes/student.ts';
import teacherRoutes from './src/server/routes/teacher.ts';
import adminRoutes from './src/server/routes/admin.ts';
import tasksRoutes from './src/server/routes/tasks.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'RoutineX' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', commonRoutes);
  app.use('/api/tasks', tasksRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/teacher', teacherRoutes);
  app.use('/api/admin', adminRoutes);

  // Express error handler (catches Multer & JSON parse errors cleanly)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(400).json({ error: message });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RoutineX server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RoutineX server:', err);
  process.exit(1);
});
