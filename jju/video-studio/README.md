# JJU Video Studio

Standalone local video studio for turning JJ University books, series, paths, and tags into short vertical marketing videos.

## Run

```powershell
npm install
npm run dev
```

Open:

```text
http://localhost:3000
```

## Optional AI

Without an API key, draft scripts and caption-only renders still work locally.

For AI script drafts and TTS, add:

```env
OPENAI_API_KEY=...
```

Optional overrides:

```env
JJU_SCRIPT_MODEL=gpt-5-mini
JJU_TTS_MODEL=gpt-4o-mini-tts
JJU_TTS_VOICE=alloy
```

## Local Storage

Generated drafts, audio, and MP4 renders are written under:

```text
public/video-studio/
```
