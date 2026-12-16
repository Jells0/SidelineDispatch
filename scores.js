/* Sideline Dispatch: full live scoreboard (ESPN public scoreboards, fetched in the visitor's browser) */
(function () {
  const CFG = window.SITE_CONFIG, $ = id => document.getElementById(id);
  const LG = Object.fromEntries(CFG.leagues.map(l => [l.id, l]));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ok = id => !window.SD_sports || SD_sports.allows(id);
  let tab = "all", day = 0, games = {}, timer = null, lastAt = null;

  // ads (hidden until AdSense is approved)
  document.querySelectorAll(".ad-slot").forEach(el => {
    const slot = (CFG.adSlots || {})[el.dataset.adSlot];
    if (!CFG.adsenseClient || !slot) { el.hidden = true; return; }
    if (!document.querySelector('script[src*="adsbygoogle"]')) { const s = document.createElement("script"); s.async = true; s.crossOrigin = "anonymous"; s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + CFG.adsenseClient; document.head.appendChild(s); }
    el.classList.add("live");
    el.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(CFG.adsenseClient) + '" data-ad-slot="' + esc(slot) + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  });

  const ymd = off => { const d = new Date(); d.setDate(d.getDate() + off); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); };
  function one(x) {
    if (!x) return { name: "TBD", score: "" };
    const t = x.team || {}, a = x.athlete || {};
    return { name: t.shortDisplayName || t.displayName || a.displayName || a.shortName || "TBD", logo: t.logo || (a.flag && a.flag.href) || "",
             score: typeof x.score === "object" ? (x.score && x.score.displayValue) || "" : (x.score ?? ""), winner: !!x.winner,
             rank: x.curatedRank && x.curatedRank.current < 99 ? x.curatedRank.current : "",
             rec: (x.records && x.records[0] && x.records[0].summary) || "" };
  }
  function norm(league, data) {
    return (data.events || []).map(ev => {
      const comps = ev.competitions || [], st = (ev.status && ev.status.type) || {};
      const g = { id: ev.id, league, state: st.state || "pre", detail: st.shortDetail || st.detail || "", date: ev.date, link: ((ev.links || [])[0] || {}).href };
      if (comps.length > 1) {   // fight card → main event
        const c = comps[comps.length - 1], cs = c.competitors || [], s2 = (c.status && c.status.type) || st;
        return Object.assign(g, { title: ev.name, state: s2.state || g.state, detail: s2.shortDetail || g.detail, rows: [one(cs[0]), one(cs[1])] });
      }
      const c = comps[0] || {}, cs = c.competitors || [];
      g.tv = ((c.broadcasts || [])[0] || {}).names ? c.broadcasts[0].names.join(", ") : "";
      if (cs.length > 2 || (cs.length && !cs.some(x => x.homeAway))) {   // golf / racing → leaderboard top 3
        const lead = cs.slice().sort((a, b) => (a.order || 999) - (b.order || 999)).slice(0, 3);
        return Object.assign(g, { title: ev.name, field: true, rows: lead.map(one) });
      }
      return Object.assign(g, { rows: [one(cs.find(t => t.homeAway === "away")), one(cs.find(t => t.homeAway === "home"))] });
    });
  }
  async function fetchLeague(l) {
    const q = "dates=" + ymd(day) + (l.q ? "&" + l.q : "");
    const r = await fetch("https://site.api.espn.com/apis/site/v2/sports/" + l.espn + "/scoreboard?" + q);
    if (!r.ok) throw new Error(l.id);
    return norm(l.id, await r.json());
  }
  async function load() {
    const want = CFG.leagues.filter(l => tab === "all" ? ok(l.id) : l.id === tab);
    const res = await Promise.allSettled(want.map(fetchLeague));
    res.forEach((r, i) => { if (r.status === "fulfilled") games[want[i].id] = r.value; });
    lastAt = new Date(); paint(); schedule();
  }
  function schedule() {
    clearTimeout(timer);
    const live = Object.values(games).flat().some(g => g.state === "in");
    timer = setTimeout(load, live ? 30000 : 5 * 60000);   // every 30s while anything is live
  }
  const ORDER = { in: 0, pre: 1, post: 2 };
  function card(g) {
    const when = g.state === "pre" ? new Date(g.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : g.detail;
    const decided = g.state === "post" && g.rows.some(r => r.winner);
    return '<a class="sg' + (g.state === "in" ? " live" : "") + '" href="' + esc(g.link || "#") + '" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;display:block">' +
      '<div class="st"><span>' + (g.state === "in" ? '<span class="livepill"></span>' : "") + esc(when) + "</span><span>" + (g.state === "pre" && g.tv ? esc(g.tv) : "") + "</span></div>" +
      (g.title ? '<div class="t">' + esc(g.title) + "</div>" : "") +
      g.rows.map((r, i) => '<div class="r' + (decided && !r.winner ? " lose" : "") + '"><span class="nm">' + (g.field ? (i + 1) + ". " : "") +
        (r.logo ? '<img src="' + esc(r.logo) + '" alt="" loading="lazy">' : "") + (r.rank ? '<span class="rk">' + r.rank + "</span>" : "") + esc(r.name) +
        (r.rec && g.state === "pre" ? ' <span class="rk">(' + esc(r.rec) + ")</span>" : "") + '</span><span class="sc">' + (g.state === "pre" ? "" : esc(r.score)) + "</span></div>").join("") +
      "</a>";
  }
  function paint() {
    const ids = tab === "all" ? CFG.leagues.map(l => l.id).filter(ok) : [tab];
    let total = 0, liveN = 0;
    const secs = ids.map(id => {
      const list = (games[id] || []).slice().sort((a, b) => ORDER[a.state] - ORDER[b.state] || new Date(a.date) - new Date(b.date));
      if (!list.length) return "";
      total += list.length; liveN += list.filter(g => g.state === "in").length;
      return '<section class="lg-sec"><h2>' + esc(LG[id].name) + ' <span class="n">' + list.length + (list.length === 1 ? " event" : " games") + "</span></h2>" +
        '<div class="sgrid">' + list.map(card).join("") + "</div></section>";
    }).join("");
    $("board").innerHTML = secs || '<div class="sc-empty">No ' + (tab === "all" ? "" : esc(LG[tab].name) + " ") + "games " + (day === 0 ? "today" : day < 0 ? "that day" : "scheduled that day") + ". Try another day.</div>";
    $("sc-upd").innerHTML = (liveN ? "<b>● " + liveN + " live</b> · " : "") + (lastAt ? "Updated " + lastAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "");
    $("sc-title").textContent = (tab === "all" ? "" : LG[tab].name + " ") + "Scores";
    document.title = (tab === "all" ? "Live Scores" : LG[tab].name + " Scores") + " — Sideline Dispatch";
  }
  function renderTabs() {
    const list = [{ id: "all", name: "All sports" }].concat(CFG.leagues.filter(l => ok(l.id)));
    if (tab !== "all" && !ok(tab)) tab = "all";
    $("tabs").innerHTML = list.map(t => '<a href="#' + t.id + '"' + (t.id === tab ? ' class="active"' : "") + ">" + esc(t.name) + "</a>").join("") +
      '<a href="#" id="my-sports" role="button">⚙ My sports</a>';
    $("my-sports").onclick = e => { e.preventDefault(); if (window.SD_sports) SD_sports.open(); };
    const on = $("tabs").querySelector(".active"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  function renderDays() {
    const lab = o => o === 0 ? "Today" : o === -1 ? "Yesterday" : o === 1 ? "Tomorrow" : new Date(Date.now() + o * 864e5).toLocaleDateString([], { weekday: "short" });
    $("days").innerHTML = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map(o => '<button data-d="' + o + '"' + (o === day ? ' class="on"' : "") + ">" + lab(o) +
      "<small>" + new Date(Date.now() + o * 864e5).toLocaleDateString([], { month: "short", day: "numeric" }) + "</small></button>").join("");
    const on = $("days").querySelector(".on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  $("days").addEventListener("click", e => {
    const b = e.target.closest("button[data-d]"); if (!b) return;
    day = Number(b.dataset.d); games = {}; renderDays(); $("board").innerHTML = '<p class="muted">Loading scores…</p>'; load();
  });
  function route() {
    const id = location.hash.slice(1); tab = LG[id] ? id : "all";
    renderTabs(); $("board").innerHTML = '<p class="muted">Loading scores…</p>'; load();
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("sd-sports", route);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && lastAt && Date.now() - lastAt > 30000) load(); });
  renderDays(); route();
})();
