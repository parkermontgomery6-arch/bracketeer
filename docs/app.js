// Bracketeer (static version for GitHub Pages). No server: categories ship in
// categories.js, custom brackets come from pasted YouTube links.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const LS_LIB = "bracketeer.library.v1";
const LS_STATS = "bracketeer.stats.v1";
const LS_HIDDEN = "bracketeer.hidden.v1";
const CATEGORIES = window.CATEGORIES || [];
const VG_ID = "cat-video-game-osts";
const MIN_GROUP = 6; // smallest series/game pool that gets its own bracket

// The big soundtrack library loads separately so the page opens fast.
// Format: { games: [{ g: game, s: series|null }], t: [[name, gameIndex, videoId, length], ...] }
let GROUPS = []; // [{ id, title, kind: "series"|"game", items }]
// music types: soundtrack types come from data/vgm.json; anime ones are fixed
const TYPE_LABELS = new Map([["anime-op", "Openings"], ["anime-ed", "Endings"]]);
let TYPE_ORDER = ["anime-op", "anime-ed"];
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const DATA_V = "20261205e";
const vgReady = fetch("data/vgm.json?v=" + DATA_V)
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((d) => {
    const all = [];
    const bySeries = new Map();
    const byGame = new Map();
    TYPE_ORDER = [...(d.types || []).map((x) => x.id), "anime-op", "anime-ed"];
    for (const x of d.types || []) TYPE_LABELS.set(x.id, x.label);
    for (const [name, gi, videoId, length, ti] of d.t) {
      const { g, s } = d.games[gi];
      const it = { name, detail: g, videoId, length };
      if (d.types && ti != null) it.type = d.types[ti].id;
      all.push(it);
      if (!byGame.has(g)) byGame.set(g, []);
      byGame.get(g).push(it);
      if (s) {
        if (!bySeries.has(s)) bySeries.set(s, []);
        bySeries.get(s).push(it);
      }
    }
    const vg = CATEGORIES.find((c) => c.id === VG_ID);
    if (vg) {
      vg.items = all;
      vg.tagline = `${all.length.toLocaleString()} tracks from ${byGame.size.toLocaleString()} games`;
    }
    const mk = (kind, title, items) => ({ id: `cat-vg${kind[0]}-${slug(title)}`, kind, title, tagline: kind === "series" ? `Every ${title} soundtrack in the library` : `Soundtrack from ${title}`, items });
    GROUPS = [
      ...[...bySeries].filter(([, v]) => v.length >= MIN_GROUP).map(([t, v]) => mk("series", t, v)),
      ...[...byGame].filter(([, v]) => v.length >= MIN_GROUP).map(([t, v]) => mk("game", t, v)),
    ].sort((a, b) => b.items.length - a.items.length);
    return true;
  })
  .catch(() => false);
// Playlist tabs: a whole YouTube playlist as one plain bracket (no type/game filters).
const PLAYLISTS = [
  { id: "cat-pl-best-vgm", tab: "playlist", tabLabel: "Best Video Game Music", title: "Best Video Game Music", tagline: "Every playable track from the “Best Video Game Music” YouTube playlist (2,221 tracks)", file: "data/playlist-best-vgm.json", noFilters: true, items: [] },
  { id: "cat-pl-siivagunner", tab: "siivagunner", tabLabel: "SiIvaGunner", title: "SiIvaGunner", tagline: "Every SiIvaGunner rip with 8,000+ views (28,340 videos)", file: "data/siivagunner.json", noFilters: true, items: [] },
];
function loadPlaylist(pl) {
  pl.ready ||= fetch(pl.file + "?v=" + DATA_V)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((rows) => {
      pl.items = rows.map(([name, detail, videoId, length]) => ({ name, detail, videoId, length }));
      return true;
    })
    .catch(() => {
      pl.ready = null;
      return false;
    });
  return pl.ready;
}
const allCategories = () => [...CATEGORIES, ...GROUPS, ...PLAYLISTS];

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
const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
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
function toast(msg, action) {
  const t = $("#toast");
  t.replaceChildren(msg);
  if (action) {
    const b = el("button", { type: "button", class: "toast-btn" }, action.label);
    b.addEventListener("click", () => {
      t.hidden = true;
      action.run();
    });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), action ? 6000 : 2600);
}
async function copyText(text, done = "Share code copied") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = el("textarea", {}, text);
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast(done);
}
const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

function roundName(n) {
  if (n === 2) return "Final";
  if (n === 4) return "Semifinals";
  if (n === 8) return "Quarterfinals";
  return `Round of ${n}`;
}

// Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/, /live/ or a bare 11-char id.
function parseVideoId(text) {
  const s = text.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    if (u.hostname.endsWith("youtu.be")) return u.pathname.slice(1, 12) || null;
    if (u.hostname.includes("youtube")) {
      const v = u.searchParams.get("v");
      if (v) return v.slice(0, 11);
      const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

// YouTube's oEmbed answers browsers directly: gives the title, and fails for
// videos that are private, deleted, or not allowed to play on other sites.
async function lookup(videoId) {
  try {
    const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watchUrl(videoId)));
    if (!r.ok) return { ok: false };
    const d = await r.json();
    return { ok: true, title: d.title || "", channel: d.author_name || "" };
  } catch {
    return { ok: null }; // couldn't check (offline or blocked): let it through
  }
}

