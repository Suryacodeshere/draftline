import { z } from 'zod';

const singleLine = (limit: number) => z.string()
  .regex(/^[^\p{Cc}\u2028\u2029]*$/u)
  .trim().min(1).max(limit);

// Allow ordinary paragraph breaks and tabs, but no other control characters.
const paragraph = z.string()
  .regex(/^[^\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]*$/u)
  .trim().min(1);

export const tones = ['professional', 'friendly', 'formal', 'empathetic'] as const;

export const emailRequest = z.strictObject({
  purpose: paragraph.max(1000),
  recipient_name: singleLine(80),
  tone: z.string().trim().toLowerCase()
    .pipe(z.enum(tones)),
});

export const generatedContent = z.strictObject({
  subject: singleLine(120),
  message: paragraph.max(2000).refine(value => value.split(/\s+/u).length <= 100),
});

export type EmailRequest = z.infer<typeof emailRequest>;
export type Content = z.infer<typeof generatedContent>;
