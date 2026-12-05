// Check anime candidates with the Data API, drop covers, keep one upload per OP/ED, write category items.
// usage: node anime-build.mjs anime-state.json anime-meta.json out.json
import fs from "node:fs";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { personScore } = require("./people.cjs");
const [, , stateFile, metaFile, outFile] = process.argv;
const MIN_VIEWS = 20000;
const curl = (url) =>
  new Promise((res) =>
    execFile("curl", ["-s", "-m", "40", "-w", "\n%{http_code}", url], { maxBuffer: 1 << 26 }, (e, out) => {
      if (e) return res({ code: 0, body: "" });
      const i = out.lastIndexOf("\n");
      res({ code: Number(out.slice(i + 1)), body: out.slice(0, i) });
    })
  );
const st = JSON.parse(fs.readFileSync(stateFile, "utf8"));
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : {};
const ids = st.cands.map((c) => c.videoId).filter((id) => !meta[id]);
for (let i = 0; i < ids.length; i += 50) {
  const b = ids.slice(i, i + 50);
  const r = await curl(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,status,contentDetails&maxResults=50&id=${b.join(",")}`);
  if (r.code !== 200) { console.log("API", r.code); continue; }
  const got = new Set();
  for (const v of JSON.parse(r.body).items || []) {
    got.add(v.id);
    meta[v.id] = { t: v.snippet.title, c: v.snippet.channelTitle, d: (v.snippet.description || "").slice(0, 1500), g: (v.snippet.tags || []).slice(0, 30), views: Number(v.statistics?.viewCount || 0), emb: v.status?.embeddable !== false };
  }
  for (const id of b) if (!got.has(id)) meta[id] = { gone: true };
}
fs.writeFileSync(metaFile, JSON.stringify(meta));

const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const numOf = (t, kind) => {
  const m = norm(t).match(kind === "opening" ? /\b(?:opening|op)\s?(\d{1,2})\b/ : /\b(?:ending|ed)\s?(\d{1,2})\b/);
  return m ? Number(m[1]) : null;
};
const TECH = /\b(4k|8k|60 ?fps|uhd|hd|fhd|1080p|720p|2160p|creditless|textless|clean|nc ?op|nc ?ed|non ?credit|official|viz|crunchyroll|netflix|funimation|aniplex|muse asia|ani-one|toho animation|subbed|sub|eng sub|english sub|full|tv size|tv ver|season \d+|s\d|reupload|bd|blu-?ray|remastered|new)\b/gi;
const songOf = (t, anime) => {
  const q = t.match(/[「『"“]([^」』"”]{2,60})[」』"”]/);
  if (q && !TECH.test(q[1]) && norm(q[1]) !== "creditless") return q[1].trim();
  TECH.lastIndex = 0;
  const parts = t.replace(/\(.*?\)|\[.*?\]|【.*?】/g, " ").split(/\s*[-–—|•/]\s*/).map((p) => p.replace(TECH, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const at = norm(anime).split(" ").filter((w) => w.length > 2);
  const ok = parts.filter((p) => {
    const n = norm(p);
    if (!n || n.length < 2) return false;
    if (/^(opening|ending|op|ed)( \d+)?$/.test(n)) return false;
    if (/\b(opening|ending)\b/.test(n) && at.some((w) => n.includes(w))) return false; // "Naruto Opening 3"
    if (at.length && at.filter((w) => n.includes(w)).length / at.length >= 0.6) return false; // the show's name
    return true;
  });
  return ok.length ? ok[ok.length > 1 ? 1 : 0].replace(/^by\s+/i, "") : "";
};
const drop = { gone: 0, blocked: 0, lowViews: 0, cover: 0, dupe: 0 };
const best = new Map();
for (const c of st.cands) {
  const m = meta[c.videoId];
  if (!m || m.gone) { drop.gone++; continue; }
  if (!m.emb) { drop.blocked++; continue; }
  if (m.views < MIN_VIEWS) { drop.lowViews++; continue; }
  if (personScore(m, c.anime).cover) { drop.cover++; continue; }
  if (/\b(version|paint|painted|comparison|scene|perspectives?|espanol|español|latino|castellano|portugues|french|german|italiano|ingles|dub|dubbed|fandub|parody|fan|redraw|redrawn|remake|recreated|recreation|animatic|manga|side by side|vs|but|era|episode|ep \d+|reaction|lyrics?|letra|karaoke|amv|edit|mmd|3d|minecraft|roblox|gacha|meme|tiktok|shorts|trailer|pv|teaser|preview)\b/i.test(m.t.replace(/creditless|textless/gi, ""))) { drop.fan = (drop.fan || 0) + 1; continue; }
  if (/実写|live action|live-action/i.test(m.t)) { drop.fan = (drop.fan || 0) + 1; continue; }
  // opening or ending, from the video's own title (incl. Japanese)
  const tl = m.t.toLowerCase();
  const posOp = tl.search(/opening|\bop\b|\bop\s?\d|オープニング|ncop|ノンクレジットop/);
  const posEd = tl.search(/ending|\bed\b|\bed\s?\d|エンディング|nced|ノンクレジットed/);
  if (posOp >= 0 && (posEd < 0 || posOp < posEd)) c.kind = "opening";
  else if (posEd >= 0) c.kind = "ending";
  const num = numOf(m.t, c.kind);
  const song = songOf(m.t, c.anime);
  const key = `${c.anime}|${c.kind}|${num ?? "s:" + norm(song).slice(0, 30)}`;
  const prev = best.get(key);
  if (prev && prev.views >= m.views) { drop.dupe++; continue; }
  if (prev) drop.dupe++;
  best.set(key, { ...c, num, song, views: m.views, t: m.t });
}
const rows = [...best.values()].sort((a, b) => a.anime.localeCompare(b.anime) || a.kind.localeCompare(b.kind) || (a.num ?? 99) - (b.num ?? 99));
const items = rows.map((r) => {
  const label = `${r.kind === "opening" ? "OP" : "ED"}${r.num ? " " + r.num : ""}`;
  const generic = /^(anime|ending tv|ending|opening|op theme song|theme song|intro|outro|tv|tv size|full|song|op|ed|season)( \d+)?$/i;
  const usable = r.song && r.song.length >= 4 && r.song.length <= 60 && /[a-z]/i.test(r.song) && norm(r.song) !== norm(r.anime) && !generic.test(norm(r.song)) && !/\b(intro|opening|ending)\b/i.test(r.song);
  const name = usable ? r.song : `${r.anime} ${label}`;
  return { name, detail: r.anime, videoId: r.videoId, length: r.length, type: r.kind, label };
});
fs.writeFileSync(outFile, JSON.stringify(items));
const per = {};
for (const it of items) per[it.detail] = (per[it.detail] || 0) + 1;
console.log("dropped", JSON.stringify(drop), "→ kept", items.length, "| openings", items.filter((x) => x.type === "opening").length, "endings", items.filter((x) => x.type === "ending").length, "| anime with tracks", Object.keys(per).length);