// ---------- views ----------
// Every screen change is a browser history step, so Back/Forward (and Android's back gesture) work.
// mode: "push" adds a step, "replace" swaps the current one, "none" is used when restoring from history.
let currentTab = "home";
function show(view, mode = "push") {
  $$(".view").forEach((v) => (v.hidden = v.id !== "view-" + view));
  document.body.dataset.view = view; // the combine bar only shows on the home page
  window.scrollTo({ top: 0 });
  if (view !== "play") stopAllVideos();
  if (mode === "none") return;
  const url = currentTab === "home" ? location.pathname : "#" + currentTab;
  const state = { view, tab: currentTab, bid: current ? current.id : null };
  try {
    if (mode === "replace" || (history.state && history.state.view === view && history.state.tab === currentTab)) history.replaceState(state, "", url);
    else history.pushState(state, "", url);
  } catch {}
}
window.addEventListener("popstate", (e) => {
  const st = e.state || { view: "home", tab: "home" };
  const pl = PLAYLISTS.find((x) => x.tab === st.tab);
  setTab(pl ? pl.tab : "home");
  // close any open dialog
  $$("dialog[open]").forEach((d) => d.close());
  if ((st.view === "setup" || st.view === "preview") && st.bid && (!current || current.id !== st.bid)) {
    // an earlier bracket: reopen it
    const saved = library.find((x) => x.id === st.bid);
    const cat = allCategories().find((c) => c.id === st.bid);
    const b = saved && (saved.edited || !isCategory(saved)) ? saved : cat ? structuredClone({ ...cat, ready: undefined }) : saved;
    if (b) return resolveBracket(b).then((full) => (st.view === "setup" ? openSetup(full, "none") : openPreview(full, "none")));
  }
  if (st.view === "setup" && current) {
    renderSetupFilters(); // counts may have changed (e.g. a video was removed)
    return show("setup", "none");
  }
  if (st.view === "preview" && current) {
    renderPreviewGrid();
    return show("preview", "none");
  }
  if (st.view === "play" && game && !derive(game.slots, game.picks).champion) {
    show("play", "none");
    return renderMatch(false);
  }
  if (st.view === "result" && game) return show("result", "none");
  if (st.view !== "home" && pl) return openPlaylistTab(pl, "none");
  show("home", "none");
  renderLibrary();
});

// ---------- state ----------
let library = load(LS_LIB, []);
// videos you removed from your lists: videoId -> { name, detail, at }
let hidden = load(LS_HIDDEN, {});
const isHidden = (id) => Object.prototype.hasOwnProperty.call(hidden, id);
function saveHidden() {
  save(LS_HIDDEN, hidden);
  renderHidden();
}
let stats = load(LS_STATS, {});
let current = null;
let game = null;

const isCategory = (b) => b.id.startsWith("cat-");
function persistLibrary() {
  save(LS_LIB, library.map((b) => (isCategory(b) && !b.edited ? { id: b.id, title: b.title, tagline: b.tagline, items: b.items.slice(0, 4), count: b.items.length, stub: true, updatedAt: b.updatedAt } : b)));
}
function saveBracket(b) {
  b.updatedAt = Date.now();
  const i = library.findIndex((x) => x.id === b.id);
  if (i >= 0) library[i] = b;
  else library.unshift(b);
  persistLibrary();
}
// A stub from storage becomes the full built-in category (waiting for the library if needed).
async function resolveBracket(b) {
  if (!b.stub) return b;
  await vgReady;
  const pl = PLAYLISTS.find((x) => x.id === b.id);
  if (pl) await loadPlaylist(pl);
  const cat = allCategories().find((c) => c.id === b.id);
  return cat && cat.items.length ? structuredClone(cat) : b;
}
// Categories open as a copy so edits never change the built-in list.
async function openCategory(cat) {
  if (cat.id === VG_ID && !cat.items.length) {
    toast("Loading the soundtrack library…");
    if (!(await vgReady)) return toast("Couldn't load the soundtrack library. Check your connection and reload.");
  }
  const saved = library.find((x) => x.id === cat.id);
  openSetup(saved && saved.edited ? saved : structuredClone(cat));
}

// ---------- home ----------
function thumbGrid(items) {
  return el("div", { class: "lib-thumbs" }, items.slice(0, 4).map((it) => el("img", { src: thumb(it.videoId), alt: "", loading: "lazy" })));
}
function renderCategories() {
  $("#cats").replaceChildren(
    ...CATEGORIES.map((c) =>
      el(
        "li",
        {},
        el(
          "button",
          { type: "button", class: "cat", onclick: () => openCategory(c) },
          thumbGrid(shuffle(c.items)),
          el("p", { class: "cat-title", text: c.title }),
          el("p", { class: "cat-meta", text: c.items.length ? (c.id === VG_ID ? c.tagline : `${c.items.length} videos · ${c.tagline}`) : "Loading…" })
        )
      )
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
    const del = el("button", { class: "btn btn-ghost btn-sm", type: "button", text: isCategory(b) ? "Reset" : "Delete" });
    del.addEventListener("click", () => {
      if (!del.dataset.armed) {
        del.dataset.armed = "1";
        del.textContent = "Confirm";
        setTimeout(() => {
          delete del.dataset.armed;
          del.textContent = isCategory(b) ? "Reset" : "Delete";
        }, 3000);
        return;
      }
      library = library.filter((x) => x.id !== b.id);
      delete stats[b.id];
      persistLibrary();
      save(LS_STATS, stats);
      renderLibrary();
    });
    ul.append(
      el(
        "li",
        { class: "lib-card" },
        thumbGrid(b.items),
        el(
          "div",
          { class: "lib-body" },
          el("p", { class: "lib-title", text: b.title }),
          el("p", { class: "lib-meta", text: `${(b.stub ? b.count : b.items.length).toLocaleString()} videos · ${plays} play${plays === 1 ? "" : "s"}${champ ? " · last winner: " + champ : ""}` }),
          el(
            "div",
            { class: "lib-actions" },
            el("button", { class: "btn btn-go btn-sm", type: "button", text: "Play", onclick: async () => openSetup(await resolveBracket(b)) }),
            el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "Edit", onclick: async () => openPreview(await resolveBracket(b)) }),
            del
          )
        )
      )
    );
  }
}

