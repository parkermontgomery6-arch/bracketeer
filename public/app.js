// Bracketeer front end: no framework, just DOM.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const IDEAS = [
  "Video game OSTs",
  "Anime openings",
  "2000s pop hits",
  "Iconic movie trailers",
  "TV show theme songs",
  "Final boss themes",
  "Disney songs",
  "Best guitar solos",
  "Classic music videos from the 80s",
  "Viral internet videos",
  "Movie fight scenes",
  "Lo-fi beats",
];

const LS_LIB = "bracketeer.library.v1";
const LS_STATS = "bracketeer.stats.v1";

// ---------- storage (best effort) ----------
function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

// ---------- helpers ----------
const thumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
  return n;
}
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2400);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Share code copied");
  } catch {
    const ta = el("textarea", {}, text);
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast("Share code copied");
  }
}
const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

function roundName(n) {
  if (n === 2) return "Final";
  if (n === 4) return "Semifinals";
  if (n === 8) return "Quarterfinals";
  return `Round of ${n}`;
}

// ---------- views ----------
function show(view) {
  $$(".view").forEach((v) => (v.hidden = v.id !== "view-" + view));
  window.scrollTo({ top: 0 });
  if (view !== "play") stopAllVideos();
}

// ---------- state ----------
let library = load(LS_LIB, []);
let stats = load(LS_STATS, {});
let current = null; // bracket being edited/played
let game = null; // { slots, picks, rounds }

function saveBracket(b) {
  b.updatedAt = Date.now();
  const i = library.findIndex((x) => x.id === b.id);
  if (i >= 0) library[i] = b;
  else library.unshift(b);
  save(LS_LIB, library);
}

// ---------- home ----------
function renderChips() {
  const box = $("#chips");
  box.replaceChildren(
    ...IDEAS.map((idea) =>
      el("button", {
        type: "button",
        class: "chip",
        text: idea,
        onclick: () => {
          $("#promptInput").value = idea;
          $("#genForm").requestSubmit();
        },
      })
    )
  );
}

function renderLibrary() {
  const ul = $("#library");
  ul.replaceChildren();
  $("#libraryEmpty").hidden = library.length > 0;
  for (const b of library) {
    const s = stats[b.id];
    const plays = s?.plays || 0;
    const champ = s?.lastChampion;
    const thumbs = b.items.slice(0, 4).map((it) => el("img", { src: thumb(it.videoId), alt: "", loading: "lazy" }));
    ul.append(
      el(
        "li",
        { class: "lib-card" },
        el("div", { class: "lib-thumbs" }, thumbs),
        el(
          "div",
          { class: "lib-body" },
          el("p", { class: "lib-title", text: b.title }),
          el("p", {
            class: "lib-meta",
            text: `${b.items.length} videos · ${plays} play${plays === 1 ? "" : "s"}${champ ? " · last winner: " + champ : ""}`,
          }),
          el(
            "div",
            { class: "lib-actions" },
            el("button", { class: "btn btn-go btn-sm", type: "button", text: "Play", onclick: () => startGame(b) }),
            el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "Edit", onclick: () => openPreview(b) }),
            el("button", {
              class: "btn btn-ghost btn-sm",
              type: "button",
              text: "Delete",
              onclick: (e) => {
                const btn = e.currentTarget;
                if (btn.dataset.armed) {
                  library = library.filter((x) => x.id !== b.id);
                  delete stats[b.id];
                  save(LS_LIB, library);
                  save(LS_STATS, stats);
                  renderLibrary();
                } else {
                  btn.dataset.armed = "1";
                  btn.textContent = "Confirm delete";
                  setTimeout(() => {
                    delete btn.dataset.armed;
                    btn.textContent = "Delete";
                  }, 3000);
                }
              },
            })
          )
        )
      )
    );
  }
}

async function checkStatus() {
  const pill = $("#aiPill");
  try {
    const r = await fetch("/api/status");
    const { ai } = await r.json();
    pill.hidden = false;
    pill.classList.toggle("on", ai);
    pill.textContent = ai ? "Claude picks contestants" : "Search-only mode";
    pill.title = ai
      ? "Claude chooses the contestants, YouTube supplies the videos"
      : "Set ANTHROPIC_API_KEY on the server so Claude can pick contestants. Until then, brackets come straight from YouTube search.";
  } catch {
    pill.hidden = true;
  }
}

