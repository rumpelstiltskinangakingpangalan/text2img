# AI Image Generator

A small Next.js (App Router + TypeScript) app that generates an image from a text
prompt. No API keys, no secrets — it uses free, keyless image providers.

![Single-page UI: a prompt input, a Generate button, and the resulting image below.](https://image.pollinations.ai/prompt/placeholder)

## How it works

- A single page with a prompt input, a **Generate** button, a loading state, and
  the generated image below it.
- The browser posts the prompt to a **Next.js route handler** (`app/api/generate/route.ts`);
  the image providers are never called directly from the client.
- The route handler tries two free, keyless providers in order and streams the
  raw image bytes back, so every external request happens server-side:
  1. **[Pollinations.ai](https://pollinations.ai)** — fast and synchronous.
  2. **[AI Horde](https://aihorde.net)** — crowdsourced fallback using the
     anonymous API key `0000000000` (no account required). It can be slower
     because it waits in a shared queue.

> **Note:** Pollinations applies a per-IP rate limit. If it's busy, the app
> automatically falls back to AI Horde, which may take longer depending on
> volunteer worker availability.

## Run locally

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>.

## Project structure

```
app/
  api/generate/route.ts   # server-side image generation (provider fallback)
  globals.css             # styling
  layout.tsx              # root layout + metadata
  page.tsx                # the single-page UI (client component)
```

## Error handling

- Empty / whitespace-only prompts are rejected on both the client and server.
- Overly long prompts (> 1000 chars) are rejected.
- If every provider fails, the UI shows a clear error message instead of a
  broken image.
