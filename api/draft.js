import { createApp } from '../dist/app.js';
import { loadConfig } from '../dist/config.js';
import { createGemini } from '../dist/ai/gemini.js';

// Vercel supplies the HTTP listener and the server-side environment.
export default createApp(createGemini(loadConfig(process.env)));
