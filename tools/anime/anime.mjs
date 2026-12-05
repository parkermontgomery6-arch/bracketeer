// Anime openings & endings from YouTube's public search pages, checked with the Data API.
// usage: node anime.mjs anime.txt anime-state.json
import fs from "node:fs";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { personScore } = require("./people.cjs");
const [, , listFile, stateFile] = process.argv;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const curl = (url, extra = []) =>
  new Promise((res) =>
    execFile("curl", ["-s", "-m", "25", "-w", "\n%{http_code}", "-A", UA, ...extra, url], { maxBuffer: 1 << 27 }, (e, out) => {
      if (e) return res({ code: 0, body: "" });
      const i = out.lastIndexOf("\n");
      res({ code: Number(out.slice(i + 1)), body: out.slice(0, i) });
    })
  );
async function search(q) {
  // EgQQARgB = videos under 4 minutes
  const url = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q) + "&sp=EgQQARgB&hl=en&gl=US";
  for (let a = 0; a < 3; a++) {
    const { code, body } = await curl(url, ["-H", "Accept-Language: en-US", "-H", "Cookie: CONSENT=YES+1; SOCS=CAI"]);
    const m = code === 200 && body.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (m) {
      const out = [];
      const walk = (n) => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n.videoRenderer?.videoId) {
          const v = n.videoRenderer;
          out.push({ videoId: v.videoId, title: v.title?.runs?.map((r) => r.text).join("") || "", length: v.lengthText?.simpleText || "" });
          return;
        }
        for (const k in n) walk(n[k]);
      };
      try { walk(JSON.parse(m[1])); } catch {}
      return out;
    }
    await sleep(2000 * (a + 1));
  }
  return null;
}
const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["the", "of", "and", "a", "an", "to", "in", "on", "no", "wa", "ga", "anime", "netflix", "x"]);
const toks = (s) => norm(s.replace(/\(.*?\)/g, "")).split(" ").filter((w) => w && !STOP.has(w) && w.length >= 2);
const BAD = /\b(cover|covers|remix|reaction|reacts|piano|guitar|violin|drum|drums|orchestra|orchestral|acoustic|live|concert|amv|mad|fan ?made|fanmade|edit|nightcore|slowed|reverb|sped up|8 ?bit|lofi|lo fi|hour|hours|loop|extended|full version|full song|tv size full|karaoke|instrumental|off vocal|tutorial|how to|ranking|top \d+|tier|review|every|all openings|all endings|compilation|medley|mashup|parody|abridged|english cover|english ver|but|vs|minecraft|roblox|fortnite|ai|meme|shorts|trailer|teaser|pv|promotional|announcement|asmr|game|ost|soundtrack|bgm|ytp|dance|choreography|cosplay|irl|real life|lyric video by|fandub|dub)\b/;
const KIND = (t) => (/\b(ending|endings|ed\s?\d*|ed)\b/.test(t) ? "ending" : /\b(opening|openings|op\s?\d*|op|intro)\b/.test(t) ? "opening" : null);
const secs = (s) => (s ? s.split(":").reduce((a, p) => a * 60 + +p, 0) : null);

const anime = [...new Set(fs.readFileSync(listFile, "utf8").split("\n").map((l) => l.trim()).filter(Boolean))];
const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : { done: {}, cands: [] };
const seenIds = new Set(st.cands.map((c) => c.videoId));
const todo = anime.filter((a) => !st.done[a]);
console.log(`anime ${anime.length}, todo ${todo.length}`);
let i = 0;
async function worker() {
  while (i < todo.length) {
    const a = todo[i++];
    const at = toks(a);
    let n = 0;
    for (const q of [`${a} opening`, `${a} ending`, `${a} creditless opening`, `${a} creditless ending`, `${a} op`, `${a} ed`]) {
      const res = await search(q);
      if (!res) continue;
      for (const r of res) {
        if (seenIds.has(r.videoId)) continue;
        const t = norm(r.title);
        const s = secs(r.length);
        if (s == null || s < 50 || s > 200) continue; // TV-size OP/ED is ~1:30
        if (BAD.test(t)) continue;
        const kind = KIND(t);
        if (!kind) continue;
        const hits = at.filter((w) => (" " + t + " ").includes(" " + w + " ")).length;
        if (!at.length || hits / at.length < 0.7) continue;
        seenIds.add(r.videoId);
        st.cands.push({ anime: a, kind, videoId: r.videoId, title: r.title, length: r.length });
        n++;
      }
      await sleep(250);
    }
    st.done[a] = n;
    fs.writeFileSync(stateFile, JSON.stringify(st));
    process.stdout.write(`\r  ${Object.keys(st.done).length}/${anime.length} anime · ${st.cands.length} candidates`);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
fs.writeFileSync(stateFile, JSON.stringify(st));
console.log(`\ncandidates: ${st.cands.length}`);