// ---------- make your own ----------
$("#makeBtn").addEventListener("click", async () => {
  const lines = $("#makeLinks").value.split("\n").map((l) => l.trim()).filter(Boolean);
  const status = $("#makeStatus");
  const parsed = [];
  const bad = [];
  for (const line of lines) {
    const [maybeName, maybeLink] = line.includes("|") ? line.split("|").map((x) => x.trim()) : ["", line];
    const id = parseVideoId(maybeLink);
    if (!id) bad.push(line);
    else if (!parsed.some((p) => p.videoId === id)) parsed.push({ name: maybeName, videoId: id });
  }
  if (parsed.length < 2) {
    status.textContent = "Paste at least 2 YouTube links, one per line.";
    return;
  }
  const btn = $("#makeBtn");
  btn.disabled = true;
  status.textContent = `Checking ${parsed.length} videos…`;
  const info = await Promise.all(parsed.map((p) => lookup(p.videoId)));
  btn.disabled = false;
  const items = [];
  let blocked = 0;
  parsed.forEach((p, i) => {
    if (info[i].ok === false) return blocked++;
    items.push({ name: p.name || info[i].title || `Video ${i + 1}`, detail: info[i].channel || "", videoId: p.videoId, length: "" });
  });
  if (items.length < 2) {
    status.textContent = "Fewer than 2 of those videos can play outside YouTube. Try other links.";
    return;
  }
  const notes = [];
  if (blocked) notes.push(`${blocked} skipped (private, deleted, or the owner blocks playing it on other sites)`);
  if (bad.length) notes.push(`${bad.length} line${bad.length > 1 ? "s" : ""} weren't YouTube links`);
  status.textContent = notes.join(" · ");
  const b = { id: uid(), title: $("#makeTitle").value.trim() || "My bracket", tagline: "", items, createdAt: Date.now() };
  saveBracket(b);
  $("#makeLinks").value = "";
  $("#makeTitle").value = "";
  openSetup(b);
});

// ---------- setup: filters + how many entrants ----------
let chosenSize = 16;
let setupGame = ""; // "" = all games in the pool
let setupType = ""; // "" = every type of music
function sizeOptions(n) {
  const opts = [];
  for (let p = 4; p <= n; p *= 2) opts.push(p);
  if (!opts.includes(n) && n >= 2) opts.push(n); // "everything" when the pool isn't a power of two
  return opts;
}
const typeLabel = (id) => (TYPE_LABELS.get(id) || "Other");
function poolFor(b, game = setupGame, type = setupType) {
  return b.items.filter((it) => !isHidden(it.videoId) && (!game || it.detail === game) && (!type || it.type === type));
}
function filterLabel() {
  return [setupGame, setupType && typeLabel(setupType)].filter(Boolean).join(" · ");
}
function openSetup(b, mode = "push") {
  current = b;
  setupGame = "";
  setupType = "";
  $("#setupTitle").textContent = b.title;
  $("#setupTagline").textContent = b.tagline || "";
  $("#setupThumbs").replaceChildren(...shuffle(b.items).slice(0, 16).map((it) => el("img", { src: thumb(it.videoId), alt: "", loading: "lazy" })));
  renderSetupFilters();
  show("setup", mode);
}
function renderSetupFilters() {
  const b = current;
  if (b.noFilters) {
    $("#setupFilters").hidden = true;
    return renderSizes();
  }
  const games = new Map();
  for (const it of poolFor(b, "", setupType)) games.set(it.detail, (games.get(it.detail) || 0) + 1);
  const hasTypes = b.items.some((it) => it.type);
  const showGames = games.size > 1 || (setupGame && games.size >= 1);
  $("#setupFilters").hidden = !hasTypes && !showGames;

  // game picker ("Show" for anime)
  $("#gameRow").hidden = !showGames;
  $('label[for="setupGame"]').textContent = b.groupLabel || "Game";
  const sel = $("#setupGame");
  const total = [...games.values()].reduce((a, c) => a + c, 0);
  sel.replaceChildren(
    el("option", { value: "" }, `All ${games.size.toLocaleString()} ${b.groupLabel === "Show" ? "shows" : "games"} (${total.toLocaleString()})`),
    ...[...games]
      .sort((a, c) => a[0].localeCompare(c[0]))
      .map(([g, n]) => el("option", { value: g }, `${g} (${n})`))
  );
  if (setupGame && !games.has(setupGame)) setupGame = "";
  sel.value = setupGame;

  // music type chips, counted within the chosen game
  $("#typeRow").hidden = !hasTypes;
  const counts = new Map();
  const inGame = poolFor(b, setupGame, "");
  for (const it of inGame) counts.set(it.type || "other", (counts.get(it.type || "other") || 0) + 1);
  const chip = (id, label, n) => {
    const btn = el("button", { type: "button", class: "type-chip", role: "radio", "aria-checked": String(setupType === id), disabled: n < 2 && id !== "" ? "" : false }, label, el("span", { class: "type-n", text: n.toLocaleString() }));
    btn.addEventListener("click", () => {
      setupType = id;
      renderSetupFilters();
    });
    return btn;
  };
  $("#setupTypes").replaceChildren(
    chip("", "All music", inGame.length),
    ...TYPE_ORDER.filter((id) => counts.get(id)).map((id) => chip(id, typeLabel(id), counts.get(id)))
  );
  if (setupType && (counts.get(setupType) || 0) < 2) {
    setupType = "";
    return renderSetupFilters();
  }
  renderSizes();
}
$("#setupGame").addEventListener("change", (e) => {
  setupGame = e.target.value;
  renderSetupFilters();
});
function renderSizes() {
  const n = poolFor(current).length;
  const label = filterLabel();
  $("#setupPool").textContent = `${n.toLocaleString()} videos in the pool${label ? " · " + label : ""}`;
  const opts = sizeOptions(n);
  const pref = load("bracketeer.size", 16);
  chosenSize = opts.includes(pref) ? pref : opts.filter((o) => o <= pref).pop() || opts[0] || n;
  const box = $("#setupSizes");
  box.replaceChildren(
    ...opts.map((o) => {
      // rounds = matchups in the opening round: half the videos (64 videos -> 32 rounds)
      const rounds = Math.floor(o / 2);
      const isAll = o === n && (o & (o - 1)) !== 0;
      const btn = el("button", { type: "button", class: "size-btn", role: "radio", "aria-checked": String(o === chosenSize) }, o.toLocaleString(), el("small", { text: `${isAll ? "all · " : ""}${rounds.toLocaleString()} ${rounds === 1 ? "round" : "rounds"}` }));
      btn.addEventListener("click", () => {
        chosenSize = o;
        save("bracketeer.size", o);
        $$(".size-btn", box).forEach((x) => x.setAttribute("aria-checked", String(x === btn)));
        setupNote();
      });
      return btn;
    })
  );
  $("#setupStart").disabled = n < 2;
  setupNote();
}
function setupNote() {
  const n = poolFor(current).length;
  $("#setupNote").textContent =
    n < 2
      ? "Not enough videos with these filters. Pick another game or type of music."
      : chosenSize >= n
        ? `Every video in the pool plays. You'll make ${n - 1} picks.`
        : `${chosenSize.toLocaleString()} videos are drawn at random from all ${n.toLocaleString()}, so every run is different. You'll make ${(chosenSize - 1).toLocaleString()} picks.`;
}
$("#setupStart").addEventListener("click", () => startGame(current, chosenSize, poolFor(current), filterLabel()));
$("#setupBrowse").addEventListener("click", () => openPreview(current));

