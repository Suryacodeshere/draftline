import { emailRequest } from './schema.js';
import { draftEmail, type GenerateContent } from './service.js';

export async function generateEmail(
  body: unknown,
  requestId: string,
  generate: GenerateContent,
) {
  const parsed = emailRequest.safeParse(body);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map(issue => issue.path[0] ?? 'body'))];
    return {
      status: 400,
      body: {
        error: {
          code: 'INVALID_INPUT',
          message: 'Check purpose, recipient_name and tone. Send only these three fields.',
          fields,
        },
      },
    };
  }

  const draft = await draftEmail(parsed.data, requestId, generate);
  return { status: 200, body: draft };
}