const LOADING_STEPS = [
  ["Picking contestants…", "Choosing a field that makes for tough calls"],
  ["Finding the videos…", "Searching YouTube for each one"],
  ["Checking they play here…", "Skipping videos that block embedding"],
  ["Seeding the bracket…", "Almost there"],
];

$("#genForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = $("#promptInput").value.trim();
  if (!prompt) return;
  const size = Number($("input[name=size]:checked").value);
  show("loading");
  let step = 0;
  const tick = () => {
    const [m, s] = LOADING_STEPS[Math.min(step++, LOADING_STEPS.length - 1)];
    $("#loadingMsg").textContent = m;
    $("#loadingSub").textContent = s;
  };
  tick();
  const timer = setInterval(tick, 3500);
  try {
    const r = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, size }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Couldn't build that bracket.");
    const b = { id: uid(), prompt, title: data.title, tagline: data.tagline, items: data.items, createdAt: Date.now() };
    saveBracket(b);
    if (data.items.length < size) toast(`Found ${data.items.length} playable videos, so this is a ${data.items.length}-video bracket`);
    openPreview(b);
  } catch (err) {
    show("home");
    toast(err.message);
  } finally {
    clearInterval(timer);
  }
});

// ---------- preview / edit ----------
function openPreview(b) {
  current = b;
  $("#previewTitle").textContent = b.title;
  $("#previewTagline").textContent = b.tagline || "";
  renderPreviewGrid();
  show("preview");
}

function renderPreviewGrid() {
  const b = current;
  $("#previewCount").textContent = `${b.items.length} contestants`;
  const ul = $("#previewGrid");
  ul.replaceChildren(
    ...b.items.map((it, i) =>
      el(
        "li",
        { class: "card" },
        el(
          "div",
          { class: "card-thumb" },
          el("img", { src: thumb(it.videoId), alt: "", loading: "lazy" }),
          el("span", { class: "card-seed", text: String(i + 1).padStart(2, "0") }),
          it.length ? el("span", { class: "card-len", text: it.length }) : null
        ),
        el(
          "div",
          { class: "card-body" },
          el("input", {
            class: "card-name",
            id: "name-" + it.videoId,
            value: it.name,
            "aria-label": "Contestant name",
            onchange: (e) => {
              it.name = e.target.value.trim() || it.name;
              saveBracket(b);
            },
          }),
          it.detail ? el("p", { class: "card-detail", text: it.detail }) : null,
          el("p", { class: "card-src", text: it.title ? "▶ " + it.title : "" })
        ),
        el(
          "div",
          { class: "card-actions" },
          el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "Swap video", onclick: () => openSearch("swap", i) }),
          el("button", {
            class: "btn btn-ghost btn-sm",
            type: "button",
            text: "Remove",
            onclick: () => {
              b.items.splice(i, 1);
              saveBracket(b);
              renderPreviewGrid();
            },
          })
        )
      )
    )
  );
  $("#startBtn").disabled = b.items.length < 2;
}

$("#previewTitle").addEventListener("blur", (e) => {
  if (!current) return;
  current.title = e.target.textContent.trim() || current.title;
  saveBracket(current);
});
$("#previewTitle").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    e.target.blur();
  }
});
$("#startBtn").addEventListener("click", () => startGame(current));
$("#addBtn").addEventListener("click", () => openSearch("add"));
$("#shareBtn").addEventListener("click", () => copyText(shareCode(current)));

