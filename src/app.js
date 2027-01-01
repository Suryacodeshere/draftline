import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import swaggerPath from 'swagger-ui-dist/absolute-path.js';
import express from 'express';
import { generateEmail } from './email/controller.js';
import { ProviderError } from './ai/gemini.js';
import { examples } from './examples.js';
import { endpoint, apiSpec } from './openapi.js';

const assets = fileURLToPath(new URL('../public/', import.meta.url));
const providerFailures = {
  INVALID_DRAFT: [502, 'The AI returned an unusable draft. Please try again.'],
  PROVIDER_UNAVAILABLE: [503, 'The AI service is unavailable. Try again later.'],
  PROVIDER_TIMEOUT: [504, 'The AI took too long. Please try again.'],
};

function fail(res, status, code, message) {
  res.status(status).json({ error: { code, message } });
}

/** @param {import('./email/service.js').GenerateContent} generate */
export function createApp(generate, { preview = false } = {}) {
  if (typeof generate !== 'function') throw new TypeError('A content generator is required.');
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.set('X-Request-Id', randomUUID());
    res.set('Cache-Control', 'no-store');
    res.set('X-Draft-Mode', preview ? 'sample' : 'live');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    next();
  });

  app.get('/config.json', (_req, res) => res.json({ preview, examples, endpoint }));
  app.get('/openapi.json', (_req, res) => res.json(apiSpec(preview)));
  app.get('/api-docs', (_req, res) => res.sendFile(join(assets, 'docs.html')));
  for (const file of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
    app.get('/docs/' + file, (_req, res) => res.sendFile(join(swaggerPath(), file)));
  }
  app.use(express.static(assets));

  app.post(endpoint,
    (req, res, next) => {
      if (!req.is('application/json')) {
        return fail(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json.');
      }
      next();
    },
    express.json({ limit: '8kb', inflate: false }),
    async (req, res) => {
      if (preview && typeof req.body?.purpose === 'string' && req.body.purpose.trim()
          && !examples.some(item => item.purpose === req.body.purpose.trim())) {
        return fail(res, 400, 'SAMPLE_ONLY', 'Choose one of the three example purposes in sample mode.');
      }
      const result = await generateEmail(req.body, res.get('X-Request-Id'), generate);
      res.status(result.status).json(result.body);
    },
  );

  app.all(endpoint, (_req, res) => {
    res.set('Allow', 'POST');
    fail(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for email generation.');
  });
  app.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'Unknown endpoint.'));

  // Express 5 forwards rejected async handlers here. Never return raw error text.
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof ProviderError) {
      const [status, message] = providerFailures[err.code];
      return fail(res, status, err.code, message);
    }
    switch (err.type) {
      case 'entity.too.large':
        return fail(res, 413, 'PAYLOAD_TOO_LARGE', 'Limit the request to 8 KiB.');
      case 'charset.unsupported':
      case 'encoding.unsupported':
        return fail(res, 415, 'UNSUPPORTED_ENCODING', 'Use uncompressed UTF-8 JSON.');
      case 'entity.parse.failed':
        return fail(res, 400, 'INVALID_JSON', 'Send a valid JSON object.');
      default:
        return fail(res, 500, 'INTERNAL_ERROR', 'Could not create the draft.');
    }
  });
  return app;
}
