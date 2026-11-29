// Bracketeer: "this or that" video bracket generator.
// Claude picks the contestants, YouTube supplies real, embeddable videos.
import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// The SDK also picks up `ant auth login` profiles, so try to build a client
// even if ANTHROPIC_API_KEY is unset; fall back to search-only mode on failure.
let claude = null;
try {
  claude = new Anthropic();
} catch {
  claude = null;
}
let aiAvailable = !!claude && !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);

// ---------- YouTube lookup (no API key needed) ----------

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const searchCache = new Map();
const embedCache = new Map();

function findVideoRenderers(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) findVideoRenderers(n, out);
    return;
  }
  if (node.videoRenderer && node.videoRenderer.videoId) {
    const v = node.videoRenderer;
    out.push({
      videoId: v.videoId,
      title: v.title?.runs?.map((r) => r.text).join("") || v.title?.simpleText || "",
      channel: v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || "",
      length: v.lengthText?.simpleText || "",
      views: v.shortViewCountText?.simpleText || v.viewCountText?.simpleText || "",
    });
    return;
  }
  for (const k in node) findVideoRenderers(node[k], out);
}

async function youtubeSearch(query) {
  const key = query.toLowerCase().trim();
  if (searchCache.has(key)) return searchCache.get(key);
  // sp=EgIQAQ%3D%3D restricts results to videos (no channels/playlists/shorts shelves)
  const url =
    "https://www.youtube.com/results?search_query=" +
    encodeURIComponent(query) +
    "&sp=EgIQAQ%253D%253D&hl=en";
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: "CONSENT=YES+1; SOCS=CAI",
    },
  });
  if (!res.ok) throw new Error(`YouTube search failed (${res.status})`);
  const html = await res.text();
  let results = [];
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.*?\});/s);
  if (m) {
    try {
      findVideoRenderers(JSON.parse(m[1]), results);
    } catch {
      /* fall through to regex */
    }
  }
  if (!results.length) {
    const ids = [...new Set([...html.matchAll(/"videoId":"([\w-]{11})"/g)].map((x) => x[1]))];
    results = ids.map((videoId) => ({ videoId, title: "", channel: "", length: "", views: "" }));
  }
  // de-dupe
  const seen = new Set();
  results = results.filter((r) => (seen.has(r.videoId) ? false : seen.add(r.videoId)));
  searchCache.set(key, results);
  return results;
}

// oEmbed answers 401/403 for videos whose owner disabled embedding.
async function isEmbeddable(videoId) {
  if (embedCache.has(videoId)) return embedCache.get(videoId);
  let ok = false;
  try {
    const r = await fetch(
      "https://www.youtube.com/oembed?format=json&url=" +
        encodeURIComponent("https://www.youtube.com/watch?v=" + videoId),
      { headers: { "User-Agent": UA } }
    );
    ok = r.ok;
  } catch {
    ok = false;
  }
  embedCache.set(videoId, ok);
  return ok;
}

function parseLengthSeconds(s) {
  if (!s) return null;
  return s.split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
}

async function firstEmbeddable(results, exclude, maxCheck = 5) {
  // skip Shorts-length clips and very long compilations when we have the info
  const candidates = results
    .filter((r) => !exclude.has(r.videoId))
    .filter((r) => {
      const sec = parseLengthSeconds(r.length);
      return sec == null || (sec >= 45 && sec <= 60 * 60 * 3);
    })
    .slice(0, maxCheck);
  const checks = await Promise.all(candidates.map((c) => isEmbeddable(c.videoId)));
  return candidates.find((_, i) => checks[i]) || null;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx], idx);
      } catch {
        out[idx] = null;
      }
    }
  });
  await Promise.all(workers);
  return out;
}

// ---------- Claude: pick the contestants ----------

const BracketPlan = z.object({
  title: z.string().describe("Short, punchy name for this bracket, e.g. 'Greatest Video Game OSTs'"),
  tagline: z.string().describe("One sentence describing what the player is choosing between"),
  contestants: z.array(
    z.object({
      name: z.string().describe("Display name of the contestant, e.g. 'Gerudo Valley'"),
      detail: z.string().describe("Short context line, e.g. 'The Legend of Zelda: Ocarina of Time (1998)'"),
      query: z
        .string()
        .describe("A precise YouTube search query that will surface the official or best full-length video for this contestant"),
    })
  ),
});

class PlanError extends Error {}

