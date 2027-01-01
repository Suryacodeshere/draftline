import type { Content, EmailRequest } from './schema.js';

export type ModelInput = Pick<EmailRequest, 'purpose' | 'tone'>;
export type GenerateContent = (input: ModelInput, requestId: string) => Promise<Content>;

const greetings = {
  friendly: ['Hi', 'Best'],
  professional: ['Hello', 'Regards'],
  formal: ['Dear', 'Sincerely'],
  empathetic: ['Hi', 'Warm regards'],
} as const satisfies Record<EmailRequest['tone'], readonly [string, string]>;

export async function draftEmail(
  input: EmailRequest,
  requestId: string,
  generate: GenerateContent,
) {
  const { purpose, tone, recipient_name } = input;
  // Only explicitly selected fields cross the provider boundary.
  const { subject, message } = await generate({ purpose, tone }, requestId);
  const [hello, closing] = greetings[tone];
  return {
    subject,
    body: `${hello} ${recipient_name},\n\n${message}\n\n${closing},\n[Your name]`,
  };
}
