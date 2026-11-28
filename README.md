# LOT61 Digital Barista — Gemini starter

Mobile-first open-conversation coffee Q&A using the LOT61 knowledge base and Gemini API.

## Included
- `public/index.html` — customer-facing chat
- `api/chat.js` — server-side Gemini API endpoint
- `lot61_digital_barista.json` — LOT61 coffee and brew knowledge
- `vercel.json` — Vercel function configuration
- `.env.example` — safe environment-variable template

## Deploy
1. Import this folder into a Vercel project (normally via a Git repository).
2. In Vercel → Project Settings → Environment Variables, add `GEMINI_API_KEY` with your private Gemini key.
3. Optionally add `GEMINI_MODEL` = `gemini-3.1-flash-lite`.
4. Deploy and test the chat page.

## Local development
Install Node.js 20+ and Vercel CLI (`npm i -g vercel`), copy `.env.example` to `.env`, add your key, then run `vercel dev`.

## Security and free-tier notes
Never put the API key in browser code, a public repository, a QR code, or customer-facing content. The default model is currently listed by Google with free-tier input and output tokens, subject to usage limits and model availability. Google states that free-tier content may be used to improve its products; do not submit customer personal information.

Before public launch, confirm the live coffee catalogue and availability, test the documented recipe discrepancies, add a privacy notice and rate limiting, and test on mobile devices.
