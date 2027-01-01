import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createGemini } from './ai/gemini.js';

try {
  const config = loadConfig(process.env);
  const app = createApp(createGemini(config));
  app.listen(config.port, config.host, error => {
    if (error) {
      console.error('Could not start Draftline. Check PORT in .env.');
      process.exitCode = 1;
      return;
    }
    console.log('Draftline · Gemini · listening on ' + config.host + ':' + config.port);
  });
} catch (error) {
  console.error(error.message);
  console.error('Configure .env or run npm run preview for local examples.');
  process.exitCode = 1;
}
