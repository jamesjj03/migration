# Jarvis v0.2

Private local-first brain loop for James Johnson.

## Run

```bash
npm install --cache .npm-cache
npm run dev -- --port 3107
```

Open `http://localhost:3107`.

## Keys

Create `.env.local` from `.env.local.example`.

```bash
JARVIS_AI_PROVIDER=openai
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
```

Keys are used only by server routes.

## Bulk Import

Paste large ChatGPT logs into `Bulk Chat Import`.

Jarvis will:

- save the raw import locally
- chunk the transcript
- summarize chunks when an API key exists
- synthesize a Life Read
- update memory layers
- keep actions behind policy

For very large exports, use chunking. A million words is possible, but should be processed in batches or through a JSON/file importer next.

## Safety

Jarvis recommends and queues. It does not execute dangerous actions. Proposed actions pass through `checkAction()`.
