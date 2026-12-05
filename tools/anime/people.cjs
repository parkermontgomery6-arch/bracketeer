// Flags covers, live/performed versions and videos built around people on camera.
const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

// strong signs in the title (after the game's own name is removed)
const TITLE = /\b(cover|covers|covered|piano|pianist|guitar|guitarist|violin|viola|cello|flute|ocarina|harp|harmonica|accordion|ukulele|banjo|drum|drums|drummer|drumming|saxophone|sax|trumpet|trombone|clarinet|marimba|kalimba|music box|handpan|synthesia|orchestra|orchestral|orchestrated|symphonic|philharmonic|ensemble|quartet|choir|a ?cappella|acapella|vocal|vocals|vocalist|singing|sings|singer|fan lyrics|rap|rapper|arrangement|arranged|rearranged|remix|remixed|rendition|reimagined|tribute|live|concert|in concert|performance|performed|performs|playing|plays|played on|metal version|rock version|metal cover|epic version|jazz|jazzy|lofi|lo fi|acoustic|unplugged|official music video|music video|official mv|mv|vlog|reaction|reacts|duet|tutorial|lesson|how to play|sheet music|midi|8 ?bit|chiptune|nes remix|snes remix|ai cover|redux|reorchestrated|recreation|recreated|my version)\b/;
const OFFICIAL_VIDEO = /\bofficial (music )?video\b(?! game)/;
// first-person / performer phrases in the description
const DESC = /\b(my cover|this cover|cover of|i covered|my arrangement|my arrange|arranged by me|arranged and performed|performed by me|played by me|i played|i arranged|i recorded|recorded by me|my version|our cover|our version|we covered|my remix|remixed by me|i remixed|sheet music|musescore|sheets available|tabs available|download the sheet|midi available|filmed by|camera by|my band|our band)\b/;
const SUPPORT = /\b(patreon\.com\/|ko-fi\.com|support me on patreon|join this channel to get access to perks)\b/;
const TAGS = /\b(cover|piano cover|guitar cover|violin cover|metal cover|orchestral cover|vocal cover|live performance|music video|fan song|parody)\b/;

function personScore(m, game = "") {
  if (!m || m.gone) return { cover: false, reasons: [] };
  let t = " " + norm(m.t) + " ";
  for (const w of norm(game).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1)) t = t.replace(new RegExp("\\b" + w + "\\b", "g"), " ");
  const tags = norm((m.g || []).join(" | "));
  const d = norm(m.d);
  const reasons = [];
  const tm = t.match(TITLE);
  const INSTR = /^(piano|guitar|violin|viola|cello|flute|ocarina|harp|harmonica|accordion|ukulele|banjo|drum|drums|saxophone|sax|trumpet|trombone|clarinet|marimba|kalimba|music box|choir|vocal|vocals|orchestra|ensemble|quartet|jazz|jazzy|acoustic|live)$/;
  const saysOst = /\b(ost|o s t|soundtrack|bgm)\b/.test(t.replace(/[^a-z0-9 ]+/g, " "));
  if (tm && !(saysOst && INSTR.test(tm[0].trim()))) reasons.push("title:" + tm[0].trim());
  if (OFFICIAL_VIDEO.test(t)) reasons.push("title:official video");
  // fan songs: "POPPY PLAYTIME SONG", "A Fall Guys Song", "song by ..."
  if (/\b(fan song|original song|song by|an? [a-z0-9' ]{1,30} song|songs? (?:by|ft|feat))\b/.test(t) || /\bSONGS?\b/.test(m.t)) reasons.push("title:fan song");
  const dm = d.match(DESC);
  if (dm) reasons.push("desc:" + dm[0]);
  // tags are often spammy on plain rips: count them only next to another sign
  const gm = tags.match(TAGS);
  if (gm && reasons.length) reasons.push("tag:" + gm[0]);
  // a support link alone is common on plain OST channels; count it only next to another sign
  if (reasons.length && SUPPORT.test(d)) reasons.push("desc:support link");
  return { cover: reasons.length > 0, reasons };
}
// Channels where most of their videos in the library are covers/performances
function coverChannels(rows) {
  const by = new Map();
  for (const { m, flagged } of rows) {
    if (!m || m.gone) continue;
    const c = by.get(m.c) || [0, 0];
    c[1]++;
    if (flagged) c[0]++;
    by.set(m.c, c);
  }
  return new Set([...by].filter(([, [f, n]]) => n >= 4 && f / n >= 0.6).map(([c]) => c));
}
module.exports = { personScore, coverChannels, norm };