// ---------- search dialog ----------
let searchMode = null;
function openSearch(mode, index) {
  searchMode = { mode, index };
  const it = mode === "swap" ? current.items[index] : null;
  $("#searchTitle").textContent = mode === "swap" ? `Swap video for “${it.name}”` : "Add a contestant";
  $("#searchInput").value = it ? `${it.name} ${it.detail || ""}`.trim() : "";
  $("#searchResults").replaceChildren();
  $("#searchDialog").showModal();
  if (it) runSearch();
  else $("#searchInput").focus();
}
async function runSearch() {
  const q = $("#searchInput").value.trim();
  if (!q) return;
  const ul = $("#searchResults");
  ul.replaceChildren(el("li", { class: "hint", text: "Searching…" }));
  try {
    const r = await fetch("/api/search?q=" + encodeURIComponent(q));
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    if (!data.results.length) {
      ul.replaceChildren(el("li", { class: "hint", text: "No videos found. Try different words." }));
      return;
    }
    ul.replaceChildren(
      ...data.results.map((v) =>
        el(
          "li",
          {},
          el(
            "button",
            { type: "button", class: "sr-item", onclick: () => choose(v) },
            el("img", { src: thumb(v.videoId), alt: "" }),
            el("span", {}, el("strong", { text: v.title || v.videoId }), el("small", { text: [v.channel, v.length, v.views].filter(Boolean).join(" · ") }))
          )
        )
      )
    );
  } catch (err) {
    ul.replaceChildren(el("li", { class: "error", text: err.message || "Search failed." }));
  }
}
function choose(v) {
  const { mode, index } = searchMode;
  if (mode === "swap") {
    const it = current.items[index];
    Object.assign(it, { videoId: v.videoId, title: v.title, channel: v.channel, length: v.length });
  } else {
    current.items.push({ name: v.title, detail: v.channel, ...v });
  }
  saveBracket(current);
  renderPreviewGrid();
  $("#searchDialog").close();
}
$("#searchGo").addEventListener("click", runSearch);
$("#searchInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runSearch();
  }
});

// ---------- share / import ----------
function shareCode(b) {
  const slim = {
    t: b.title,
    g: b.tagline,
    i: b.items.map((x) => [x.name, x.detail || "", x.videoId, x.length || ""]),
  };
  return "BRKT1." + b64enc(JSON.stringify(slim));
}
$("#importOpen").addEventListener("click", () => {
  $("#importText").value = "";
  $("#importError").hidden = true;
  $("#importDialog").showModal();
});
$("#importGo").addEventListener("click", () => {
  try {
    const raw = $("#importText").value.trim().replace(/^BRKT1\./, "");
    const d = JSON.parse(b64dec(raw));
    const items = d.i
      .filter((x) => /^[\w-]{11}$/.test(x[2]))
      .map(([name, detail, videoId, length]) => ({ name: String(name), detail: String(detail), videoId, length: String(length) }));
    if (items.length < 2) throw new Error();
    const b = { id: uid(), title: String(d.t || "Imported bracket"), tagline: String(d.g || ""), items, createdAt: Date.now() };
    saveBracket(b);
    $("#importDialog").close();
    renderLibrary();
    openPreview(b);
  } catch {
    const er = $("#importError");
    er.textContent = "That code didn't work. Copy the whole thing, starting with BRKT1.";
    er.hidden = false;
  }
});

// ---------- game engine ----------
// slots: first-round array (power of two) of item indexes, or null for a bye.
// picks: chronological list of chosen item indexes. Everything else is derived,
// which makes undo a simple pop.
function seed(n) {
  let p = 1;
  while (p < n) p *= 2;
  const order = shuffle([...Array(n).keys()]);
  const slots = new Array(p).fill(undefined);
  // spread byes so two byes never meet: every other odd slot from the end
  let byes = p - n;
  for (let i = p - 1; i > 0 && byes > 0; i -= 2, byes--) slots[i] = null;
  let k = 0;
  for (let i = 0; i < p; i++) if (slots[i] === undefined) slots[i] = order[k++];
  return slots;
}

function derive(slots, picks) {
  const rounds = [slots.slice()];
  const matches = []; // { r, m, a, b, winner }
  let pi = 0;
  let pending = null;
  let cur = slots;
  let r = 0;
  while (cur.length > 1) {
    const next = [];
    for (let m = 0; m < cur.length / 2; m++) {
      const a = cur[2 * m];
      const b = cur[2 * m + 1];
      let winner;
      if (a == null || b == null) winner = a ?? b; // bye
      else if (pending) winner = undefined;
      else if (pi < picks.length) winner = picks[pi++];
      else {
        winner = undefined;
        pending = { r, m, a, b };
      }
      matches.push({ r, m, a, b, winner, bye: a == null || b == null });
      next.push(winner);
    }
    rounds.push(next);
    if (pending) break;
    cur = next;
    r++;
  }
  return { rounds, matches, pending, champion: pending ? undefined : rounds[rounds.length - 1][0] };
}

