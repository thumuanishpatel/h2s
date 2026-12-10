import { loadConfig } from './config.js';
import { createApp } from './app.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const { app, orchestrator } = createApp(config);

  await orchestrator.seedDemoData();

  app.listen(config.port, '0.0.0.0', () => {
    console.info(
      `TraceBack AI listening on http://0.0.0.0:${config.port} (mode=${config.geminiApiKey ? 'gemini-live' : 'deterministic-fallback'})`
    );
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
