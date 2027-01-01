import { randomUUID } from 'node:crypto';
import { createGemini } from '../dist/ai/gemini.js';
import { loadConfig } from '../dist/config.js';
import { draftEmail } from '../dist/email/service.js';
import { examples } from '../dist/examples.js';

// Explicit, single, real request. Never part of npm test.
try {
  const generate = createGemini(loadConfig(process.env));
  const result = await draftEmail({
    purpose: examples[0].purpose, recipient_name: 'Priya', tone: 'empathetic',
  }, randomUUID(), generate);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error('Live check failed:', error.message);
  process.exitCode = 1;
}