function startGame(b) {
  current = b;
  game = { slots: seed(b.items.length), picks: [] };
  $("#playBracketTitle").textContent = b.title;
  show("play");
  renderMatch(true);
}

function renderMatch(animate) {
  const d = derive(game.slots, game.picks);
  if (!d.pending) return finish(d);
  const { r, a, b } = d.pending;
  const size = game.slots.length / 2 ** r;
  const roundMatches = d.matches.filter((m) => m.r === r && !m.bye);
  const idx = roundMatches.findIndex((m) => m.winner === undefined);
  $("#roundName").textContent = roundName(size);
  $("#matchCount").textContent = `Match ${idx + 1} of ${roundMatches.length}`;
  const totalReal = current.items.length - 1;
  $("#progressBar").style.width = (game.picks.length / totalReal) * 100 + "%";
  $("#undoBtn").disabled = game.picks.length === 0;

  [a, b].forEach((itemIndex, side) => {
    const corner = side === 0 ? $("#cornerA") : $("#cornerB");
    const it = current.items[itemIndex];
    corner.classList.remove("won", "lost");
    $(".c-name", corner).textContent = it.name;
    $(".c-detail", corner).textContent = it.detail || it.channel || "";
    mountPoster($(".screen", corner), it, side);
  });
  $$(".pick").forEach((p) => (p.disabled = false));
  const arena = $("#arena");
  if (animate) {
    arena.classList.remove("enter");
    void arena.offsetWidth;
    arena.classList.add("enter");
  }
}

function mountPoster(screen, it, side) {
  const poster = el(
    "button",
    { type: "button", class: "poster", "aria-label": `Play ${it.name}` },
    el("img", { src: thumb(it.videoId), alt: "" }),
    el("span", { class: "play-ic" }),
    it.length ? el("span", { class: "len", text: it.length }) : null
  );
  poster.addEventListener("click", () => playIn(screen, it.videoId, side));
  screen.replaceChildren(poster);
}

function playIn(screen, videoId, side) {
  // pause the other corner so the two never play over each other
  $$(".arena .screen").forEach((s) => {
    if (s !== screen) postCmd(s, "pauseVideo");
  });
  const src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  screen.replaceChildren(
    el("iframe", {
      src,
      title: "Video " + (side + 1),
      allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
      allowfullscreen: "",
    })
  );
}
function postCmd(screen, func) {
  const f = $("iframe", screen);
  if (f) f.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "*");
}
function stopAllVideos() {
  $$(".screen iframe").forEach((f) => f.remove());
}

let picking = false;
function pick(side) {
  if (picking || $("#view-play").hidden) return;
  const d = derive(game.slots, game.picks);
  if (!d.pending) return;
  picking = true;
  const winner = side === 0 ? d.pending.a : d.pending.b;
  $$(".pick").forEach((p) => (p.disabled = true));
  $("#cornerA").classList.add(side === 0 ? "won" : "lost");
  $("#cornerB").classList.add(side === 1 ? "won" : "lost");
  setTimeout(() => {
    game.picks.push(winner);
    picking = false;
    renderMatch(true);
  }, 420);
}

$$(".pick").forEach((btn) => btn.addEventListener("click", () => pick(Number(btn.dataset.pick))));
$("#undoBtn").addEventListener("click", undo);
function undo() {
  if (!game || !game.picks.length || $("#view-play").hidden) return;
  game.picks.pop();
  renderMatch(true);
}
$("#quitBtn").addEventListener("click", () => {
  show("home");
  renderLibrary();
});
document.addEventListener("keydown", (e) => {
  if ($("#view-play").hidden || e.target.closest("input, textarea, [contenteditable]")) return;
  if (e.key === "1" || e.key === "ArrowLeft") pick(0);
  else if (e.key === "2" || e.key === "ArrowRight") pick(1);
  else if (e.key.toLowerCase() === "z") undo();
});