// ---------- preview / edit ----------
$("#poolFilter").addEventListener("input", () => renderPreviewGrid());
function openPreview(b, mode = "push") {
  current = b;
  $("#poolFilter").value = "";
  $("#previewTitle").textContent = b.title;
  $("#previewTagline").textContent = b.tagline || "";
  renderPreviewGrid();
  show("preview", mode);
}
function touch() {
  // a category becomes a saved copy the first time it's edited
  current.edited = true;
  saveBracket(current);
}

function renderPreviewGrid() {
  const b = current;
  const q = ($("#poolFilter").value || "").trim().toLowerCase();
  const shown = b.items.map((it, i) => [it, i]).filter(([it]) => !q || (it.name + " " + (it.detail || "")).toLowerCase().includes(q));
  $("#previewCount").textContent = `${b.items.length} videos`;
  $("#poolShown").textContent = q ? `${shown.length} match` : "";
  $("#previewGrid").replaceChildren(
    ...shown.map(([it, i]) =>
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
            id: "name-" + i,
            value: it.name,
            "aria-label": "Video name",
            onchange: (e) => {
              it.name = e.target.value.trim() || it.name;
              touch();
            },
          }),
          it.detail ? el("p", { class: "card-detail", text: it.detail }) : null
        ),
        el(
          "div",
          { class: "card-actions" },
          el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "Swap link", onclick: () => openLink(i) }),
          el("button", {
            class: "btn btn-ghost btn-sm",
            type: "button",
            text: "Remove",
            onclick: () => {
              b.items.splice(i, 1);
              touch();
              renderPreviewGrid();
            },
          })
        )
      )
    )
  );
  $("#startBtn").disabled = b.items.length < 2;
}
$("#startBtn").addEventListener("click", () => openSetup(current));
$("#addBtn").addEventListener("click", () => openLink(null));
$("#shareBtn").addEventListener("click", () => copyText(shareCode(current)));

// ---------- add / swap by link ----------
let linkIndex = null;
function openLink(index) {
  linkIndex = index;
  const it = index == null ? null : current.items[index];
  $("#linkTitle").textContent = it ? `Swap link for “${it.name}”` : "Add video";
  $("#linkInput").value = "";
  $("#linkName").value = it ? it.name : "";
  $("#linkError").hidden = true;
  $("#linkDialog").showModal();
  $("#linkInput").focus();
}
$("#linkGo").addEventListener("click", async () => {
  const err = $("#linkError");
  const id = parseVideoId($("#linkInput").value);
  if (!id) {
    err.textContent = "That isn't a YouTube link. Copy it from the address bar or the Share button.";
    err.hidden = false;
    return;
  }
  const info = await lookup(id);
  if (info.ok === false) {
    err.textContent = "That video can't play outside YouTube (private, deleted, or embedding is turned off). Try another link.";
    err.hidden = false;
    return;
  }
  const name = $("#linkName").value.trim() || info.title || "Video";
  const entry = { name, detail: info.channel || "", videoId: id, length: "" };
  if (linkIndex == null) current.items.push(entry);
  else current.items[linkIndex] = entry;
  touch();
  renderPreviewGrid();
  $("#linkDialog").close();
});
$("#linkInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#linkGo").click();
  }
});

