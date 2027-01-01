import { tones } from './email/schema.js';
import { examples } from './examples.js';

export const endpoint = '/api/v1/emails/generate';

const errorResponses = {
  400: 'Invalid fields or malformed JSON',
  413: 'Request exceeds 8 KiB',
  415: 'Use uncompressed application/json',
  500: 'Unexpected server error',
  502: 'Invalid response from AI',
  503: 'Provider unavailable or quota exceeded',
  504: 'Provider timeout',
};

const headers = {
  'X-Request-Id': { description: 'Correlation ID for this request', schema: { type: 'string', format: 'uuid' } },
  'X-Draft-Mode': { description: 'Active provider mode', schema: { type: 'string', enum: ['sample', 'live'] } },
};

export function apiSpec(preview: boolean) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Draftline API',
      version: '1.0.0',
      description: preview
        ? 'Sample mode. Only the three example purposes are available. Responses use local templates.'
        : 'Live mode. Each valid request calls Gemini and produces an editable draft. No email is sent.',
    },
    paths: {
      [endpoint]: {
        post: {
          tags: ['Email'],
          operationId: 'generateEmail',
          summary: 'Generate an email subject and body',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object', additionalProperties: false,
                  required: ['purpose', 'recipient_name', 'tone'],
                  properties: {
                    purpose: { type: 'string', minLength: 1, maxLength: 1000 },
                    recipient_name: { type: 'string', minLength: 1, maxLength: 80 },
                    tone: { type: 'string', enum: tones },
                  },
                },
                examples: Object.fromEntries(examples.map(({label, purpose}) =>
                  [label, { value: { purpose, recipient_name: 'Priya', tone: 'professional' } }])),
              },
            },
          },
          responses: {
            200: {
              description: 'Plain-text draft', headers,
              content: {
                'application/json': {
                  schema: {
                    type: 'object', required: ['subject', 'body'],
                    properties: {
                      subject: { type: 'string', maxLength: 120 },
                      body: { type: 'string' },
                    },
                  },
                  example: {
                    subject: 'An update on your delivery',
                    body: 'Hello Priya,\n\nWe apologise for the delay. We will update you when tracking is available.\n\nRegards,\n[Your name]',
                  },
                },
              },
            },
            ...Object.fromEntries(Object.entries(errorResponses).map(([status, description]) =>
              [status, { description, headers, content: {
                'application/json': { schema: { $ref: '#/components/schemas/Error' } },
              } }])),
          },
        },
      },
    },
    components: {
      schemas: {
        Error: {
          type: 'object', required: ['error'],
          properties: {
            error: {
              type: 'object', required: ['code', 'message'],
              properties: {
                code: { type: 'string' }, message: { type: 'string' },
                fields: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
    },
  };
}