async function planWithClaude(prompt, count) {
  const response = await claude.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(BracketPlan) },
    system:
      "You design 'this or that' elimination brackets (like uwufufu world cups) where every contestant is a YouTube video the player watches before choosing. " +
      "Pick contestants that are well known, distinct from each other, and genuinely fun to pit against each other. " +
      "Mix eras, creators and styles so early rounds are not lopsided. Never repeat a contestant. " +
      "Each search query should name the exact song/clip/video plus its source and creator (add words like 'official', 'OST', 'full' where they help), so the first YouTube result is the right full video, not a reaction, cover or short.",
    messages: [
      {
        role: "user",
        content: `Bracket request: "${prompt}"\n\nReturn exactly ${count} contestants.`,
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new PlanError("Claude declined this bracket topic. Try rephrasing it.");
  const plan = response.parsed_output;
  if (!plan || !plan.contestants?.length) throw new PlanError("Claude returned no contestants.");
  return plan;
}

// ---------- API ----------

app.get("/api/status", (_req, res) => res.json({ ai: aiAvailable }));

app.get("/api/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.status(400).json({ error: "Type something to search for." });
  try {
    const results = (await youtubeSearch(q)).slice(0, 12);
    res.json({ results });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.post("/api/generate", async (req, res) => {
  const prompt = String(req.body.prompt || "").trim().slice(0, 300);
  const size = [4, 8, 16, 32, 64].includes(Number(req.body.size)) ? Number(req.body.size) : 16;
  if (!prompt) return res.status(400).json({ error: "Describe what the bracket should be about." });

  try {
    let title = prompt;
    let tagline = `Pick your favorite. ${size} enter, one wins.`;
    let entries = [];
    let mode = "search";

    if (claude) {
      try {
        // ask for a few spares in case some videos can't be found or embedded
        const plan = await planWithClaude(prompt, Math.ceil(size * 1.25));
        title = plan.title;
        tagline = plan.tagline;
        mode = "ai";
        const used = new Set();
        const resolved = await mapLimit(plan.contestants, 6, async (c) => {
          const results = await youtubeSearch(c.query);
          const hit = await firstEmbeddable(results, used);
          if (!hit || used.has(hit.videoId)) return null;
          used.add(hit.videoId);
          return { name: c.name, detail: c.detail, ...hit };
        });
        entries = resolved.filter(Boolean);
      } catch (e) {
        if (e instanceof PlanError) {
          console.warn(e.message, "Falling back to search-only for this bracket.");
        } else if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || !(e instanceof Anthropic.APIError)) {
          // bad or missing credentials: stop trying Claude for this run
          aiAvailable = false;
          claude = null;
          console.warn("Claude unavailable (" + e.message + "); using search-only mode.");
        } else {
          console.warn("Claude request failed, falling back to search-only:", e.message);
        }
      }
    }

    if (entries.length < size) {
      // Search-only mode: pull from several phrasings of the prompt.
      const variants = [prompt, `best ${prompt}`, `${prompt} top`, `${prompt} classic`, `${prompt} popular`, `${prompt} iconic`];
      const used = new Set(entries.map((e) => e.videoId));
      for (const v of variants) {
        if (entries.length >= size) break;
        const results = await youtubeSearch(v);
        const fresh = results.filter((r) => !used.has(r.videoId));
        const checks = await mapLimit(fresh.slice(0, size * 2), 8, (r) => isEmbeddable(r.videoId));
        fresh.slice(0, size * 2).forEach((r, i) => {
          if (checks[i] && entries.length < size && !used.has(r.videoId)) {
            used.add(r.videoId);
            entries.push({ name: r.title, detail: r.channel, ...r });
          }
        });
      }
    }

    // keep the largest power of two we can fill
    let n = 1;
    while (n * 2 <= Math.min(entries.length, size)) n *= 2;
    if (n < 2) return res.status(502).json({ error: "Couldn't find enough playable videos for that. Try a broader topic." });
    entries = entries.slice(0, n);

    res.json({ title, tagline, mode, items: entries });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || "Something went wrong building the bracket." });
  }
});

app.listen(PORT, () => {
  console.log(`\n  Bracketeer running at http://localhost:${PORT}`);
  console.log(aiAvailable ? "  Claude: on (contestants picked by AI)\n" : "  Claude: off (search-only mode; set ANTHROPIC_API_KEY to enable)\n");
});