// ---------- share / import ----------
function shareCode(b) {
  const slim = { t: b.title, g: b.tagline, i: b.items.map((x) => [x.name, x.detail || "", x.videoId, x.length || ""]) };
  return "BRKT1." + b64enc(JSON.stringify(slim));
}
$("#importOpen").addEventListener("click", () => {
  $("#importText").value = "";
  $("#importError").hidden = true;
  $("#importDialog").showModal();
});
$("#importGo").addEventListener("click", () => {
  try {
    const d = JSON.parse(b64dec($("#importText").value.trim().replace(/^BRKT1\./, "")));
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
// slots: first-round array (power of two) of item indexes, null = bye.
// picks: chosen item indexes in order. Everything else is derived, so undo is a pop.
function seed(n) {
  let p = 1;
  while (p < n) p *= 2;
  const order = shuffle([...Array(n).keys()]);
  const slots = new Array(p).fill(undefined);
  let byes = p - n;
  for (let i = p - 1; i > 0 && byes > 0; i -= 2, byes--) slots[i] = null;
  let k = 0;
  for (let i = 0; i < p; i++) if (slots[i] === undefined) slots[i] = order[k++];
  return slots;
}
function derive(slots, picks) {
  const matches = [];
  let pi = 0;
  let pending = null;
  let cur = slots;
  let r = 0;
  let last = null;
  while (cur.length > 1) {
    const next = [];
    for (let m = 0; m < cur.length / 2; m++) {
      const a = cur[2 * m];
      const b = cur[2 * m + 1];
      let winner;
      if (a == null || b == null) winner = a ?? b;
      else if (pending) winner = undefined;
      else if (pi < picks.length) winner = picks[pi++];
      else {
        winner = undefined;
        pending = { r, m, a, b };
      }
      matches.push({ r, m, a, b, winner, bye: a == null || b == null });
      next.push(winner);
    }
    last = next;
    if (pending) break;
    cur = next;
    r++;
  }
  return { matches, pending, champion: pending ? undefined : last[0] };
}

function startGame(b, size, pool = b.items, label = "") {
  current = b;
  pool = pool.filter((it) => !isHidden(it.videoId));
  size = Math.min(size || pool.length, pool.length);
  const items = shuffle(pool).slice(0, size);
  game = { items, size, pool, label, slots: seed(items.length), picks: [] };
  $("#playBracketTitle").textContent = label ? `${b.title} · ${label}` : b.title;
  show("play");
  renderMatch(true);
}

function renderMatch(animate) {
  const d = derive(game.slots, game.picks);
  if (!d.pending) return finish(d);
  const { r, a, b } = d.pending;
  const roundMatches = d.matches.filter((m) => m.r === r && !m.bye);
  const idx = roundMatches.findIndex((m) => m.winner === undefined);
  $("#roundName").textContent = roundName(game.slots.length / 2 ** r);
  $("#matchCount").textContent = `Match ${idx + 1} of ${roundMatches.length}`;
  $("#progressBar").style.width = (game.picks.length / (game.items.length - 1)) * 100 + "%";
  $("#undoBtn").disabled = game.picks.length === 0;

  destroyPlayers();
  [a, b].forEach((itemIndex, side) => {
    const corner = side === 0 ? $("#cornerA") : $("#cornerB");
    const it = game.items[itemIndex];
    corner.classList.remove("won", "lost");
    $(".c-name", corner).textContent = it.name;
    const detail = $(".c-detail", corner);
    detail.replaceChildren(it.detail || "", el("a", { class: "yt-link", href: watchUrl(it.videoId), target: "_blank", rel: "noopener", text: "Won't play? Open on YouTube ↗" }));
    mountPlayer($(".screen", corner), it, side);
    // mouse already resting on this corner when the new match appears
    if (canHover() && corner.matches(":hover")) liveSide = side;
  });
  $$(".pick").forEach((p) => (p.disabled = false));
  const arena = $("#arena");
  if (animate) {
    arena.classList.remove("enter");
    void arena.offsetWidth;
    arena.classList.add("enter");
  }
}

// ---------- match players: both autoplay muted; hover (or Listen on touch) plays one with sound ----------
let ytApi = null;
function loadYT() {
  return (ytApi ||= new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev && prev();
      resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => {
      ytApi = null;
      reject(new Error("player script blocked"));
    };
    document.head.append(s);
  }));
}
const players = [null, null]; // { yt, ready, videoId }
let matchToken = 0;
let liveSide = -1; // side currently playing with sound
const canHover = () => window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

function destroyPlayers() {
  matchToken++;
  liveSide = -1;
  for (let i = 0; i < 2; i++) {
    try {
      players[i]?.yt?.destroy();
    } catch {}
    players[i] = null;
  }
  $$("#arena .corner").forEach((c) => c.classList.remove("live"));
}
async function mountPlayer(screen, it, side) {
  const token = matchToken;
  const host = el("div", { class: "yt-host" });
  screen.replaceChildren(host, el("div", { class: "screen-msg", hidden: "" }));
  let YT;
  try {
    YT = await loadYT();
  } catch {
    return mountPoster(screen, it, side); // player script blocked: fall back to click-to-play
  }
  if (token !== matchToken) return; // the match changed while loading
  const p = { ready: false, videoId: it.videoId };
  players[side] = p;
  p.yt = new YT.Player(host, {
    videoId: it.videoId,
    host: "https://www.youtube.com",
    playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: (e) => {
        if (token !== matchToken) return;
        p.ready = true;
        e.target.mute();
        e.target.playVideo();
        if (liveSide === side) setLive(side); // hovered before it was ready
      },
      onError: () => {
        const msg = $(".screen-msg", screen);
        if (!msg) return;
        msg.hidden = false;
        msg.replaceChildren("This video can't play here. ", el("a", { href: watchUrl(it.videoId), target: "_blank", rel: "noopener", text: "Open on YouTube ↗" }));
      },
    },
  });
}
// one side plays with sound, the other is paused
function setLive(side) {
  liveSide = side;
  for (let i = 0; i < 2; i++) {
    const p = players[i];
    const corner = i === 0 ? $("#cornerA") : $("#cornerB");
    corner.classList.toggle("live", i === side);
    const btn = $(".listen", corner);
    if (btn) btn.textContent = i === side ? "Pause" : "Listen";
    if (!p || !p.ready) continue;
    try {
      if (i === side) {
        p.yt.unMute();
        p.yt.setVolume(100);
        p.yt.playVideo();
      } else p.yt.pauseVideo();
    } catch {}
  }
}
function pauseSide(side) {
  if (liveSide === side) liveSide = -1;
  const corner = side === 0 ? $("#cornerA") : $("#cornerB");
  corner.classList.remove("live");
  const btn = $(".listen", corner);
  if (btn) btn.textContent = "Listen";
  try {
    players[side]?.ready && players[side].yt.pauseVideo();
  } catch {}
}
// mouse: hover a corner to hear it; leave to pause
["#cornerA", "#cornerB"].forEach((sel, side) => {
  const corner = $(sel);
  corner.addEventListener("mouseenter", () => canHover() && setLive(side));
  corner.addEventListener("mouseleave", () => canHover() && pauseSide(side));
  // touch: a Listen / Pause button under each video
  const btn = el("button", { type: "button", class: "btn btn-ghost btn-sm listen" }, "Listen");
  btn.addEventListener("click", () => (liveSide === side ? pauseSide(side) : setLive(side)));
  $(".corner-info", corner).after(btn);
});

