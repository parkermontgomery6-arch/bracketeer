// Adds SiIvaGunner's older uploads (before the API's 20,000-upload listing limit) to the
// SiIvaGunner tab, using the YouTube Data API search endpoint month by month, most-viewed first.
// Each month stops once results drop below MIN_VIEWS. Resumable: progress lives in tools/data/.
// The API key is added to requests by the session's network proxy (header X-Goog-Api-Key).
//
// usage (from the repo root): node tools/siiva-older.mjs
import fs from "node:fs";
import { execFile } from "node:child_process";

const CHANNEL = "UC9ecwl3FTG66jIKA9JRDtmg";
const START = "2016-01-01"; // channel's first uploads
const END = "2023-04-21"; // newest upload already covered by the uploads listing
const MIN_VIEWS = 8000;
const MAX_SECONDS = 3600;
const KEEP_LONG = /\b(elf|ytp|21)\b/i; // over-an-hour videos kept only with these words
const STATE = "tools/data/siiva-older-state.json";
const OUT = "docs/data/siivagunner.json";
const API = "https://www.googleapis.com/youtube/v3";

const curl = (url) =>
  new Promise((res) =>
    execFile("curl", ["-s", "-m", "40", "-w", "\n%{http_code}", url], { maxBuffer: 1 << 26 }, (e, out) => {
      if (e) return res({ code: 0, body: "" });
      const i = out.lastIndexOf("\n");
      res({ code: Number(out.slice(i + 1)), body: out.slice(0, i) });
    })
  );
const secs = (d) => {
  const m = (d || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
};
const fmt = (n) => (n >= 3600 ? `${Math.floor(n / 3600)}:${String(Math.floor((n % 3600) / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`);

// ---- state ----
function monthWindows() {
  const out = [];
  let d = new Date(START + "T00:00:00Z");
  const end = new Date(END + "T00:00:00Z");
  while (d < end) {
    const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    out.push({ after: d.toISOString(), before: (next < end ? next : end).toISOString(), token: "", done: false, pages: 0 });
    d = next;
  }
  return out;
}
fs.mkdirSync("tools/data", { recursive: true });
const st = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { windows: monthWindows(), found: {}, unitsUsed: 0 };
const save = () => fs.writeFileSync(STATE, JSON.stringify(st));

class Quota extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, cost) {
  let r = await curl(`${API}/${path}`);
  // per-minute search limit: wait it out and retry
  for (let a = 0; a < 6 && r.code === 429; a++) {
    await sleep(65000);
    r = await curl(`${API}/${path}`);
  }
  if ((r.code === 403 || r.code === 429) && /quota/i.test(r.body)) throw new Quota();
  if (r.code !== 200) throw new Error(`API ${r.code}: ${r.body.slice(0, 160)}`);
  st.unitsUsed += cost;
  return JSON.parse(r.body);
}

// ---- search ----
let quotaHit = false;
try {
  for (let wi = 0; wi < st.windows.length; wi++) {
    const w = st.windows[wi];
    if (w.done) continue;
    while (!w.done) {
      const q = `search?part=id&channelId=${CHANNEL}&type=video&order=viewCount&maxResults=50&publishedAfter=${w.after}&publishedBefore=${w.before}${w.token ? "&pageToken=" + w.token : ""}`;
      const s = await api(q, 100);
      const ids = (s.items || []).map((x) => x.id.videoId).filter(Boolean);
      let minViews = Infinity;
      if (ids.length) {
        const v = await api(`videos?part=snippet,contentDetails,statistics,status&maxResults=50&id=${ids.join(",")}`, 1);
        for (const x of v.items || []) {
          const views = Number(x.statistics?.viewCount || 0);
          minViews = Math.min(minViews, views);
          st.found[x.id] = { t: x.snippet.title, views, dur: x.contentDetails?.duration || "", emb: x.status?.embeddable !== false };
        }
      }
      w.pages++;
      w.token = s.nextPageToken || "";
      // search returns at most ~500 per query: if a month is still above the view line at that point, split it
      if (w.token && w.pages >= 10 && minViews >= MIN_VIEWS) {
        const mid = new Date((Date.parse(w.after) + Date.parse(w.before)) / 2).toISOString();
        st.windows.splice(wi + 1, 0, { after: w.after, before: mid, token: "", done: false, pages: 0 }, { after: mid, before: w.before, token: "", done: false, pages: 0 });
        w.done = true;
        w.split = true;
      } else if (!w.token || minViews < MIN_VIEWS || !ids.length) w.done = true;
      save();
    }
    process.stdout.write(`\r  ${st.windows.filter((x) => x.done).length}/${st.windows.length} months · ${Object.keys(st.found).length} videos seen · ${st.unitsUsed} units used`);
  }
} catch (e) {
  if (e instanceof Quota) quotaHit = true;
  else throw e;
} finally {
  save();
}

// ---- merge into the tab ----
const current = JSON.parse(fs.readFileSync(OUT, "utf8"));
const have = new Set(current.map((x) => x[2]));
let added = 0;
for (const [id, v] of Object.entries(st.found)) {
  if (have.has(id) || v.views < MIN_VIEWS || !v.emb) continue;
  const n = secs(v.dur);
  if (n > MAX_SECONDS && !KEEP_LONG.test(v.t)) continue;
  const i = v.t.lastIndexOf(" - ");
  current.push([i > 0 ? v.t.slice(0, i).trim() : v.t, i > 0 ? v.t.slice(i + 3).trim() : "", id, fmt(n)]);
  have.add(id);
  added++;
}
fs.writeFileSync(OUT, JSON.stringify(current));
const left = st.windows.filter((x) => !x.done).length;
console.log(`\nadded ${added} older videos; tab now has ${current.length}. ${left ? `${left} months left${quotaHit ? " (daily quota reached, continue tomorrow)" : ""}` : "All older months done."}`);
