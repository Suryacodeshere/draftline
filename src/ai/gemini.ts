import { z } from 'zod';
import { emailInstructions } from '../email/prompt.js';
import { generatedContent, type Content } from '../email/schema.js';
import type { GenerateContent } from '../email/service.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const responseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: { subject: { type: 'string' }, message: { type: 'string' } },
    required: ['subject', 'message'],
  },
};

type Failure = 'INVALID_DRAFT' | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_TIMEOUT';

export class ProviderError extends Error {
  constructor(readonly code: Failure) {
    super(code);
  }
}

const interaction = z.object({
  status: z.literal('completed'),
  steps: z.array(z.object({
    type: z.string(),
    content: z.unknown().optional(),
  })),
});
const textParts = z.array(z.object({ type: z.literal('text'), text: z.string() }));

function readDraft(raw: string): Content {
  try {
    // Only use the final model step. Earlier steps can contain reasoning or other content.
    const { steps } = interaction.parse(JSON.parse(raw));
    const output = steps.findLast(step => step.type === 'model_output');
    const parts = textParts.parse(output?.content);
    return generatedContent.parse(JSON.parse(parts.map(part => part.text).join('')));
  } catch {
    throw new ProviderError('INVALID_DRAFT');
  }
}

type Options = {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  request?: typeof fetch;
  log?: (event: Record<string, unknown>) => void;
};

export function createGemini({
  apiKey, model, timeoutMs = 15_000, request = fetch,
  log = event => console.log(JSON.stringify(event)),
}: Options): GenerateContent {
  return async ({ purpose, tone }, requestId) => {
    const body = JSON.stringify({
      model,
      store: false,
      system_instruction: emailInstructions(tone),
      input: JSON.stringify({ purpose, tone }),
      response_format: responseFormat,
      generation_config: { max_output_tokens: 1024 },
    });
    const signal = AbortSignal.timeout(timeoutMs);
    const started = performance.now();
    let outcome: Failure | 'success' = 'PROVIDER_UNAVAILABLE';
    let status: number | undefined;
    try {
      const response = await request(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': '2026-05-20',
        },
        redirect: 'error',
        body,
        signal,
      });
      status = response.status;
      if (!response.ok) {
        await response.body?.cancel();
        throw new ProviderError('PROVIDER_UNAVAILABLE');
      }
      const draft = readDraft(await response.text());
      outcome = 'success';
      return draft;
    } catch (error) {
      outcome = signal.aborted ? 'PROVIDER_TIMEOUT'
        : error instanceof ProviderError ? error.code : 'PROVIDER_UNAVAILABLE';
      throw new ProviderError(outcome);
    } finally {
      log({
        event: 'ai.call', request_id: requestId, model, outcome,
        duration_ms: Math.round(performance.now() - started),
        ...(status === undefined ? {} : { upstream_status: status }),
      });
    }
  };
}
