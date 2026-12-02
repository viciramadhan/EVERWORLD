import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateNpcAiReply, validateNpcChatPayload } from './src/server/npcAiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

for (const envFile of ['.env.local', '.env']) {
  try {
    process.loadEnvFile?.(path.resolve(__dirname, envFile));
  } catch {
    // Optional local env files; AI Studio and production inject env vars directly
  }
}

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_API_KEY?.trim() ||
        process.env.API_KEY?.trim()
    );
    res.json({ ok: true, service: 'everworld-npc-ai', aiConfigured });
  });

  app.post('/api/npc/chat', async (req, res) => {
    const validated = validateNpcChatPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    try {
      const reply = await generateNpcAiReply(validated.data);
      res.json(reply);
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 502;
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi gangguan saat menghubungi layanan AI Gemini.';
      if (statusCode >= 500 && statusCode !== 503) {
        console.error('[api/npc/chat] Error:', message);
      } else {
        console.warn('[api/npc/chat] Notice:', message);
      }
      res.status(statusCode).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Everworld server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Everworld server:', err);
  process.exit(1);
});
