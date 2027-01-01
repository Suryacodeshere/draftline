# Draftline

Draftline uses Gemini to write short customer emails from a purpose, a recipient’s name and a tone.

## Run locally

1. Install Node.js 22.9 or later and run `npm ci` in the project folder.
2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to your Gemini API key.
3. Run `npm start` and open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## API example

Send a JSON request to `POST /api/v1/emails/generate` with `Content-Type: application/json`.

```json
{
  "purpose": "Thank the customer for their feedback on checkout.",
  "recipient_name": "Priya",
  "tone": "friendly"
}
```

Supported tones are `friendly`, `professional`, `formal` and `empathetic`.

**Sample response**

```json
{
  "subject": "Thanks for your feedback",
  "body": "Hi Priya,\n\nThanks for telling us about your checkout experience. We appreciate your time.\n\nBest,\n[Your name]"
}
```

## Prompt design

The prompt gives Gemini writing instructions for the selected tone and asks it to use only the facts in the purpose. It requests a subject line and a message of up to 100 words. The service adds the greeting and sign-off so the recipient’s name stays exactly as entered.
