// Is this video really music from the game it's filed under?
const RN = { ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16" };
const norm = (s) =>
  (s || "").toLowerCase().replace(/\bmegaman\b/g, "mega man").replace(/\brockman\b/g, "mega man").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").map((w) => RN[w] || w).join(" ");
const SOFT = new Set(["the", "of", "and", "a", "an", "to", "in", "on", "for", "game", "edition", "definitive", "remastered", "hd", "deluxe", "chronicles", "version", "s"]);
const ABBR = { "final fantasy": ["ff"], "the legend of zelda": ["zelda", "loz"], "super smash bros": ["smash"], "kingdom hearts": ["kh"], "pokemon": ["pkmn"], "grand theft auto": ["gta"], "call of duty": ["cod"], "red dead redemption": ["rdr"], "metal gear solid": ["mgs"], "dragon quest": ["dq"], "shin megami tensei": ["smt"], "street fighter": ["sf"], "devil may cry": ["dmc"], "mario kart": ["mk"] };
const gameTokens = (g) => norm(g.replace(/\(.*?\)/g, "")).split(" ").filter((w) => w && !SOFT.has(w) && (w.length >= 3 || /^\d+$/.test(w)));

function namesGame(text, game) {
  const t = " " + norm(text) + " ";
  const toks = [...new Set(gameTokens(game))];
  if (!toks.length) return false;
  const nums = toks.filter((w) => /^\d+$/.test(w));
  const words = toks.filter((w) => !/^\d+$/.test(w));
  const hits = words.filter((w) => t.includes(" " + w + " ")).length;
  // franchise shorthand ("FF7", "Zelda", "KH2")
  const g = norm(game);
  for (const [full, abbrs] of Object.entries(ABBR)) if (g.startsWith(full) && abbrs.some((a) => new RegExp("\\b" + a + "\\s?" + (nums[0] || "") + "\\b").test(t))) return true;
  if (!words.length) return nums.every((n) => t.includes(" " + n + " "));
  // most of the distinctive words, e.g. "Hollow Knight", "Ocarina of Time" (without "The Legend of Zelda:")
  const subtitle = game.includes(":") ? gameTokens(game.split(":").slice(1).join(":")) : [];
  const subHit = subtitle.length >= 1 && subtitle.filter((w) => !/^\d+$/.test(w)).length && subtitle.filter((w) => !/^\d+$/.test(w)).every((w) => t.includes(" " + w + " "));
  return hits / words.length >= 0.6 || subHit;
}
const MUSICWORDS = /\b(ost|o s t|soundtrack|bgm|vgm|game music|video game|videogame|in game|ingame|game rip|rip|stage|level|boss|theme|track \d+|score|original sound|music from|from the game|sound test)\b/;
const NONGAME = /\b(movie|film|motion picture|anime|tv series|tv show|netflix|disney plus|hbo|amazon prime|cartoon|episode|season \d+|live action|commercial|tv spot|advert|advertisement|olympics|world cup|super bowl|wwe raw|smackdown live)\b/;

function isGameMusic(m, game) {
  if (!m || m.gone) return { keep: false, why: "unavailable" };
  const title = m.t || "";
  const tn = norm(title);
  const inTitle = namesGame(title, game);
  const descTags = (m.d || "").slice(0, 800) + " " + (m.g || []).join(" ");
  const inDesc = namesGame(descTags, game);
  const musicy = MUSICWORDS.test(tn) || MUSICWORDS.test(norm(descTags));
  const gameWordInTitle = /\b(game|video game|videogame|ost|soundtrack|bgm|vgm|opening movie|intro movie|ending movie|cutscene|cinematic)\b/.test(tn);
  if (NONGAME.test(tn) && !gameWordInTitle) return { keep: false, why: "movie/tv/anime" };
  if (inTitle) return { keep: true, why: "title names game" };
  if (inDesc && musicy) return { keep: true, why: "desc names game" };
  return { keep: false, why: inDesc ? "desc names game but not as music" : "game not named" };
}
module.exports = { isGameMusic, namesGame, norm };

// ---- franchise rules ----
// rhythm / licensed-song games: their uploads are pop songs or gameplay, not game scores
const LICENSED_ONLY = /^(guitar hero|rock band|dj hero|just dance|dance central|karaoke revolution|sing ?star|elite beat agents|osu|fuser|rocksmith|beat saber|arcane|habbo hotel)\b/i;
// sports / racing / open-world radio: keep the original score (menus, themes...), drop licensed songs
const LICENSED_MIX = /^(fifa|ea sports fc|madden|nba|nhl|mlb|nfl|tony hawk|skate|ssx|burnout|need for speed|midnight club|grand theft auto|wwe|wwf|def jam|fight night|forza horizon|project gotham|dirt|grid|f1 \d|crazy taxi|jet set radio|sleeping dogs|saints row|watch dogs|the crew|trackmania|wipeout|rock n roll racing|road rash|cruis n)/i;
const SCORE_WORDS = /\b(menu|main menu|theme|main theme|title|title screen|intro|introduction|opening|credits|ending|loading|pause|results|ost|original soundtrack|score|bgm|stage|level|track \d+|race|lap|garage|map|tutorial music)\b/;
const COMMON_WORD_GAMES = /^(journey|control|inside|limbo|flow|flower|rain|prey|prey \(2017\)|anthem|destiny|dreams|blur|grid|distance|session|peak|faith|knack|concord|florence|spore|myst|riven|rage|rage 2|blood|painkiller|unreal|dusk|fable|raft|rust|gothic|gothic 2|risen|outward|kingdom|lisa|off|the forest|the finals|marathon|returnal|deathloop|signalis|norco|dredge|neva|gris|rime|hob|abzu|brotato|webbed|grounded|bodycam|xdefiant|redfall|anthem|starfield|avowed|deadlock|the lab|flow|faith|ib)$/i;

function verdict(m, game) {
  const base = isGameMusic(m, game);
  const tn = norm(m?.t || "");
  // Pokemon titles use shorthand (BW, FRLG, HGSS, ORAS) that the name check can't see
  if (!base.keep && base.why !== "unavailable" && /^(pokemon|pokken|pokepark|new pokemon)/i.test(game) && /\b(pokemon|pkmn|pocket monsters)\b/.test(tn)) return { keep: true, why: "pokemon" };
  if (!base.keep) {
    // titles that clearly say OST/soundtrack still count (e.g. "Pokemon ORAS Soundtrack - ...")
    if (base.why === "game not named" && /\b(ost|o s t|soundtrack|bgm|vgm)\b/.test(tn)) return { keep: true, why: "says soundtrack" };
    if (base.why !== "movie/tv/anime") return base;
    // movie/tv test without the game's own name ("Episode Two", "Season 2" battle pass)
    let t = " " + tn + " ";
    for (const w of norm(game).split(" ")) if (w.length > 1) t = t.replace(new RegExp("\\b" + w + "\\b", "g"), " ");
    if (/\b(movie|film|motion picture|anime|tv series|tv show|netflix|cartoon|live action|commercial|tv spot|advert)\b/.test(t)) return base;
  }
  if (LICENSED_ONLY.test(game)) return { keep: false, why: "licensed-song game" };
  if (LICENSED_MIX.test(game) && !SCORE_WORDS.test(tn)) return { keep: false, why: "licensed song" };
  if (COMMON_WORD_GAMES.test(game.trim()) && !/\b(ost|o s t|soundtrack|bgm|vgm|game|video game|theme|music|main title|title|boss|stage|level|menu|track|credits|ending|intro|opening|battle|score)\b/.test(tn)) return { keep: false, why: "common-word game, no music word" };
  return { keep: true, why: base.why };
}
module.exports.verdict = verdict;
