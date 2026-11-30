# Bracketeer

**Play it:** https://parkermontgomery6-arch.github.io/bracketeer/ (the static version in `docs/`, served by GitHub Pages: pick a category or paste YouTube links; videos play in the page).

The rest of this README covers the optional Node server version, which can also generate brackets from any typed topic with Claude.

A "this or that" video bracket game. Type a topic ("video game OSTs", "anime openings", ...),
press **Build bracket**, and it makes a single-elimination bracket of full, playable YouTube videos.

## Put it online (Render, free)

1. Push this folder to a GitHub repo.
2. On https://render.com choose **New → Blueprint** and pick the repo. Render reads `render.yaml`.
3. Paste your `ANTHROPIC_API_KEY` when asked (optional), then deploy. You get a public `https://bracketeer-xxxx.onrender.com` link.

Free Render apps sleep when idle, so the first visit after a break takes about 30 seconds to load.

## Run it locally

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # optional, but makes brackets much better
npm start
```

Open http://localhost:3000.

- **With an API key:** Claude (claude-opus-5-5) picks well-known, distinct contestants for your topic and writes a precise
  YouTube search for each. The server finds the video and skips any that block embedding.
- **Without a key:** it builds the bracket straight from YouTube search results for your topic.

No YouTube API key is needed.

## Features
- 8 / 16 / 32 / 64 contestants; odd counts get first-round byes
- Full videos embedded side by side; playing one pauses the other
- Keyboard: `1`/`←` pick left, `2`/`→` pick right, `Z` undo
- Edit before playing: rename, swap a video (built-in YouTube search), add or remove contestants
- Results: champion, full bracket tree, and an all-time ranking (titles, win rate, record) across replays
- Saved library of your brackets, replay with new seeding, and share codes to send a bracket to a friend