// click-to-play fallback (used only if YouTube's player script can't load)
function mountPoster(screen, it, side) {
  const poster = el(
    "button",
    { type: "button", class: "poster", "aria-label": `Play ${it.name}` },
    el("img", { src: thumb(it.videoId), alt: "" }),
    el("span", { class: "play-ic" }),
    it.length ? el("span", { class: "len", text: it.length }) : null
  );
  poster.addEventListener("click", () =>
    screen.replaceChildren(
      el("iframe", {
        src: `https://www.youtube.com/embed/${it.videoId}?autoplay=1&rel=0&playsinline=1`,
        title: it.name,
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowfullscreen: "",
        referrerpolicy: "strict-origin-when-cross-origin",
      })
    )
  );
  screen.replaceChildren(poster);
}
function stopAllVideos() {
  destroyPlayers();
  $$(".screen iframe").forEach((f) => f.remove());
}

// ---------- remove a video that doesn't fit ----------
function removeFromMatch(side) {
  const d = derive(game.slots, game.picks);
  if (!d.pending) return;
  const idx = side === 0 ? d.pending.a : d.pending.b;
  const it = game.items[idx];
  hidden[it.videoId] = { name: it.name, detail: it.detail || "", at: Date.now() };
  saveHidden();
  // swap in a fresh video from the same pool so the bracket keeps its size
  const inBracket = new Set(game.items.map((x) => x.videoId));
  const spare = game.pool.filter((x) => !inBracket.has(x.videoId) && !isHidden(x.videoId));
  if (spare.length) {
    game.items[idx] = spare[Math.floor(Math.random() * spare.length)];
    renderMatch(false);
  } else {
    // nothing left to swap in: the other video moves on
    game.picks.push(side === 0 ? d.pending.b : d.pending.a);
    renderMatch(true);
  }
  toast(`Removed “${it.name}” from your lists`, {
    label: "Undo",
    run: () => {
      delete hidden[it.videoId];
      saveHidden();
      toast("Restored. It can show up in brackets again.");
    },
  });
}
$$(".remove-btn").forEach((btn) =>
  btn.addEventListener("click", () => {
    if (!btn.dataset.armed) {
      btn.dataset.armed = "1";
      btn.textContent = "Click again to remove";
      clearTimeout(btn._t);
      btn._t = setTimeout(() => {
        delete btn.dataset.armed;
        btn.textContent = "Remove from list";
      }, 3000);
      return;
    }
    clearTimeout(btn._t);
    delete btn.dataset.armed;
    btn.textContent = "Remove from list";
    removeFromMatch(Number(btn.dataset.remove));
  })
);

