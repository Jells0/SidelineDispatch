/* Sideline Dispatch: shared site menu.
   Desktop: top bar with section links. Phones: slim top bar + app-style bottom tab bar.
   Include on every page: <script src="shell.js" data-page="clips"></script>
   (pages in a subfolder add data-root="../") */
(function () {
  const me = document.currentScript;
  const root = me.dataset.root || "";
  const page = me.dataset.page || "";

  const icon = d => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const I = {
    clips: icon('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>'),
    news: icon('<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v9a2 2 0 0 1-2 2"/><path d="M7 9h7M7 12.5h7M7 16h4"/>'),
    playbook: icon('<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M9 7h7"/>'),
    community: icon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4.5"/>'),
    profile: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    groups: icon('<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.6"/><path d="M3 20c.8-3.4 3.2-5.3 6-5.3s5.2 1.9 6 5.3"/><path d="M15.5 14.8c2.6-.3 4.6 1.3 5.5 4.2"/>'),
    messages: icon('<path d="M4 5h16v11H9l-5 4z"/>'),
    post: icon('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>'),
    scores: icon('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 5v14"/><path d="M7 10v4M16 10h2v4h-2"/>'),
    search: icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')
  };
  const items = [
    ["clips", "Clips", root + "./"],
    ["scores", "Scores", root + "scores.html"],
    ["news", "News", root + "news.html"],
    ["playbook", "Playbook", root + "playbook.html"],
    ["community", "Community", root + "community.html"],
    ["groups", "Groups", root + "groups.html"],
    ["messages", "Messages", root + "messages.html"],
  ];
  // phones: TikTok-style tab bar with a center "+" (News and Playbook sit in the top bar)
  const tabs = [
    ["clips", "Clips", root + "./"],
    ["community", "Community", root + "community.html"],
    ["post", "Post", root + "./#post"],
    ["groups", "Groups", root + "groups.html"],
    ["messages", "Inbox", root + "messages.html"],
  ];

  // who's signed in? (read from the saved session, no network call needed)
  let username = null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^sb-.*-auth-token$/.test(k)) {
        const s = JSON.parse(localStorage.getItem(k));
        const u = s && (s.user || (s.currentSession && s.currentSession.user));
        if (u) username = (u.user_metadata && u.user_metadata.username) || "fan";
      }
    }
    const saved = localStorage.getItem("sd_username");
    if (username && saved) username = saved;
  } catch (e) {}
  const initial = username ? username[0].toUpperCase() : "";
  const acct = username
    ? '<a class="acct" href="' + root + 'profile.html" title="Your profile"><span class="avatar sm" style="background:' + color(username) + '">' + initial + "</span><span class=\"acct-name\">@" + esc(username) + "</span></a>"
    : '<a class="acct signin" href="' + root + 'profile.html">Sign in</a>';

  // logo: the yard marker (SD painted on the field)
  const MARK = '<svg class="logo-mark" viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><rect width="64" height="64" rx="10" fill="#1F7A3E"/><path d="M0 10h64M0 54h64" stroke="#fff" stroke-width="2.5" opacity=".6"/><path d="M8 32l7-5v10z" fill="#fff"/><text x="38" y="43" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-size="30" fill="#fff" textLength="34" lengthAdjust="spacingAndGlyphs">SD</text></svg>';
  const addHead = (tag, attrs) => { const el = document.createElement(tag); Object.assign(el, attrs); document.head.appendChild(el); };
  if (!document.querySelector('link[rel="icon"]')) addHead("link", { rel: "icon", type: "image/svg+xml", href: root + "favicon.svg" });
  addHead("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@800&display=swap" });

  // ---- app (alpha): lets phones install the site as a full-screen home-screen app ----
  addHead("link", { rel: "manifest", href: "/manifest.webmanifest" });
  const meta = (name, content) => { if (!document.querySelector('meta[name="' + name + '"]')) addHead("meta", { name, content }); };
  meta("theme-color", "#0b1f3a");
  meta("apple-mobile-web-app-capable", "yes");
  meta("mobile-web-app-capable", "yes");
  meta("apple-mobile-web-app-title", "Sideline");
  meta("apple-mobile-web-app-status-bar-style", "black");
  const ati = document.querySelector('link[rel="apple-touch-icon"]');
  if (ati) ati.href = "/apple-touch-icon.png"; else addHead("link", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" });
  const inApp = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (inApp) document.documentElement.classList.add("in-app");
  // store app (iPhone / Android): already installed, so hide every "Get the app" link
  const storeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (storeApp) { document.documentElement.classList.add("store-app"); const st = document.createElement("style"); st.textContent = 'a[href$="app.html"]{display:none!important}'; document.head.appendChild(st); }
  // iPhone app: no web ads until Google's in-app ad setup for iPhone is added (AdSense rules for apps)
  if (storeApp && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios") {
    const st2 = document.createElement("style"); st2.textContent = ".ad-slot,ins.adsbygoogle,.google-auto-placed{display:none!important}"; document.head.appendChild(st2);
    window.adsbygoogle = window.adsbygoogle || []; window.adsbygoogle.pauseAdRequests = 1;   // no ad requests at all, so no ad data leaves the iPhone app
  }
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); window.__sdInstall = e; window.dispatchEvent(new Event("sd-installable")); });

  const header = document.getElementById("site-header");
  if (header) {
    header.innerHTML =
      '<div class="wrap header-row">' +
      '<a class="logo" href="' + root + './" aria-label="Sideline Dispatch home">' + MARK + '<span class="logo-text"><span>SIDELINE</span><i></i><span>DISPATCH</span></span></a>' +
      '<nav class="main-nav" aria-label="Sections">' +
      items.map(([k, label, href]) => '<a href="' + href + '"' + (k === page ? ' class="active" aria-current="page"' : "") + ">" + I[k] + "<span>" + label + "</span></a>").join("") +
      "</nav>" +
      '<a class="search-btn m-only news-btn' + (page === "scores" ? " active" : "") + '" href="' + root + 'scores.html" aria-label="Live scores">' + I.scores + "</a>" +
      '<a class="search-btn m-only' + (page === "news" ? " active" : "") + '" href="' + root + 'news.html" aria-label="News">' + I.news + "</a>" +
      '<a class="search-btn m-only' + (page === "playbook" ? " active" : "") + '" href="' + root + 'playbook.html" aria-label="Playbook">' + I.playbook + "</a>" +
      '<a class="search-btn' + (page === "search" ? " active" : "") + '" href="' + root + 'search.html" aria-label="Search">' + I.search + "</a>" + acct + "</div>";
  }

  const bar = document.createElement("nav");
  bar.className = "bottom-bar";
  bar.setAttribute("aria-label", "Sections");
  bar.innerHTML = tabs.map(([k, label, href]) => '<a href="' + href + '"' + (k === page ? ' class="active" aria-current="page"' : "") + (k === "post" ? ' class="post-tab"' : "") + ">" +
      (k === "post" ? '<span class="plus">+</span>' : I[k]) + "<span>" + label + "</span></a>").join("");
  document.body.appendChild(bar);
  document.body.classList.add("has-shell");
  // load the next page the moment you start tapping a link, so pages open instantly
  if (HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules") && !document.querySelector('script[type="speculationrules"]')) {
    const sr = document.createElement("script"); sr.type = "speculationrules";
    sr.textContent = JSON.stringify({ prerender: [{ where: { and: [{ href_matches: "/*" }, { not: { href_matches: "/admin.html" } }, { not: { href_matches: "/messages.html*" } }] }, eagerness: "moderate" }] });
    document.head.appendChild(sr);
  }
  // every page links to About / Privacy / Terms / Contact (pages without their own footer get a small one)
  if (!document.querySelector(".site-footer") && !["clips", "messages"].includes(page)) {
    const ft = document.createElement("footer"); ft.className = "site-footer";
    ft.innerHTML = '<div class="wrap"><p><a href="' + root + 'about.html">About</a> · <a href="' + root + 'privacy.html">Privacy Policy</a> · <a href="' + root + 'terms.html">Terms &amp; Community Rules</a> · <a href="' + root + 'copyright.html">Copyright</a> · <a href="' + root + 'about.html#contact">Contact</a> · <a href="#feedback">Feedback</a></p><p class="muted">© ' + new Date().getFullYear() + ' Sideline Dispatch</p></div>';
    const bb = document.querySelector(".bottom-bar"); document.body.insertBefore(ft, bb || null);
  }
  const fp = document.querySelector(".site-footer p");
  if (fp && !fp.querySelector('a[href$="app.html"]')) fp.insertAdjacentHTML("beforeend", ' · <a href="' + root + 'app.html">Get the app</a>');
  // inside the installed app, a small ALPHA tag next to the logo
  if (inApp) {
    const lt = document.querySelector(".logo-text");
    if (lt) lt.insertAdjacentHTML("afterend", '<span class="alpha-tag" style="background:#d7263d;color:#fff;font-size:9px;font-weight:800;letter-spacing:.6px;border-radius:999px;padding:2px 6px;margin-left:6px;align-self:center">ALPHA</span>');
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function color(name) {
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return "hsl(" + h + ",55%,42%)";
  }
  window.SD_avatarColor = color;

  // ---------- "My sports": which sports show up in clips and news (everyone; saved to the account when signed in) ----------
  const SPORTS = [
    ["nfl", "NFL", ["nfl"]], ["ncaaf", "College Football", ["ncaaf"]], ["nba", "NBA", ["nba", "gleague"]], ["ncaab", "College Basketball", ["ncaab"]],
    ["mlb", "MLB", ["mlb"]], ["nhl", "NHL", ["nhl"]], ["soccer", "Soccer", ["epl", "laliga", "bundesliga", "seriea", "ligue1", "ucl", "uel", "mls", "facup"]],
    ["fight", "UFC & Boxing", ["ufc", "boxing"]], ["wwe", "WWE", ["wwe"]], ["golf", "Golf", ["golf"]],
    ["tennis", "Tennis", ["tennis"]], ["nascar", "Racing", ["nascar", "f1", "racing"]], ["pbr", "Bull Riding", ["pbr"]]
  ];
  const readPicks = () => { try { const v = JSON.parse(localStorage.getItem("sd_sports")); return Array.isArray(v) && v.length ? v : null; } catch (e) { return null; } };
  const SDS = window.SD_sports = {
    list: SPORTS,
    picks: readPicks,                                   // null = all sports
    leagues() { const p = readPicks(); return p ? new Set(SPORTS.filter(x => p.includes(x[0])).flatMap(x => x[2])) : null; },
    allows(league) { const l = SDS.leagues(); return !l || !league || league === "other" || l.has(league); },
    set(arr, fromAccount) {
      const all = !arr || !arr.length || arr.length === SPORTS.length;
      try { all ? localStorage.removeItem("sd_sports") : localStorage.setItem("sd_sports", JSON.stringify(arr)); } catch (e) {}
      window.dispatchEvent(new CustomEvent("sd-sports"));
      if (!fromAccount) saveToAccount(all ? null : arr);
    },
    open: openPicker
  };
  function client() {
    const C = window.SITE_CONFIG || {};
    if (!window.supabase || !C.supabaseUrl || !C.supabaseAnonKey) return null;
    return (window.SD && window.SD.client && window.SD.client()) || window.SD_sb || (window.SD_sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey));
  }
  async function saveToAccount(val) {
    const c = client(); if (!c) return;
    try { const { data } = await c.auth.getSession(); if (data.session) await c.from("profiles").update({ sports: val }).eq("user_id", data.session.user.id); } catch (e) {}
  }
  function openPicker() {
    document.querySelectorAll(".sp-wrap").forEach(x => x.remove());
    const cur = readPicks();
    const w = document.createElement("div"); w.className = "sp-wrap";
    w.innerHTML = '<div class="sp-sheet" role="dialog" aria-label="My sports"><div class="sp-head"><b>My sports</b><button class="sp-x" aria-label="Close">×</button></div>' +
      '<p class="sp-sub">Pick the sports you want in your clips and news.</p>' +
      '<label class="sp-all"><input type="checkbox" id="sp-all"' + (cur ? "" : " checked") + "> <span>All sports</span></label>" +
      '<div class="sp-grid">' + SPORTS.map(x => '<label class="sp-item"><input type="checkbox" value="' + x[0] + '"' + (!cur || cur.includes(x[0]) ? " checked" : "") + "><span>" + x[1] + "</span></label>").join("") + "</div>" +
      '<div class="sp-foot"><span class="sp-note" id="sp-note"></span><button class="sp-save" id="sp-save">Save</button></div></div>';
    document.body.appendChild(w);
    const boxes = [...w.querySelectorAll(".sp-grid input")], all = w.querySelector("#sp-all"), save = w.querySelector("#sp-save");
    const sync = () => { const n = boxes.filter(b => b.checked).length; all.checked = n === boxes.length; save.disabled = n === 0; w.querySelector("#sp-note").textContent = n === 0 ? "Pick at least one" : n === boxes.length ? "Showing every sport" : n + " selected"; };
    all.onchange = () => { boxes.forEach(b => b.checked = all.checked); sync(); };
    boxes.forEach(b => b.onchange = sync); sync();
    w.addEventListener("click", e => { if (e.target === w || e.target.closest(".sp-x")) w.remove(); });
    save.onclick = () => { SDS.set(boxes.filter(b => b.checked).map(b => b.value)); w.remove(); };
  }
  // ---------- Feedback: goes to the admin inbox (admin.html → Feedback), separate from clip approvals ----------
  function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
  async function ensureClient() {
    if (!window.SITE_CONFIG) await loadScript(root + "config.js").catch(() => {});
    if (!window.supabase) await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2").catch(() => {});
    return client();
  }
  function openFeedback(kind) {
    document.querySelectorAll(".sp-wrap").forEach(x => x.remove());
    const w = document.createElement("div"); w.className = "sp-wrap";
    const K = [["idea", "💡 Idea"], ["bug", "🐞 Bug"], ["content", "🚩 Content issue"], ["other", "💬 Other"]];
    w.innerHTML = '<form class="sp-sheet fb-form" role="dialog" aria-label="Send feedback"><div class="sp-head"><b>Send feedback</b><button type="button" class="sp-x" aria-label="Close">×</button></div>' +
      '<p class="sp-sub">Tell us what to fix or what you want next. It goes straight to the Sideline Dispatch team.</p>' +
      '<div class="fb-kinds">' + K.map(k => '<label><input type="radio" name="fbk" value="' + k[0] + '"' + (k[0] === (kind || "idea") ? " checked" : "") + "><span>" + k[1] + "</span></label>").join("") + "</div>" +
      '<textarea id="fb-body" maxlength="2000" rows="5" required placeholder="What\'s on your mind?"></textarea>' +
      (username ? "" : '<input id="fb-contact" type="email" maxlength="200" placeholder="Your email (optional, if you want a reply)">') +
      '<div class="sp-foot"><span class="sp-note" id="fb-note">' + (username ? "Sent as @" + esc(username) : "") + '</span><button class="sp-save" id="fb-send">Send</button></div></form>';
    document.body.appendChild(w);
    const f = w.querySelector("form"), note = w.querySelector("#fb-note"), send = w.querySelector("#fb-send");
    w.addEventListener("click", e => { if (e.target === w || e.target.closest(".sp-x")) w.remove(); });
    setTimeout(() => w.querySelector("#fb-body").focus(), 50);
    f.onsubmit = async e => {
      e.preventDefault();
      const body = w.querySelector("#fb-body").value.trim();
      if (body.length < 3) { note.textContent = "Add a few more words"; return; }
      send.disabled = true; note.textContent = "Sending…";
      const c = await ensureClient();
      if (!c) { send.disabled = false; note.textContent = "Couldn't connect. Try again."; return; }
      let uid = null; try { const { data } = await c.auth.getSession(); uid = data.session ? data.session.user.id : null; } catch (er) {}
      const ct = w.querySelector("#fb-contact");
      const row = { kind: (f.querySelector("input[name=fbk]:checked") || {}).value || "other", body, page: location.pathname + location.hash };
      if (uid) row.user_id = uid;
      if (ct && ct.value.trim()) row.contact = ct.value.trim();
      const { error } = await c.from("feedback").insert(row);
      if (error) { send.disabled = false; note.textContent = /recent|minute/.test(error.message) ? error.message : "Couldn't send. Try again."; return; }
      f.innerHTML = '<div class="sp-head"><b>Thanks! 🙌</b><button type="button" class="sp-x" aria-label="Close">×</button></div><p class="sp-sub">We read every message. Your feedback is how the site gets better.</p>';
      setTimeout(() => w.remove(), 2500);
    };
  }
  window.SD_feedback = { open: openFeedback };
  window.SD_user = username;
  window.SD_ensureClient = ensureClient;

  // ---------- Blocking: a blocked fan's takes, comments, posts and clips disappear everywhere for you ----------
  (function () {
    const lc = x => String(x || "").toLowerCase();
    let set; try { set = new Set(JSON.parse(localStorage.getItem("sd_blocked") || "[]")); } catch (e) { set = new Set(); }
    const save = () => { try { localStorage.setItem("sd_blocked", JSON.stringify([...set])); } catch (e) {} };
    window.SD_isBlocked = u => set.has(lc(u));
    const BOX = ".take, .cm-row, .post, .grow-row";
    function sweep() {
      document.querySelectorAll('a[href*="profile.html?u="]').forEach(a => {
        let u = null; try { u = new URL(a.getAttribute("href"), location.href).searchParams.get("u"); } catch (e) {}
        const box = a.closest(BOX); if (!box) return;
        const hide = set.has(lc(u));
        if (hide) { box.style.display = "none"; box.dataset.sdBlocked = "1"; }
        else if (box.dataset.sdBlocked) { box.style.display = ""; delete box.dataset.sdBlocked; }
      });
    }
    let t = 0; const soon = () => { clearTimeout(t); t = setTimeout(sweep, 60); };
    const start = () => { sweep(); new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
    async function me(c) { try { const { data } = await c.auth.getSession(); return data.session ? data.session.user : null; } catch (e) { return null; } }
    async function sync() {
      const c = await ensureClient(); if (!c) return;
      const u = await me(c);
      if (!u) { if (set.size) { set = new Set(); save(); sweep(); } return; }
      const { data: b, error } = await c.from("blocks").select("blocked").eq("blocker", u.id);
      if (error) return;
      const ids = (b || []).map(x => x.blocked);
      const names = ids.length ? ((await c.from("profiles").select("username").in("user_id", ids)).data || []).map(x => lc(x.username)) : [];
      set = new Set(names); save(); sweep();
    }
    window.SD_blocks = {
      has: u => set.has(lc(u)),
      async block(uid, uname) {
        const c = await ensureClient(), u = c && await me(c); if (!u) return false;
        const { error } = await c.from("blocks").insert({ blocker: u.id, blocked: uid });
        if (error && error.code !== "23505") return false;
        set.add(lc(uname)); save(); sweep();
        c.from("content_reports").insert({ kind: "block", ref: String(uid), reported_user: uid, reporter: u.id, reason: "blocked" }).then(() => {}, () => {});
        return true;
      },
      async unblock(uid, uname) {
        const c = await ensureClient(), u = c && await me(c); if (!u) return false;
        const { error } = await c.from("blocks").delete().eq("blocker", u.id).eq("blocked", uid);
        if (error) return false;
        set.delete(lc(uname)); save(); sweep(); return true;
      },
      async report(kind, ref, reportedUser, reason) {
        const c = await ensureClient(), u = c && await me(c); if (!u) return "signin";
        const { error } = await c.from("content_reports").insert({ kind, ref: String(ref), reported_user: reportedUser || null, reporter: u.id, reason: reason || null });
        return error && error.code !== "23505" ? "error" : "ok";
      },
      sync
    };
    window.addEventListener("load", () => setTimeout(sync, 400));
  })();

  // ---------- Alerts (score alerts, replies, messages): the sheet lives in push.js, loaded when needed ----------
  let pushLoad = null;
  const loadPush = () => pushLoad || (pushLoad = loadScript(root + "push.js?v=1"));
  window.SD_alerts = { open() { loadPush().then(() => window.SD_push && SD_push.open()).catch(() => {}); } };
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href$="#alerts"],[data-alerts]'); if (!a) return;
    e.preventDefault(); SD_alerts.open();
  });
  if (location.hash === "#alerts") window.addEventListener("load", () => SD_alerts.open());
  try {   // alerts already on: keep this device's settings in step after signing in or out
    const t = localStorage.getItem("sd_push_token"), was = (localStorage.getItem("sd_push_user") || "").split("|")[0];
    if (t && was !== (username || "")) window.addEventListener("load", () => loadPush().then(() => SD_push.sync()).catch(() => {}));
  } catch (e) {}
  // store app: tapping an alert opens the right page
  try {
    const C = window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.PushNotifications) {
      C.Plugins.PushNotifications.addListener("pushNotificationActionPerformed", a => {
        const d = (a && a.notification && a.notification.data) || {}; if (d.url) location.href = d.url;
      });
    }
  } catch (e) {}
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href$="#feedback"],[data-feedback]'); if (!a) return;
    e.preventDefault(); openFeedback();
  });
  if (location.hash === "#feedback") window.addEventListener("load", () => openFeedback());

  // signed in? load their saved sports so the choice follows them to any device
  if (username) window.addEventListener("load", async function () {
    const c = client(); if (!c) return;
    try {
      const { data } = await c.auth.getSession(); if (!data.session) return;
      const r = await c.from("profiles").select("sports").eq("user_id", data.session.user.id).maybeSingle();
      const acct = r.data && r.data.sports, local = readPicks();
      if (JSON.stringify(acct || null) !== JSON.stringify(local)) SDS.set(acct, true);
    } catch (e) {}
  });

  // unread message badge (pages that load accounts only)
  if (username) window.addEventListener("load", function () {
    const C = window.SITE_CONFIG || {};
    if (!window.supabase || !C.supabaseUrl || !C.supabaseAnonKey) return;
    const client = (window.SD && window.SD.client && window.SD.client()) || window.SD_sb || (window.SD_sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey));
    const paint = n => document.querySelectorAll('a[href$="messages.html"]').forEach(a => {
      let b = a.querySelector(".nbadge");
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("i"); b.className = "nbadge"; a.appendChild(b); }
      b.textContent = n > 99 ? "99+" : n;
    });
    const check = () => client.rpc("unread_total").then(r => paint(r.data || 0), () => {});
    window.SD_refreshUnread = check;
    check(); setInterval(check, 45000);
  });
})();
