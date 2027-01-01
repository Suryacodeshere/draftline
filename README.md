# Draftline

Draftline uses Node.js, Express and Gemini to draft short customer emails. The API returns an editable subject and body without sending email.

[Live demo](https://draftline-lake.vercel.app/) · [Swagger UI](https://draftline-lake.vercel.app/api-docs)

## Environment setup

Use Node.js 22.9 or later with npm.

```sh
git clone https://github.com/Suryacodeshere/draftline.git
cd draftline
npm ci --ignore-scripts
```

1. Copy [`.env.example`](.env.example) to `.env` and set `GEMINI_API_KEY` to your Gemini API key. Keep `.env` private.
2. Optionally change `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) or `PORT` (default `3000`).
3. Run `npm start` and open the [local composer](http://127.0.0.1:3000/) or [Swagger UI](http://127.0.0.1:3000/api-docs).

After installation, two commands work without an API key.

- `npm run preview` starts the composer with three local templates.
- `npm test` builds the project and tests the API with simulated Gemini responses.

## API example

In Swagger UI, select **Try it out** and then **Execute** to run the **Delivery delay** example.

`POST /api/v1/emails/generate` · `Content-Type: application/json`

```json
{
  "purpose": "Apologise for a delayed delivery and let the customer know we will share an update as soon as tracking is available.",
  "recipient_name": "Priya",
  "tone": "professional"
}
```

All three fields are required. The [controller](src/email/controller.ts) rejects invalid fields with `400` before calling Gemini.

| Field | Accepted values |
| --- | --- |
| `purpose` | 1–1,000 characters |
| `recipient_name` | 1–80 characters on one line |
| `tone` | `professional`, `friendly`, `formal`, `empathetic` |

### Sample response (200 OK)

The live API returned this draft. Wording may vary.

```json
{
  "subject": "Update regarding your delayed delivery",
  "body": "Hello Priya,\n\nWe apologise for the delay with your delivery. We will share an update as soon as tracking is available.\n\nRegards,\n[Your name]"
}
```

## AI prompt design

- The [system prompt](src/email/prompt.ts) gives each tone a writing rule. Professional emails lead with the main point. Formal emails avoid contractions.
- Gemini receives the purpose and tone as JSON, separate from the instructions. The prompt tells Gemini to use only supplied facts. In the example above, the draft promises an update without inventing a delivery date.
- The prompt requests JSON with a one-line subject (up to 120 characters) and a message (up to 100 words). After [validation](src/email/schema.ts), the [email service](src/email/service.ts) adds the greeting and sign-off locally, keeping `recipient_name` out of the model input.

## AI response time logs

The [Gemini client](src/ai/gemini.ts) logs one `ai.call` event per attempt, including failures. Match the response's `X-Request-Id` header to `request_id` in the server logs to find `duration_ms` and `outcome`. Calls time out after 15 seconds.