// list of removed videos on the home page
function renderHidden() {
  const box = $("#hiddenBox");
  if (!box) return;
  const ids = Object.keys(hidden).sort((a, b) => hidden[b].at - hidden[a].at);
  box.hidden = ids.length === 0;
  $("#hiddenCount").textContent = ids.length.toLocaleString();
  $("#hiddenList").replaceChildren(
    ...ids.map((id) => {
      const h = hidden[id];
      const restore = el("button", { type: "button", class: "btn btn-ghost btn-sm" }, "Restore");
      restore.addEventListener("click", () => {
        delete hidden[id];
        saveHidden();
      });
      return el(
        "li",
        { class: "hidden-row" },
        el("img", { src: thumb(id), alt: "", loading: "lazy" }),
        el("span", { class: "hidden-text" }, el("strong", { text: h.name }), el("small", { text: h.detail || "" })),
        el("a", { href: watchUrl(id), target: "_blank", rel: "noopener", class: "btn-link", text: "YouTube ↗" }),
        restore
      );
    })
  );
}
$("#hiddenCopy").addEventListener("click", () => {
  const lines = Object.entries(hidden).map(([id, h]) => `${h.name}${h.detail ? " — " + h.detail : ""} | https://youtu.be/${id}`);
  copyText(lines.join("\n"), "Removed list copied");
});
$("#hiddenClear").addEventListener("click", (e) => {
  const b = e.currentTarget;
  if (!b.dataset.armed) {
    b.dataset.armed = "1";
    b.textContent = "Click again to restore all";
    setTimeout(() => {
      delete b.dataset.armed;
      b.textContent = "Restore all";
    }, 3000);
    return;
  }
  hidden = {};
  saveHidden();
});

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
function undo() {
  if (!game || !game.picks.length || $("#view-play").hidden) return;
  game.picks.pop();
  renderMatch(true);
}
$("#undoBtn").addEventListener("click", undo);
$("#quitBtn").addEventListener("click", goHome);
document.addEventListener("keydown", (e) => {
  if ($("#view-play").hidden || e.target.closest("input, textarea")) return;
  if (e.key === "1" || e.key === "ArrowLeft") pick(0);
  else if (e.key === "2" || e.key === "ArrowRight") pick(1);
  else if (e.key.toLowerCase() === "z") undo();
});

// ---------- result ----------
function finish(d) {
  const b = current;
  const champ = game.items[d.champion];
  if (!library.some((x) => x.id === b.id)) saveBracket(b); // played categories join "Your brackets"
  const s = (stats[b.id] ||= { plays: 0, items: {} });
  s.plays++;
  s.lastChampion = champ.name;
  for (const m of d.matches) {
    if (m.bye) continue;
    for (const x of [m.a, m.b]) {
      const rec = (s.items[game.items[x].videoId] ||= { w: 0, p: 0, t: 0 });
      rec.p++;
      if (x === m.winner) rec.w++;
    }
  }
  (s.items[champ.videoId] ||= { w: 0, p: 0, t: 0 }).t++;
  save(LS_STATS, stats);

  $("#resultBracketTitle").textContent = game.label ? `${b.title} · ${game.label}` : b.title;
  $("#champName").textContent = champ.name;
  $("#champDetail").textContent = champ.detail || "";
  const screen = $("#champScreen");
  const poster = el("button", { type: "button", class: "poster", "aria-label": `Play ${champ.name}` }, el("img", { src: thumb(champ.videoId), alt: "" }), el("span", { class: "play-ic" }));
  poster.addEventListener("click", () =>
    screen.replaceChildren(
      el("iframe", {
        src: `https://www.youtube.com/embed/${champ.videoId}?autoplay=1&rel=0&playsinline=1`,
        title: champ.name,
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowfullscreen: "",
        referrerpolicy: "strict-origin-when-cross-origin",
      })
    )
  );
  screen.replaceChildren(poster);
  renderBracketView(d);
  renderRanking();
  selectTab("bracket");
  show("result", "replace");
}

function renderBracketView(d) {
  const b = current;
  const box = $("#bracketView");
  box.replaceChildren();
  const numRounds = Math.log2(game.slots.length);
  const slot = (m, x) => {
    if (x == null) return el("div", { class: "b-slot bye" }, el("span", { text: "bye" }));
    const it = game.items[x];
    const cls = m.bye ? "" : x === m.winner ? "win" : "lose";
    return el("div", { class: "b-slot " + cls, title: it.name }, el("img", { src: thumb(it.videoId), alt: "" }), el("span", { text: it.name }));
  };
  for (let r = 0; r < numRounds; r++) {
    const list = el("div", { class: "b-matches" }, d.matches.filter((m) => m.r === r).map((m) => el("div", { class: "b-match" }, slot(m, m.a), slot(m, m.b))));
    box.append(el("div", { class: "b-round" }, el("h4", { text: roundName(game.slots.length / 2 ** r) }), list));
  }
  const champ = game.items[d.champion];
  box.append(
    el(
      "div",
      { class: "b-round" },
      el("h4", { text: "Champion" }),
      el("div", { class: "b-matches" }, el("div", { class: "b-match b-champ" }, el("div", { class: "b-slot win" }, el("img", { src: thumb(champ.videoId), alt: "" }), el("span", { text: champ.name }))))
    )
  );
}