// ---------- result ----------
function finish(d) {
  const b = current;
  const champ = b.items[d.champion];

  // record stats keyed by video so swaps don't inherit old records
  const s = (stats[b.id] ||= { plays: 0, items: {} });
  s.plays++;
  s.lastChampion = champ.name;
  for (const m of d.matches) {
    if (m.bye) continue;
    for (const x of [m.a, m.b]) {
      const key = b.items[x].videoId;
      const rec = (s.items[key] ||= { w: 0, p: 0, t: 0 });
      rec.p++;
      if (x === m.winner) rec.w++;
    }
  }
  (s.items[champ.videoId] ||= { w: 0, p: 0, t: 0 }).t++;
  save(LS_STATS, stats);

  $("#resultBracketTitle").textContent = b.title;
  $("#champName").textContent = champ.name;
  $("#champDetail").textContent = champ.detail || champ.channel || "";
  const screen = $("#champScreen");
  mountPoster(screen, champ, 0);
  $(".poster", screen).onclick = () =>
    screen.replaceChildren(
      el("iframe", {
        src: `https://www.youtube-nocookie.com/embed/${champ.videoId}?autoplay=1&rel=0&playsinline=1`,
        title: champ.name,
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowfullscreen: "",
      })
    );

  renderBracketView(d);
  renderRanking();
  selectTab("bracket");
  show("result");
}

function renderBracketView(d) {
  const b = current;
  const box = $("#bracketView");
  box.replaceChildren();
  const numRounds = Math.log2(game.slots.length);
  for (let r = 0; r < numRounds; r++) {
    const ms = d.matches.filter((m) => m.r === r);
    const col = el("div", { class: "b-round" }, el("h4", { text: roundName(game.slots.length / 2 ** r) }));
    const list = el("div", { class: "b-matches" });
    for (const m of ms) {
      const slot = (x) => {
        if (x == null) return el("div", { class: "b-slot bye" }, el("span", { text: "bye" }));
        const it = b.items[x];
        const cls = m.bye ? "" : x === m.winner ? "win" : "lose";
        return el("div", { class: "b-slot " + cls, title: it.name }, el("img", { src: thumb(it.videoId), alt: "" }), el("span", { text: it.name }));
      };
      list.append(el("div", { class: "b-match" }, slot(m.a), slot(m.b)));
    }
    col.append(list);
    box.append(col);
  }
  const champ = b.items[d.champion];
  box.append(
    el(
      "div",
      { class: "b-round" },
      el("h4", { text: "Champion" }),
      el(
        "div",
        { class: "b-matches" },
        el("div", { class: "b-match b-champ" }, el("div", { class: "b-slot win" }, el("img", { src: thumb(champ.videoId), alt: "" }), el("span", { text: champ.name })))
      )
    )
  );
}

function renderRanking() {
  const b = current;
  const s = stats[b.id] || { items: {} };
  const rows = b.items
    .map((it) => {
      const rec = s.items[it.videoId] || { w: 0, p: 0, t: 0 };
      return { it, ...rec, rate: rec.p ? rec.w / rec.p : 0 };
    })
    .sort((x, y) => y.t - x.t || y.rate - x.rate || y.w - x.w);
  $("#rankingBody").replaceChildren(
    ...rows.map((row, i) =>
      el(
        "tr",
        {},
        el("td", { class: "num", text: String(i + 1) }),
        el("td", {}, el("div", { class: "rk-who" }, el("img", { src: thumb(row.it.videoId), alt: "" }), el("div", {}, row.it.name, el("small", { text: row.it.detail || "" })))),
        el("td", { class: "num", text: String(row.t) }),
        el("td", { class: "num" }, el("span", { class: "bar" }, el("i", { style: `width:${Math.round(row.rate * 100)}%` })), `${Math.round(row.rate * 100)}%`),
        el("td", { class: "num", text: `${row.w}–${row.p - row.w}` })
      )
    )
  );
}

function selectTab(name) {
  $$(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  $("#tab-bracket").hidden = name !== "bracket";
  $("#tab-ranking").hidden = name !== "ranking";
}
$$(".tab").forEach((t) => t.addEventListener("click", () => selectTab(t.dataset.tab)));
$("#replayBtn").addEventListener("click", () => startGame(current));
$("#editBtn").addEventListener("click", () => openPreview(current));
$("#resultShareBtn").addEventListener("click", () => copyText(shareCode(current)));
$("#newBtn").addEventListener("click", goHome);
$("#homeBtn").addEventListener("click", goHome);
function goHome() {
  show("home");
  renderLibrary();
  $("#promptInput").focus();
}

// ---------- boot ----------
renderChips();
renderLibrary();
checkStatus();
