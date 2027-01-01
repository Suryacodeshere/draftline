# Draftline

[Try the live composer](https://draftline-lake.vercel.app/) · [Open Swagger UI](https://draftline-lake.vercel.app/api-docs) · [OpenAPI schema](https://draftline-lake.vercel.app/openapi.json)

To try it without setup, enter a name, choose **Delivery delay** and a tone, then click **Generate email**. Use fictional details. The live demo sends the purpose and tone to Gemini.

Draftline turns a purpose, recipient name and tone into a plain-text email draft. It runs as one Node.js service with an Express API, a browser composer and an interactive Swagger reference. The user reviews, edits and copies the result. There is no sending or draft storage.

## Run locally

Use **Node.js 22.9.0 or newer** and npm. From the project root, install the locked dependencies and run the offline tests.

```sh
npm ci --ignore-scripts
npm test
```

### Generate real drafts with Gemini

1. Copy `.env.example` to `.env` in the project root. In PowerShell use `Copy-Item .env.example .env` if the file does not exist. On macOS or Linux use `cp -n .env.example .env`.
2. Set `GEMINI_API_KEY` in the local file using a key from [Google AI Studio](https://aistudio.google.com/apikey). Never commit this file. Use an available model with structured output support.
3. Run `npm start` and open [the composer](http://127.0.0.1:3000/). The status should read **Gemini live**. For a direct request, open [Swagger UI](http://127.0.0.1:3000/api-docs), select **Try it out**, edit the JSON and click **Execute**.

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Required by the live server. A missing key stops startup. |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash-lite`. |
| `PORT` | Defaults to `3000` on `127.0.0.1`. |
| `APP_HOST` | Defaults to `127.0.0.1` locally. Render sets it to `0.0.0.0`. |

For a one-request check, run `npm run check:live`. It calls the real model with a fictional example and prints the timing event and draft. It can consume provider quota. Verify that the draft apologises without inventing a delivery date. A model response can vary between requests.

### Try the interface without a key

Run `npm run preview` instead of starting the live server. Open the same local links. **Sample mode** uses three fixed purposes and four tone variants from `examples/preview.mjs`. Change the name, select a purpose and tone, and generate a sample. Custom purposes and regeneration require live mode. The preview never contacts Gemini. The live server never falls back to samples.

## API

`POST /api/v1/emails/generate` accepts a JSON object containing exactly the three fields below. Use uncompressed UTF-8 JSON up to 8 KiB.

| Field | Accepted values |
| --- | --- |
| `purpose` | 1–1,000 characters after trimming. Paragraph breaks are allowed. |
| `recipient_name` | 1–80 characters after trimming. Unicode names are supported. No line breaks. |
| `tone` | `professional`, `friendly`, `formal` or `empathetic`. Case and surrounding spaces are normalized. |

Example request for either mode, using a POSIX shell.

```sh
curl -X POST http://127.0.0.1:3000/api/v1/emails/generate \
  -H 'Content-Type: application/json' \
  -d '{"purpose":"Follow up on the proposal we sent and ask if the customer has any questions or would like to schedule a call.","recipient_name":"Priya","tone":"friendly"}'
```

PowerShell equivalent

```powershell
$body = @{
  purpose = 'Follow up on the proposal we sent and ask if the customer has any questions or would like to schedule a call.'
  recipient_name = 'Priya'
  tone = 'friendly'
} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/v1/emails/generate' -Method Post -ContentType 'application/json' -Body $body
```

**200 OK**, reproducible in sample mode

```json
{
  "subject": "Following up on our proposal",
  "body": "Hi Priya,\n\nHave you had a chance to look over our proposal? I’d be happy to answer any questions or find a time for a quick call.\n\nBest,\n[Your name]"
}
```

Replace `[Your name]` and verify the draft before using it. Each response includes `X-Request-Id`, `X-Draft-Mode` and `Cache-Control: no-store`. The OpenAPI document is available at [openapi.json](http://127.0.0.1:3000/openapi.json).

### Errors

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Check purpose, recipient_name and tone. Send only these three fields.",
    "fields": ["tone"]
  }
}
```

| HTTP | Cause | Action |
| --- | --- | --- |
| 400 | Invalid fields, malformed JSON or unsupported preview purpose | Check the request against the schema or use a sample. |
| 413 / 415 | Oversized request or unsupported content type or encoding | Shorten the request or use uncompressed JSON. |
| 502 | Malformed or incomplete AI output | Review the purpose and retry. |
| 503 | Network, key, model availability or quota issue | Check the provider status code in the log and verify configuration. |
| 504 | The provider exceeded 15 seconds | Retry manually. |
| 500 | Unexpected application error | Use the request ID for diagnosis. |

## Architecture

```mermaid
flowchart TD
  A[Browser, Swagger or curl] --> B[Express and JSON parser]
  B --> C[Controller and Zod validation]
  C -->|Invalid| D[HTTP error]
  C -->|Valid| E[Email service]
  E -->|Purpose and tone| F[Gemini adapter]
  F --> G[Gemini Interactions API]
  G --> F
  F -->|Validated subject and message| E
  F -->|Duration and outcome| H[JSON log]
  E -->|Greeting and sign-off added| I[Subject and body]
  I --> A
```

- **HTTP**. `src/app.js` wires Express routes, static assets and error handling. `src/email/controller.ts` validates input before generation.
- **Email composition**. `src/email/service.ts` passes only purpose and tone to the generator. Adding the recipient locally preserves the supplied spelling and keeps that field out of the prompt. Details included in the purpose still go to Gemini.
- **Prompt design**. `src/email/prompt.ts` selects a tone-specific instruction. The prompt separates the input JSON from the writing rules. It asks for plain language, no greetings or signature, and no unsupported facts, prices, dates or promises. Users should still check factual accuracy.
- **Provider**. `src/ai/gemini.ts` uses Node fetch with a single 15-second deadline, structured output and `store: false`. Zod checks the model response for a one-line subject up to 120 characters and a message up to 100 words and 2,000 characters. An unusable response fails explicitly. No automatic retries.
- **Observability**. Each provider attempt emits a JSON event on stdout in a `finally` block. The timer covers the provider request, response read and validation. Logs omit names, prompts, drafts, API keys and raw provider errors.

Illustrative event

```json
{"event":"ai.call","request_id":"f0d55245-79e8-4eca-ad20-b4c519ef726c","model":"gemini-3.5-flash-lite","outcome":"success","duration_ms":834,"upstream_status":200}
```

## Verification and limits

`npm test` builds the project and runs Node tests against the local HTTP stack with a simulated provider transport. Coverage includes input limits, Unicode names, concurrency, log privacy, timeouts, malformed outputs, unavailable providers and Swagger examples. This suite requires no API key and does not assess live model quality.

## Deployment

### Vercel

Import the repository with the Other preset. Set `GEMINI_API_KEY` as a server environment variable and deploy. The build compiles TypeScript. The function in `api/draft.js` exports the same Express app as the local service. The composer is at `/` and Swagger UI is at `/api-docs`. Public requests use the configured Gemini project.

### Render

The included `render.yaml` runs the composer, Swagger UI and Express API together on one web service. The local server still listens only on loopback by default.

1. Connect the source repository through [Render Blueprints](https://render.com/docs/infrastructure-as-code). Keep `.env` out of the repository.
2. Supply `GEMINI_API_KEY` in the host's secret prompt. The blueprint selects the free web service plan. Anyone with the public URL can generate drafts against the configured Gemini project. The application does not throttle requests.
3. Open the service URL and `/api-docs`. Submit a fictional example and verify the response and matching request ID in the logs. The host checks `/config.json` without calling Gemini, so a successful health check alone does not verify the key.

[Google Interactions API](https://aistudio.google.com/api-reference/interactions-api/create-interaction) · [Structured output](https://ai.google.dev/gemini-api/docs/structured-output) · [Model details](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)