function renderRanking() {
  const b = current;
  const s = stats[b.id] || { items: {} };
  const rows = b.items
    .filter((it) => s.items[it.videoId])
    .map((it) => {
      const rec = s.items[it.videoId];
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
$("#replayBtn").addEventListener("click", () => startGame(current, game.size, game.pool, game.label));
$("#editBtn").addEventListener("click", () => openPreview(current));
$("#resultShareBtn").addEventListener("click", () => copyText(shareCode(current)));
$("#newBtn").addEventListener("click", goHome);
$("#homeBtn").addEventListener("click", goHome);
function goHome() {
  setTab("home");
  show("home");
  renderLibrary();
}

// ---------- top tabs ----------
function setTab(name) {
  currentTab = name;
  $$(".top-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
}
async function openPlaylistTab(pl = PLAYLISTS[0], mode = "push") {
  setTab(pl.tab);
  if (!pl.items.length) {
    toast(`Loading ${pl.title}…`);
    if (!(await loadPlaylist(pl))) return toast("Couldn't load the playlist. Check your connection and reload.");
  }
  const saved = library.find((x) => x.id === pl.id);
  openSetup(saved && saved.edited ? saved : structuredClone({ ...pl, ready: undefined }), mode);
}
$("#tabHome").addEventListener("click", goHome);
$("#tabHome").dataset.tab = "home";
// one tab per playlist/channel pool
$("#tabPlaylist").remove();
for (const pl of PLAYLISTS) {
  const b = el("button", { type: "button", role: "tab", class: "top-tab", "aria-selected": "false", "data-tab": pl.tab }, pl.tabLabel);
  b.addEventListener("click", () => openPlaylistTab(pl));
  $(".top-tabs").append(b);
}
const tabFromHash = () => PLAYLISTS.find((pl) => "#" + pl.tab === location.hash);

// ---------- series & game browser ----------
let groupKind = "all";
let groupLimit = 48;
const mixPicks = new Map(); // group id -> group
function renderMixBar() {
  const bar = $("#mixBar");
  const picks = [...mixPicks.values()];
  bar.hidden = picks.length === 0;
  document.body.classList.toggle("has-mix", picks.length > 0);
  if (!picks.length) return;
  const n = new Set(picks.flatMap((g) => g.items.map((it) => it.videoId))).size;
  $("#mixNames").textContent = `${picks.map((g) => g.title).join(" + ")} · ${n.toLocaleString()} tracks`;
  $("#mixGo").disabled = picks.length < 2;
  $("#mixGo").textContent = picks.length < 2 ? "Pick one more" : `Use these ${picks.length} for a bracket`;
}
function toggleMix(g) {
  if (mixPicks.has(g.id)) mixPicks.delete(g.id);
  else mixPicks.set(g.id, g);
  renderGroups();
  renderMixBar();
}
$("#mixClear").addEventListener("click", () => {
  mixPicks.clear();
  renderGroups();
  renderMixBar();
});
$("#mixGo").addEventListener("click", () => {
  const picks = [...mixPicks.values()];
  if (picks.length < 2) return;
  const seen = new Set();
  const items = [];
  for (const g of picks) for (const it of g.items) if (!seen.has(it.videoId)) (seen.add(it.videoId), items.push(it));
  const title = picks.length <= 3 ? picks.map((g) => g.title).join(" + ") : `${picks.slice(0, 2).map((g) => g.title).join(" + ")} + ${picks.length - 2} more`;
  const id = "mix-" + picks.map((g) => g.id).sort().join("~");
  openSetup({ id, title, tagline: `Combined bracket: ${picks.map((g) => g.title).join(", ")}`, items: structuredClone(items) });
});

function renderGroups() {
  const q = $("#groupFilter").value.trim().toLowerCase();
  const list = GROUPS.filter((g) => (groupKind === "all" || g.kind === groupKind) && (!q || g.title.toLowerCase().includes(q)));
  const nSeries = GROUPS.filter((g) => g.kind === "series").length;
  $("#groupsCount").textContent = `${nSeries} series · ${(GROUPS.length - nSeries).toLocaleString()} games`;
  const shown = list.slice(0, q ? 200 : groupLimit);
  $("#groups").replaceChildren(
    ...(shown.length
      ? shown.map((g) =>
          el(
            "li",
            { class: "grp-li" + (mixPicks.has(g.id) ? " picked" : "") },
            el(
              "button",
              { type: "button", class: "grp", onclick: () => openCategory(g) },
              el("img", { src: thumb(g.items[0].videoId), alt: "", loading: "lazy" }),
              el("span", { class: "grp-body" }, el("span", { class: "grp-title", text: g.title }), el("span", { class: "grp-meta" }, el("span", { class: "kind-" + g.kind, text: g.kind === "series" ? "SERIES" : "GAME" }), ` · ${g.items.length} tracks`))
            ),
            el("button", { type: "button", class: "grp-pick", "aria-pressed": String(mixPicks.has(g.id)), "aria-label": (mixPicks.has(g.id) ? "Unselect " : "Select ") + g.title, title: "Combine with others", onclick: () => toggleMix(g) }, mixPicks.has(g.id) ? "✓" : "+")
          )
        )
      : [el("li", { class: "hint", text: "Nothing matches. Try a shorter word, or make your own bracket below." })])
  );
  $("#groupsMore").hidden = !!q || list.length <= shown.length;
}
$("#groupFilter").addEventListener("input", renderGroups);
$("#groupsMore").addEventListener("click", () => {
  groupLimit += 96;
  renderGroups();
});
$$(".seg-btn").forEach((b) =>
  b.addEventListener("click", () => {
    groupKind = b.dataset.kind;
    $$(".seg-btn").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    renderGroups();
  })
);

// ---------- boot ----------
// Unedited categories in "Your brackets" always use the latest built-in list.
function refreshSavedCategories() {
  const cats = allCategories();
  library = library.map((b) => {
    const cat = isCategory(b) && !b.edited && cats.find((c) => c.id === b.id);
    return cat && cat.items.length ? { ...structuredClone(cat), updatedAt: b.updatedAt } : b;
  });
  persistLibrary();
}
refreshSavedCategories();
vgReady.then((ok) => {
  if (!ok) {
    $("#groups").replaceChildren(el("li", { class: "hint", text: "Couldn't load the soundtrack library. Reload the page to try again." }));
    return;
  }
  refreshSavedCategories();
  renderCategories();
  renderGroups();
  if (!$("#view-home").hidden) renderLibrary();
});
renderCategories();
renderLibrary();
renderHidden();
try {
  history.replaceState({ view: "home", tab: "home" }, "", location.pathname + location.hash);
} catch {}
if (tabFromHash()) openPlaylistTab(tabFromHash(), "replace");
