(function () {
  const CFG = window.SITE_CONFIG;
  const LG = Object.fromEntries(CFG.leagues.map(l => [l.id, l]));
  const state = { tab: "all", headlines: [], games: [], headlinesUpdated: null };
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function ago(iso) {
    if (!iso) return "";
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? " hr ago" : " hrs ago");
    const d = Math.round(h / 24);
    return d + (d === 1 ? " day ago" : " days ago");
  }

  // ---------- ads ----------
  let adsLoaded = false;
  function loadAdScript() {
    if (adsLoaded || !CFG.adsenseClient) return;
    adsLoaded = true;
    if (document.querySelector('script[src*="adsbygoogle"]')) return;   // already in the page head
    const s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + CFG.adsenseClient;
    document.head.appendChild(s);
  }
  function fillAd(el) {
    if (el.dataset.filled) return;
    el.dataset.filled = "1";
    const slot = CFG.adSlots[el.dataset.adSlot] || "";
    if (CFG.adsenseClient && slot) {
      loadAdScript();
      el.classList.add("live");
      el.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(CFG.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    } else {
      el.hidden = true;   // no empty ad boxes until AdSense is approved
    }
  }
  const fillAllAds = () => document.querySelectorAll(".ad-slot").forEach(fillAd);

  // ---------- tabs ----------
  function renderTabs() {
    const ok = l => !window.SD_sports || SD_sports.allows(l);
    const tabs = [{ id: "all", name: "Top Stories" }, ...CFG.leagues.filter(l => ok(l.id))];
    if (state.tab !== "all" && !ok(state.tab)) state.tab = "all";
    $("tabs").innerHTML = tabs.map(t => `<a href="#${t.id}" class="${t.id === state.tab ? "active" : ""}">${esc(t.name)}</a>`).join("") +
      `<a href="#" id="my-sports" role="button">⚙ My sports</a>`;
    $("my-sports").onclick = e => { e.preventDefault(); if (window.SD_sports) SD_sports.open(); };
  }

  // ---------- headlines ----------
  function renderHeadlines() {
    const words = (state.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    const list = state.headlines.filter(h => (state.tab === "all" ? (!window.SD_sports || SD_sports.allows(h.league)) : h.league === state.tab) &&
      words.every(w => (h.title + " " + h.source + " " + ((LG[h.league] || {}).name || "")).toLowerCase().includes(w))).slice(0, words.length ? 200 : 150);
    $("feed-title").textContent = words.length ? `Results for “${state.q.trim()}”` : state.tab === "all" ? "Latest headlines" : `Latest ${LG[state.tab].name} headlines`;
    if (!list.length) { $("headlines").innerHTML = `<li class="empty">${words.length ? "No headlines match that search." : "No headlines yet. Check back shortly."}</li>`; return; }
    const hl = t => { let s = esc(t); words.forEach(w => { s = s.replace(new RegExp("(" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"), "<mark>$1</mark>"); }); return s; };
    const out = [];
    list.forEach((h, i) => {
      out.push(`<li>
        <a class="title" href="${esc(h.link)}" target="_blank" rel="noopener">${hl(h.title)}</a>
        <div class="meta"><span class="badge">${esc((LG[h.league] || {}).name || h.league)}</span><span>${esc(h.source)}</span><span>·</span><span>${ago(h.published)}</span></div>
      </li>`);
      if ((i + 1) % CFG.infeedEvery === 0 && i < list.length - 1)
        out.push(`<li class="ad-row"><div class="ad-slot ad-infeed" data-ad-slot="infeed"></div></li>`);
    });
    $("headlines").innerHTML = out.join("");
    fillAllAds();
  }

  // ---------- scores ----------
  const ORDER = { in: 0, pre: 1, post: 2 };
  function gameHTML(g) {
    const lg = (LG[g.league] || {}).name || g.league;
    const detail = g.state === "pre"
      ? new Date(g.date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
      : g.detail;
    const row = t => `<div class="row ${t.winner ? "win" : ""}"><span>${esc(t.abbr || t.name)}</span><span>${g.state === "pre" ? "" : esc(t.score)}</span></div>`;
    return `<div class="game ${g.state === "in" ? "live" : ""}">
      <div class="st"><span class="lg">${esc(lg)}</span><span>${g.state === "in" ? "● " : ""}${esc(detail)}</span></div>
      ${g.title ? `<div class="gt">${esc(g.title)}</div>` : ""}${row(g.away)}${row(g.home)}</div>`;
  }
  function renderScores() {
    const games = state.games
      .filter(g => state.tab === "all" ? (!window.SD_sports || SD_sports.allows(g.league)) : g.league === state.tab)
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || new Date(a.date) - new Date(b.date));
    const allLink = `<a class="game all-scores" href="scores.html${state.tab === "all" ? "" : "#" + state.tab}">All scores →</a>`;
    $("ticker").innerHTML = (games.length ? games.slice(0, 40).map(gameHTML).join("") : `<div class="empty">No games scheduled right now.</div>`) + allLink;
    const side = games.filter(g => g.state !== "post").slice(0, 10);
    $("games-title").textContent = side.some(g => g.state === "in") ? "Live & upcoming" : "Upcoming games";
    $("games-list").innerHTML = side.length ? side.map(gameHTML).join("") : `<div class="empty">Nothing live or upcoming.</div>`;
  }

  // ESPN public scoreboard → simple game objects (same shape as data/scores.json)
  // team games: away/home · fight cards: the main event · golf/racing: the top two on the leaderboard
  function normEspn(league, data) {
    const nm = x => x.team ? (x.team.abbreviation || x.team.shortDisplayName) : (x.athlete?.shortName || x.athlete?.displayName || "TBD");
    const one = x => x ? { abbr: nm(x), name: x.team?.shortDisplayName || x.athlete?.displayName, score: typeof x.score === "object" ? (x.score?.displayValue ?? "") : (x.score ?? ""), winner: !!x.winner } : { abbr: "TBD", score: "" };
    return (data.events || []).map(ev => {
      const comps = ev.competitions || [], st = ev.status?.type || {};
      const g = { id: ev.id, league, state: st.state || "pre", detail: st.shortDetail || "", date: ev.date };
      if (comps.length > 1) {
        const c = comps[comps.length - 1], cs = c.competitors || [], s2 = c.status?.type || st;
        return { ...g, kind: "fight", title: ev.shortName || ev.name, state: s2.state || g.state, detail: s2.shortDetail || g.detail, away: one(cs[0]), home: one(cs[1]) };
      }
      const cs = (comps[0] || {}).competitors || [];
      if (cs.length > 2 || (cs.length && !cs.some(x => x.homeAway))) {
        const lead = cs.slice().sort((x, y) => (x.order || 999) - (y.order || 999));
        return { ...g, kind: "field", title: ev.shortName || ev.name, away: one(lead[0]), home: one(lead[1]) };
      }
      return { ...g, home: one(cs.find(t => t.homeAway === "home")), away: one(cs.find(t => t.homeAway === "away")) };
    });
  }
  async function fetchLiveScores() {
    const results = await Promise.allSettled(CFG.leagues.map(l =>
      fetch(`https://site.api.espn.com/apis/site/v2/sports/${l.espn}/scoreboard${l.q ? "?" + l.q : ""}`).then(r => r.ok ? r.json() : Promise.reject()).then(d => normEspn(l.id, d))));
    const ok = results.filter(r => r.status === "fulfilled");
    if (!ok.length) return false;
    // keep cached games for any league whose live fetch failed
    const liveLeagues = new Set();
    const games = [];
    results.forEach((r, i) => { if (r.status === "fulfilled") { liveLeagues.add(CFG.leagues[i].id); games.push(...r.value); } });
    state.games = games.concat(state.games.filter(g => !liveLeagues.has(g.league)));
    return true;
  }

  // ---------- data loading ----------
  async function loadJSON(path) {
    const r = await fetch(path + "?t=" + Date.now());
    if (!r.ok) throw new Error(path);
    return r.json();
  }
  // live news straight from ESPN in the visitor's browser, merged with the 30-minute feed
  async function fetchLiveNews() {
    const results = await Promise.allSettled(CFG.leagues.map(l =>
      fetch(`https://site.api.espn.com/apis/site/v2/sports/${l.espn}/news?limit=25`).then(r => r.ok ? r.json() : Promise.reject())
        .then(d => (d.articles || []).filter(a => a.headline && a.links && a.links.web && a.links.web.href && a.type !== "Media")
          .map(a => ({ title: a.headline, link: a.links.web.href, source: "ESPN", published: a.published || a.lastModified, league: l.id })))));
    return results.filter(r => r.status === "fulfilled").flatMap(r => r.value);
  }
  const normT = t => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").slice(0, 70);
  async function loadHeadlines() {
    let feed = [], live = [];
    try {
      const d = await loadJSON("data/headlines.json");
      feed = d.items || [];
    } catch (e) {}
    try { live = await fetchLiveNews(); } catch (e) {}
    const seen = new Set(), merged = [];
    live.concat(feed).forEach(h => { const k = normT(h.title); if (!seen.has(k)) { seen.add(k); merged.push(h); } });
    merged.sort((a, b) => new Date(b.published) - new Date(a.published));
    if (merged.length) state.headlines = merged;
    $("updated").textContent = merged.length ? "Updated " + ago(new Date().toISOString()) : "";
    renderHeadlines();
  }
  async function loadScores() {
    if (!state.games.length) { try { state.games = (await loadJSON("data/scores.json")).games || []; } catch (e) {} }
    if (CFG.liveScores) await fetchLiveScores().catch(() => {});
    renderScores();
  }

  function route() {
    const id = location.hash.slice(1);
    state.tab = LG[id] ? id : "all";
    renderTabs(); renderHeadlines(); renderScores();
    window.scrollTo({ top: 0 });
  }

  $("year").textContent = new Date().getFullYear();
  const qs = new URLSearchParams(location.search).get("q");
  if (qs) { state.q = qs; $("q").value = qs; }
  $("q").addEventListener("input", e => { state.q = e.target.value; renderHeadlines(); });
  window.addEventListener("hashchange", route);
  window.addEventListener("sd-sports", () => { renderTabs(); renderHeadlines(); renderScores(); });
  state.tab = LG[location.hash.slice(1)] ? location.hash.slice(1) : "all";
  renderTabs();
  fillAllAds();
  loadHeadlines();
  loadScores();
  setInterval(loadHeadlines, 2 * 60 * 1000);              // fresh headlines every 2 min
  setInterval(() => {                                       // scores: every 30s while games are live, else every 5 min
    const live = state.games.some(g => g.state === "in");
    if (live || Date.now() % (5 * 60 * 1000) < 30000) loadScores();
  }, 30000);
})();
