(function () {
  const CFG = window.SITE_CONFIG;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LG = Object.assign({ facup: "FA Cup", racing: "Racing" }, Object.fromEntries(CFG.leagues.map(l => [l.id, l.name])));
  const MAX_MB = 50, MAX_SECONDS = 90, AD_EVERY = 6;

  const sb = (CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase)
    ? ((window.SD && SD.client()) || window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey)) : null;
  let user = null, muted = true;
  // Sound is ON by default. Browsers only allow a video to start by itself silently, so clips start muted
  // and sound switches on automatically the first time you touch the page (your first swipe or tap).
  let wantSound = true;
  try { wantSound = sessionStorage.getItem("sd_sound") !== "0"; } catch (x) {}
  function soundOn() {
    if (!wantSound || !muted) return;
    muted = false; window.__justOn = true; setTimeout(() => { window.__justOn = false; }, 400);
    document.querySelectorAll(".reel video").forEach(v => { v.muted = false; });
    document.querySelectorAll(".yt-holder iframe").forEach(f => { ytCmd(f, "unMute"); ytCmd(f, "setVolume", [100]); });
    document.querySelectorAll("[data-sound]").forEach(b => b.textContent = "🔊");
    const hint = document.getElementById("sound-hint"); if (hint) hint.remove();
  }
  ["pointerdown", "touchend", "keydown", "click"].forEach(ev => document.addEventListener(ev, soundOn, { capture: true, passive: true }));
  if (!sb) $("post-btn").hidden = true;

  // ---------- feed ----------
  const publicUrl = path => sb.storage.from("clips").getPublicUrl(path).data.publicUrl;

  // official league highlights (YouTube embeds, refreshed by the 30-minute updater)
  // Preview picture that matches exactly what the player will show, so nothing jumps when the video starts.
  //  - normal vertical Short: vertical picture, filling the screen (same as the player)
  //  - Short filmed square/sideways: shown letterboxed in the middle, and the player is sized the same way
  //  - widescreen video: 16:9 picture with no black bars
  const ytThumb = (id, short) => short
    ? '<img src="https://i.ytimg.com/vi/' + id + '/oar2.jpg" alt="" decoding="async" onload="SDthumb(this)" onerror="SDthumb(this,1)">'
    : '<img src="https://i.ytimg.com/vi/' + id + '/mqdefault.jpg" alt="" decoding="async">';
  window.SDthumb = (img, failed) => {
    const holder = img.closest(".yt-holder"); if (!holder) return;
    if (failed) {   // no vertical picture: crop the vertical frame out of the standard one
      if (img.dataset.f) return; img.dataset.f = 1;
      holder.classList.add("crop43"); img.src = img.src.replace("oar2.jpg", "hqdefault.jpg"); return;
    }
    if (img.dataset.f) return;
    const r = img.naturalWidth / img.naturalHeight;
    if (r > 0.62) holder.classList.add("fit");   // not a 9:16 clip: letterbox picture and player alike
  };
  function ytReel(h) {
    const id = esc(h.id);
    meta["y:" + h.id] = Object.assign(meta["y:" + h.id] || {}, { title: h.title });
    return '<section class="reel" data-yt="' + id + '" data-key="y:' + id + '"><div class="reel-inner' + (h.short ? "" : " wide") + '">' +
      '<div class="stage"><div class="yt-holder">' + ytThumb(id, h.short) + '</div><div class="tap-layer" aria-hidden="true"></div>' +
      '<div class="vtools"><button class="icon-btn" data-sound title="Sound">' + (muted ? "🔇" : "🔊") + '</button></div></div>' +
      '<div class="bar"><div class="info"><div class="who">' + esc(h.channel) + ' <span class="verified" title="Official league channel">✓</span></div>' +
      '<div class="cap">' + esc(h.title) + '</div></div>' +
      '<div class="side">' + sideHTML("y:" + h.id) + "</div></div></div></section>";
  }

  function reelHTML(c) {
    meta["c:" + c.id] = Object.assign(meta["c:" + c.id] || {}, { title: c.caption || "Clip by @" + c.author });
    return '<section class="reel" data-key="c:' + esc(c.id) + '"><div class="reel-inner">' +
      '<div class="stage"><video data-src="' + esc(publicUrl(c.path)) + '" playsinline loop muted preload="none"></video>' +
      '<div class="vtools"><button class="icon-btn" data-sound title="Sound">' + (muted ? "🔇" : "🔊") + "</button>" +
      '<button class="icon-btn" data-report="' + esc(c.id) + '" title="Report this clip">⚑</button></div></div>' +
      '<div class="bar"><div class="info"><div class="who"><a href="profile.html?u=' + esc(c.author) + '">@' + esc(c.author) + "</a>" +
      (c.league && LG[c.league] ? ' <span class="badge">' + esc(LG[c.league]) + "</span>" : "") + "</div>" +
      (c.caption ? '<div class="cap">' + esc(c.caption) + "</div>" : "") + "</div>" +
      '<div class="side">' + sideHTML("c:" + c.id) + "</div></div></div></section>";
  }
  // like / show-less / share
  let ccount = {};   // clip key -> number of comments
  function sideHTML(key) {
    return voteButtons(key) + '<button class="icon-btn vote" data-comments title="Comments">💬<small>' + fmt(ccount[key] || 0) + "</small></button>" +
      '<button class="icon-btn" data-share title="Share">↗</button>';
  }
  const adReel = () => '<section class="reel reel-ad"><div class="reel-inner"><div class="ad-slot" data-ad-slot="infeed"></div></div></section>';

  // ---------- likes, dislikes and the "For You" ranking ----------
  // Every visitor's likes/dislikes are remembered on their device; signed-in votes are also saved to
  // their account (so their feed follows them) and count toward each clip's public like total.
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  let myVotes = store.get("sd_votes", {});   // key -> 1 | -1
  let seen = store.get("sd_seen", {});       // key -> timestamp first watched
  let shown = store.get("sd_shown", {});     // key -> last time it was on screen (even for a second)
  let totals = {};                           // key -> { likes, dislikes }
  const meta = {};                           // key -> { league, src }

  function voteButtons(key) {
    const k = esc(key), t = totals[key] || { likes: 0, dislikes: 0 }, v = myVotes[key] || 0;
    return '<button class="icon-btn vote' + (v === 1 ? " on" : "") + '" data-vote="1" data-key="' + k + '" title="Like">♥<small>' + fmt(t.likes) + "</small></button>" +
      '<button class="icon-btn vote' + (v === -1 ? " on" : "") + '" data-vote="-1" data-key="' + k + '" title="Show me less like this">👎</button>';
  }
  const fmt = n => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n || "");

  // how much this viewer likes a league / channel / poster, from -1 to 1
  function affinity() {
    const sums = {};
    Object.entries(myVotes).forEach(([key, v]) => {
      const m = meta[key]; if (!m) return;
      ["L:" + m.league, "S:" + m.src].forEach(f => { const s = sums[f] || (sums[f] = [0, 0]); s[0] += v; s[1]++; });
    });
    const out = {};
    Object.entries(sums).forEach(([f, [sum, n]]) => out[f] = sum / (n + 2));
    return out;
  }

  function rank(items) {
    const aff = affinity(), now = Date.now();
    return items
      .filter(it => myVotes[it.key] !== -1 && !(window.__bad || {})[it.key])     // never show disliked or unplayable clips
      .filter(it => { const t = totals[it.key]; return !t || !(t.dislikes >= 5 && t.dislikes > 2 * t.likes); })
      .map(it => {
        const t = totals[it.key] || { likes: 0, dislikes: 0 }, net = t.likes - t.dislikes;
        const hours = Math.max(0, (now - new Date(it.ts)) / 36e5);
        const m = meta[it.key];
        const score =
          1 / (1 + hours / 24) +                                                // fresher is better
          (net >= 0 ? 0.5 * Math.log1p(net) : -0.7 * Math.log1p(-net)) +        // crowd favourites rise
          1.2 * (aff["L:" + m.league] || 0) +                                   // sports they like
          0.8 * (aff["S:" + m.src] || 0) +                                      // channels/posters they like
          (seen[it.key] ? -0.9 : 0) +                                           // already watched sinks
          (shown[it.key] ? -0.7 / (1 + (now - shown[it.key]) / 432e5) : 0) +    // just scrolled past: sinks, recovers over a day
          Math.random() * 0.45;                                                 // variety: a different mix every time you open
        return { it, score };
      })
      .sort((a, b) => b.score - a.score)
      .map(x => x.it);
  }

  async function loadVotes() {
    if (!sb) return;
    const r = await sb.rpc("vote_totals").then(x => x, () => ({}));
    (r.data || []).forEach(row => totals[row.item] = { likes: Number(row.likes), dislikes: Number(row.dislikes) });
    if (user) {
      const mine = await sb.from("votes").select("item,value").then(x => x.data || [], () => []);
      mine.forEach(row => myVotes[row.item] = row.value);
      store.set("sd_votes", myVotes);
    }
  }

  let hinted = false;
  async function castVote(btn) {
    const key = btn.dataset.key, val = Number(btn.dataset.vote);
    const prev = myVotes[key] || 0, next = prev === val ? 0 : val;
    const t = totals[key] || (totals[key] = { likes: 0, dislikes: 0 });
    if (user) {   // only signed-in votes change the public totals
      if (prev === 1) t.likes--; if (prev === -1) t.dislikes--;
      if (next === 1) t.likes++; if (next === -1) t.dislikes++;
    }
    if (next) myVotes[key] = next; else delete myVotes[key];
    store.set("sd_votes", myVotes);
    const sec = btn.closest(".reel");
    sec.querySelector(".side").innerHTML = sideHTML(key);
    if (next === -1) {    // "show me less": slide to the next clip
      sec.classList.add("gone");
      const nxt = sec.nextElementSibling;
      setTimeout(() => { sec.remove(); if (nxt) nxt.scrollIntoView({ behavior: "smooth" }); }, 250);
    }
    if (user && sb) {
      if (next) await sb.from("votes").upsert({ user_id: user.id, item: key, value: next });
      else await sb.from("votes").delete().eq("user_id", user.id).eq("item", key);
    } else if (!hinted) {
      hinted = true;
      toast("Saved on this device. Sign in to keep your feed on every device.");
    }
  }

  function toast(text) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function markShown(key) {
    shown[key] = Date.now();
    const keys = Object.keys(shown);
    if (keys.length > 2000) keys.sort((a, b) => shown[a] - shown[b]).slice(0, 800).forEach(k => delete shown[k]);
    store.set("sd_shown", shown);
  }
  function markSeen(key) {
    if (seen[key]) return;
    seen[key] = Date.now();
    const keys = Object.keys(seen);
    if (keys.length > 3000) keys.sort((a, b) => seen[a] - seen[b]).slice(0, 1000).forEach(k => delete seen[k]);
    store.set("sd_seen", seen);
  }

  // ---------- the feed: endless, filterable, rendered a few clips at a time ----------
  const GROUPS = [
    ["all", "For You", null], ["nfl", "NFL", ["nfl"]], ["nba", "NBA", ["nba", "gleague"]], ["mlb", "MLB", ["mlb"]],
    ["nhl", "NHL", ["nhl"]], ["college", "College", ["ncaaf", "ncaab"]], ["soccer", "Soccer", ["epl", "laliga", "bundesliga", "seriea", "ligue1", "ucl", "uel", "mls", "facup"]], ["fight", "UFC & Boxing", ["ufc", "boxing"]],
    ["wwe", "WWE", ["wwe"]], ["more", "Golf, Tennis & More", ["golf", "tennis", "nascar", "f1", "racing", "pbr"]], ["fans", "Fan Clips", ["@fans"]]
  ];
  let pool = [], queue = [], shownCount = 0, recent = [], group = "all";
  try { group = localStorage.getItem("sd_clip_group") || "all"; } catch (e) {}
  if (!GROUPS.some(g => g[0] === group)) group = "all";
  const BATCH = 8;

  const mySport = it => !window.SD_sports || it.key[0] === "c" || SD_sports.allows((meta[it.key] || {}).league);
  function inGroup(it) {
    if (!mySport(it)) return false;
    const g = GROUPS.find(x => x[0] === group);
    if (!g || !g[2]) return true;
    if (g[2][0] === "@fans") return it.key[0] === "c";
    return g[2].includes((meta[it.key] || {}).league);
  }
  function renderChips() {
    let bar = $("clip-chips");
    if (!bar) {
      bar = document.createElement("nav"); bar.id = "clip-chips"; bar.className = "clip-chips"; bar.setAttribute("aria-label", "Sports");
      $("feed").parentNode.insertBefore(bar, $("feed"));
      bar.addEventListener("click", e => {
        if (e.target.closest("[data-sports]")) { if (window.SD_sports) SD_sports.open(); return; }
        const b = e.target.closest("[data-g]"); if (!b) return;
        group = b.dataset.g; try { localStorage.setItem("sd_clip_group", group); } catch (x) {}
        renderChips(); startFeed(); $("feed").scrollTop = 0;
      });
    }
    const mine = window.SD_sports ? SD_sports.leagues() : null;
    const shown = GROUPS.filter(g => !mine || !g[2] || g[2][0] === "@fans" || g[2].some(l => mine.has(l)));
    if (!shown.some(g => g[0] === group)) group = "all";
    bar.innerHTML = '<button data-sports class="gear" aria-label="Choose my sports">⚙ My sports</button>' +
      shown.map(g => '<button data-g="' + g[0] + '"' + (g[0] === group ? ' class="on" aria-pressed="true"' : "") + ">" + g[1] + "</button>").join("");
  }

  function refill() {
    let candidates = rank(pool.filter(inGroup));
    if (!candidates.length) return;
    if (group === "all") {   // mix sports so one league never floods the feed (best-ranked first within each)
      const by = new Map();
      candidates.forEach(it => { const l = (meta[it.key] || {}).league || "other"; if (!by.has(l)) by.set(l, []); by.get(l).push(it); });
      const lists = [...by.values()], mixed = [];
      while (lists.some(l => l.length)) lists.forEach(l => { if (l.length) mixed.push(l.shift()); if (l.length && lists.length < 4) mixed.push(l.shift()); });
      candidates = mixed;
    }
    const recentSet = new Set(recent.slice(-Math.min(recent.length, Math.floor(candidates.length / 2))));
    const fresh = candidates.filter(it => !recentSet.has(it.key));
    queue.push(...(fresh.length ? fresh : candidates));
  }
  function renderMore() {
    if (queue.length < BATCH) refill();
    const html = [];
    for (let i = 0; i < BATCH && queue.length; i++) {
      const it = queue.shift();
      html.push(it.render()); recent.push(it.key); shownCount++;
      if (shownCount % AD_EVERY === 0) html.push(adReel());
    }
    if (!html.length) return;
    const feed = $("feed"), before = feed.children.length;
    feed.insertAdjacentHTML("beforeend", html.join(""));
    [...feed.children].slice(before).forEach(observeReel);
    if (muted && wantSound && !document.getElementById("sound-hint")) {
      const h = document.createElement("button"); h.id = "sound-hint"; h.type = "button"; h.textContent = "🔊 Tap for sound";
      document.body.appendChild(h);
    }
    if (window.__intro && feed.children.length > 2) {
      const intro = window.__intro; window.__intro = null;
      feed.insertBefore(intro, feed.children[2]);
      observeReel(intro);
    }
    fillAds();
    const reels = feed.querySelectorAll(".reel");
    const trigger = reels[Math.max(0, reels.length - 3)];
    if (trigger) moreIO.observe(trigger);
  }
  const moreIO = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { moreIO.unobserve(e.target); renderMore(); }
  }), { root: $("feed"), threshold: 0.1 });

  function startFeed(firstKey) {
    queue = []; shownCount = 0;
    const intro = $("intro");
    $("feed").innerHTML = "";
    // first visit: keep the welcome card on top (returning fans go straight to clips)
    let seen = false; try { seen = !!localStorage.getItem("sd_intro_seen"); localStorage.setItem("sd_intro_seen", "1"); } catch (e) {}
    if (intro && !seen && !firstKey) {
      window.__intro = intro;   // shown after the first couple of clips so the feed starts playing right away
      const go = $("intro-go"); if (go) { go.textContent = "Keep watching ↓"; go.onclick = () => $("feed").scrollTo({ top: intro.offsetTop + intro.offsetHeight, behavior: "smooth" }); }
    }
    refill();
    if (firstKey) {
      const at = queue.findIndex(it => it.key === firstKey);
      const found = at >= 0 ? queue.splice(at, 1)[0] : pool.find(it => it.key === firstKey);
      if (found) queue.unshift(found);
    }
    if (!queue.length) {
      $("feed").innerHTML = '<section class="reel"><div class="reel-empty"><h2>No clips here yet</h2><p>' +
        (group === "fans" ? "Be the first. Tap <b>+</b> to share something you filmed at a game." : "Check back soon, or pick another sport above.") + "</p></div></section>";
      return;
    }
    renderMore();
  }

  window.addEventListener("sd-sports", () => { if (pool.length) { renderChips(); startFeed(); $("feed").scrollTop = 0; } });
  async function loadFeed() {
    const [fan, hl] = await Promise.all([
      sb ? sb.from("clips").select("id,path,caption,league,author,created_at")
        .eq("status", "approved").order("created_at", { ascending: false }).limit(100)
        .then(r => (r.data || []).filter(c => !(window.SD_isBlocked && SD_isBlocked(c.author))), () => []) : Promise.resolve([]),
      fetch("data/highlights.json?t=" + Date.now()).then(r => r.ok ? r.json() : {}).then(d => d.items || [], () => [])
    ]);
    if (sb && !user) { const { data } = await sb.auth.getSession(); if (data.session) user = data.session.user; }
    await loadVotes();
    if (sb) await sb.rpc("clip_comment_counts", { keys: fan.map(c => "c:" + c.id).concat(hl.map(h => "y:" + h.id)) })
      .then(r => (r.data || []).forEach(x => ccount[x.clip_key] = Number(x.n)), () => {});
    fan.forEach(c => meta["c:" + c.id] = { league: c.league || "other", src: "@" + c.author, title: c.caption || "Clip by @" + c.author });
    hl.forEach(h => meta["y:" + h.id] = { league: h.league, src: h.channel, title: h.title });
    pool = fan.map(c => ({ key: "c:" + c.id, ts: c.created_at, render: () => reelHTML(c) }))
      .concat(hl.map(h => ({ key: "y:" + h.id, ts: h.published, render: () => ytReel(h) })));
    renderChips();
    const want = decodeURIComponent(location.hash.slice(1));   // a clip opened from search or a shared link plays first
    startFeed(want);
  }

  // ---------- pull to refresh: at the first clip, drag down to get a fresh mix ----------
  let refreshing = false;
  async function refreshFeed() {
    if (refreshing) return; refreshing = true;
    try { if (location.hash) history.replaceState(null, "", location.pathname + location.search); } catch (x) {}
    await loadFeed().catch(() => {});
    $("feed").scrollTop = 0;
    refreshing = false;
  }
  (function pullToRefresh() {
    const feed = $("feed"); if (!feed) return;
    const ptr = document.createElement("div"); ptr.id = "ptr"; ptr.innerHTML = '<span class="ptr-ico">↻</span><span class="ptr-txt">Pull to refresh</span>';
    document.body.appendChild(ptr);
    const LIMIT = 70;
    let y0 = null, dy = 0;
    const set = (d, txt, spin) => {
      ptr.style.transform = "translate(-50%," + Math.min(d, LIMIT + 30) + "px)"; ptr.style.opacity = Math.min(1, d / LIMIT);
      ptr.querySelector(".ptr-txt").textContent = txt; ptr.classList.toggle("spin", !!spin);
      ptr.querySelector(".ptr-ico").style.transform = spin ? "" : "rotate(" + Math.min(d, LIMIT) * 4 + "deg)";
    };
    const reset = () => { ptr.style.transition = "transform .25s, opacity .25s"; set(0, "Pull to refresh"); setTimeout(() => ptr.style.transition = "", 260); };
    feed.addEventListener("touchstart", e => { y0 = feed.scrollTop <= 2 && !refreshing ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    feed.addEventListener("touchmove", e => {
      if (y0 == null) return;
      dy = (e.touches[0].clientY - y0) * 0.5;
      if (dy <= 0 || feed.scrollTop > 2) { if (dy < 0) y0 = null; return; }
      set(dy, dy >= LIMIT ? "Release to refresh" : "Pull to refresh");
    }, { passive: true });
    feed.addEventListener("touchend", async () => {
      if (y0 == null) return; y0 = null;
      if (dy < LIMIT) { reset(); return; }
      set(LIMIT, "Getting new clips…", true);
      await refreshFeed();
      reset();
    });
    // desktop: re-clicking the sport you're on gives a fresh mix too
    document.addEventListener("click", e => { const b = e.target.closest("#clip-chips [data-g].on"); if (b && b.dataset.g === group) refreshFeed(); }, true);
  })();

  // one set of watchers for every clip, including ones added as you scroll
  const seenTimers = new Map();
  const seenIO = new IntersectionObserver(entries => entries.forEach(e => {
    const key = e.target.dataset.key;
    if (e.isIntersecting) { if (key) markShown(key); seenTimers.set(key, setTimeout(() => markSeen(key), 3000)); }   // watched 3+ seconds
    else clearTimeout(seenTimers.get(key));
  }), { root: $("feed"), threshold: 0.6 });

  // Seamless swiping: the next clip's player loads (paused, hidden behind its thumbnail) before you reach it,
  // starts the moment it snaps into view, and only fades in once the video is actually playing - no black flash.
  const ytCmd = (f, func, args) => { try { f.contentWindow.postMessage(JSON.stringify({ event: "command", func: func, args: args || [] }), "*"); } catch (x) {} };
  function ytLoad(sec) {
    const holder = sec.querySelector(".yt-holder"), id = sec.dataset.yt;
    let f = holder.querySelector("iframe");
    if (f) return f;
    f = document.createElement("iframe");
    // clean player: no control bar or annotations, loops forever (Shorts loop on their own; others via playlist)
    const wide = sec.querySelector(".reel-inner.wide");
    f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=0&mute=1&playsinline=1" + (wide ? "&loop=1&playlist=" + id : "") +
      "&controls=0&disablekb=1&iv_load_policy=3&fs=0&rel=0&modestbranding=1&enablejsapi=1&origin=" + encodeURIComponent(location.origin);
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true; f.title = "Highlight";
    f.addEventListener("load", () => {   // subscribe to player events (ready, playing, errors)
      f.dataset.ready = "1";
      try { f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: id, channel: "widget" }), "*"); } catch (x) {}
      if (sec.classList.contains("active")) { ytCmd(f, muted ? "mute" : "unMute"); ytCmd(f, "playVideo"); }
      else prime(f);
    });
    holder.appendChild(f);
    return f;
  }
  // Reels-style: you swipe to move on; a finished clip just replays. (Set to true to auto-advance instead.)
  const AUTO_ADVANCE = false;
  function advance(sec) {
    if (!AUTO_ADVANCE) return;
    const n = sec && sec.nextElementSibling;
    if (n && n.classList.contains("reel") && sec.classList.contains("active")) $("feed").scrollTo({ top: n.offsetTop, behavior: "smooth" });
  }
  // if the phone blocks playing with sound, play muted instead so nothing ever waits for a tap
  function forceMuted() {
    muted = true;   // this clip couldn't start with sound; the next touch turns it back on
    document.querySelectorAll("[data-sound]").forEach(b => b.textContent = "🔇");
  }
  // Pre-buffer the next clip: start it silently off-screen for a split second, then rewind and hold it at the
  // first frame. When you swipe to it, it's already loaded and starts instantly instead of buffering.
  function prime(f) {
    if (f._primed || f._priming) return;
    f._priming = true; ytCmd(f, "mute"); ytCmd(f, "playVideo");
  }
  function ytUnload(sec) {
    const f = sec.querySelector(".yt-holder iframe"); if (f) f.remove();
  }
  // load players one screen ahead and behind; drop ones far away to keep phones fast
  const ytNearIO = new IntersectionObserver(entries => entries.forEach(e => {
    e.target._near = e.isIntersecting;
    if (e.isIntersecting) ytLoad(e.target); else if (!e.target.classList.contains("active")) ytUnload(e.target);
  }), { root: $("feed"), rootMargin: "120% 0px 120% 0px", threshold: 0 });
  const ytIO = new IntersectionObserver(entries => {
    entries.forEach(e => {
      const sec = e.target;
      if (e.isIntersecting) {
        sec.classList.add("active"); sec.classList.remove("held");
        const f = ytLoad(sec); f._paused = false;
        if (f.dataset.ready) { ytCmd(f, muted ? "mute" : "unMute"); ytCmd(f, "playVideo"); }
        clearTimeout(sec._show);
        sec._retry = setTimeout(() => { if (!f.classList.contains("on")) { forceMuted(); ytCmd(f, "mute"); ytCmd(f, "playVideo"); } }, 1600);
        sec._show = setTimeout(() => { if (!sec.classList.contains("held")) f.classList.add("on"); }, 3000);   // last resort: show the player itself
      } else {
        sec.classList.remove("active");
        clearTimeout(sec._show); clearTimeout(sec._retry);
        const f = sec.querySelector(".yt-holder iframe");
        if (f) { f.classList.remove("on"); clearTimeout(f._reveal); f._reveal = 0; ytCmd(f, "pauseVideo"); ytCmd(f, "seekTo", [0, true]); f._primed = true; }
        if (!sec._near) ytUnload(sec);
      }
    });
  }, { root: $("feed"), threshold: 0.5 });
  // fade the player in only once YouTube reports it's playing
  window.addEventListener("message", e => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!d) return;
    const f = [...document.querySelectorAll(".yt-holder iframe")].find(x => x.contentWindow === e.source);
    if (!f) return;
    const sec = f.closest(".reel");
    if (d.event === "onReady" && sec && sec.classList.contains("active")) { ytCmd(f, muted ? "mute" : "unMute"); ytCmd(f, "playVideo"); }
    const st = d.info && d.info.playerState;
    const state = st != null ? st : (d.event === "onStateChange" ? d.info : null);
    if (state === 1 && f._priming && sec && !sec.classList.contains("active")) {   // buffered: hold at the start
      f._priming = false; f._primed = true; ytCmd(f, "pauseVideo"); ytCmd(f, "seekTo", [0, true]); return;
    }
    if (state === 1 && f._priming) f._priming = false;
    if (state === 1 && sec && sec.classList.contains("active") && !f.classList.contains("on") && !f._reveal) {
      // YouTube flashes its own play/pause icon for a moment when a clip starts; reveal the video just after it
      clearTimeout(sec._show); clearTimeout(sec._retry);
      f._reveal = setTimeout(() => { f._reveal = 0; if (sec.classList.contains("active") && !sec.classList.contains("held")) f.classList.add("on"); }, 550);
    }
    // Shorts restart by themselves instead of ending, so also catch the moment one wraps back to the start
    const info = d.info && typeof d.info === "object" ? d.info : {};
    if (info.duration) f._dur = info.duration;
    let done = state === 0, atEnd = state === 0;
    if (typeof info.currentTime === "number") {
      const t = info.currentTime, last = f._t || 0;
      if (f._dur && last > f._dur * 0.75 && t < last - 2) done = true;   // looped
      if (f._dur && t >= f._dur - 0.35) done = atEnd = true;             // reached the end
      f._t = t;
    }
    // every clip loops: if one reaches its end (instead of restarting by itself), send it back to the start
    if (atEnd && !AUTO_ADVANCE && sec && sec.classList.contains("active") && !sec.classList.contains("held") && !f._looping) {
      f._looping = true; setTimeout(() => { f._looping = false; }, 1500);
      ytCmd(f, "seekTo", [0, true]); ytCmd(f, "playVideo");
    }
    if (done && sec && sec.classList.contains("active") && !sec._ended) {
      sec._ended = true; setTimeout(() => { sec._ended = false; }, 3000);
      if (AUTO_ADVANCE) { ytCmd(f, "pauseVideo"); advance(sec); }
    }
  });

  const vidIO = new IntersectionObserver(entries => {
    entries.forEach(e => {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.src) v.src = v.dataset.src;
        v.muted = muted;
        if (!v._adv) { v._adv = true; v.addEventListener("ended", () => advance(v.closest(".reel"))); }
        v.closest(".reel").classList.add("active");
        v.play().then(() => v.parentElement.classList.remove("paused")).catch(() => {
          forceMuted(); v.muted = true; v.play().catch(() => {});
        });
      } else {
        v.closest(".reel").classList.remove("active");
        v.pause();
      }
    });
  }, { root: $("feed"), threshold: 0.6 });

  const vidNearIO = new IntersectionObserver(entries => entries.forEach(e => {
    const v = e.target;
    if (e.isIntersecting && !v.src) { v.preload = "auto"; v.src = v.dataset.src + "#t=0.1"; }
  }), { root: $("feed"), rootMargin: "120% 0px 120% 0px", threshold: 0 });

  // cards without a video (welcome card, sponsored slots) move on by themselves so the feed never stops
  const stillIO = new IntersectionObserver(entries => entries.forEach(e => {
    const n = e.target; clearTimeout(n._t);
    if (e.isIntersecting) { n.classList.add("active"); n._t = setTimeout(() => advance(n), n.id === "intro" ? 7000 : 6000); }
    else n.classList.remove("active");
  }), { root: $("feed"), threshold: 0.6 });

  // full-screen mode: hide the header, sport tabs and caption while the current clip is playing
  function chrome() {
    const a = document.querySelector("#feed > .reel.active");
    let playing = false;
    if (a && a.dataset.yt) playing = !a.classList.contains("held");
    else if (a) { const v = a.querySelector("video"); playing = !!v && !v.parentElement.classList.contains("paused"); }
    document.body.classList.toggle("immersive", playing && !document.querySelector(".modal:not([hidden]), .sp-wrap"));
  }
  let chromeQ = 0;
  new MutationObserver(() => { if (!chromeQ) chromeQ = requestAnimationFrame(() => { chromeQ = 0; chrome(); }); })
    .observe($("feed"), { subtree: true, attributes: true, attributeFilter: ["class"] });

  function observeReel(node) {
    if (!node.classList || !node.classList.contains("reel")) return;
    if (!node.dataset.yt && !node.querySelector("video") && !node.querySelector(".reel-empty")) stillIO.observe(node);
    if (node.dataset.key) seenIO.observe(node);
    if (node.dataset.yt) { ytIO.observe(node); ytNearIO.observe(node); }
    const v = node.querySelector("video"); if (v) { vidIO.observe(v); vidNearIO.observe(v); }
  }

  // safety net: if YouTube says a highlight can't play for this viewer (region-locked, blocked, removed),
  // drop it from their feed and move on to the next clip
  let badClips = window.__bad = store.get("sd_bad", {});
  window.addEventListener("message", e => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!d || d.event !== "onError") return;
    const frame = [...document.querySelectorAll(".yt-holder iframe")].find(f => f.contentWindow === e.source);
    const sec = frame && frame.closest(".reel");
    if (!sec) return;
    badClips[sec.dataset.key] = Date.now(); store.set("sd_bad", badClips);
    const nxt = sec.nextElementSibling;
    sec.remove();
    if (nxt) nxt.scrollIntoView();
  });

  // a swipe must never count as a tap: ignore "clicks" that happen while or right after the feed moves
  let downY = 0, downTop = 0, lastScroll = 0;
  $("feed").addEventListener("pointerdown", e => { downY = e.clientY; downTop = $("feed").scrollTop; }, { passive: true });
  $("feed").addEventListener("scroll", () => { lastScroll = Date.now(); }, { passive: true });
  const wasSwipe = e => Math.abs(e.clientY - downY) > 8 || Math.abs($("feed").scrollTop - downTop) > 4 || Date.now() - lastScroll < 350;

  $("feed").addEventListener("click", async e => {
    const t = e.target;
    if (t.closest("[data-vote]")) { castVote(t.closest("[data-vote]")); return; }
    if (t.closest("[data-comments]")) { openComments(t.closest(".reel").dataset.key); return; }
    if (t.closest("[data-share]")) {
      const key = t.closest(".reel").dataset.key, m = meta[key] || {};
      if (window.SD && SD.openShare) SD.openShare({ kind: key[0] === "y" ? "yt" : "clip", ref: key.slice(2), title: m.title || "" });
      return;
    }
    if ((t.matches("video") || t.closest(".tap-layer")) && wasSwipe(e)) return;
    if (t.matches("video")) {
      if (t.paused) { t.play(); t.parentElement.classList.remove("paused"); }
      else { t.pause(); t.parentElement.classList.add("paused"); }
    } else if (t.closest(".tap-layer")) {   // tap the video: pause / play, like Reels
      if (window.__justOn) return;
      const sec = t.closest(".reel"), f = sec && sec.querySelector(".yt-holder iframe");
      if (!f) return;
      f._paused = !f._paused;
      if (!f._paused) { f.classList.remove("on"); clearTimeout(f._reveal); f._reveal = 0; }
      ytCmd(f, f._paused ? "pauseVideo" : "playVideo");
      sec.classList.toggle("held", !!f._paused);
    } else if (t.closest("[data-sound]")) {
      if (window.__justOn) { window.__justOn = false; return; }
      muted = !muted; wantSound = !muted;
      document.querySelectorAll(".reel video").forEach(v => v.muted = muted);
      document.querySelectorAll(".yt-holder iframe").forEach(f => ytCmd(f, muted ? "mute" : "unMute"));
      try { sessionStorage.setItem("sd_sound", muted ? "0" : "1"); } catch (x) {}
      document.querySelectorAll("[data-sound]").forEach(b => b.textContent = muted ? "🔇" : "🔊");
    } else if (t.closest("[data-report]")) {
      const b = t.closest("[data-report]");
      if (b.classList.contains("done")) return;
      b.classList.add("done");
      b.innerHTML = "<small>Sent</small>";
      await sb.from("reports").insert({ clip_id: b.dataset.report });
    }
  });

  // ---------- comments ----------
  let cKey = null, myName2 = null;
  const ago2 = iso => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)); if (m < 1) return "now"; if (m < 60) return m + "m"; const h = Math.round(m / 60); if (h < 24) return h + "h"; const d = Math.round(h / 24); return d < 7 ? d + "d" : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }); };
  const avColor = n => (window.SD_avatarColor ? window.SD_avatarColor(n) : "#475569");
  async function openComments(key) {
    cKey = key;
    let box = $("cm-sheet");
    if (!box) {
      box = document.createElement("div"); box.id = "cm-sheet"; box.className = "cm-wrap";
      box.innerHTML = '<div class="cm-panel" role="dialog" aria-label="Comments"><div class="cm-head"><b id="cm-title">Comments</b><button class="cm-x" aria-label="Close">×</button></div>' +
        '<div class="cm-list" id="cm-list"></div><div class="cm-foot" id="cm-foot"></div></div>';
      document.body.appendChild(box);
      box.addEventListener("click", async e => {
        if (e.target === box || e.target.closest(".cm-x")) { box.hidden = true; return; }
        const del = e.target.closest("[data-cdel]"), rep = e.target.closest("[data-crep]");
        if (del) { const { error } = await sb.from("clip_comments").delete().eq("id", +del.dataset.cdel); if (!error) { ccount[cKey] = Math.max(0, (ccount[cKey] || 1) - 1); refreshCount(); loadComments(); } }
        if (rep) { if (!user) return; const { error } = await sb.from("clip_comment_reports").insert({ comment_id: +rep.dataset.crep, user_id: user.id }); rep.textContent = error && error.code !== "23505" ? "Error" : "Reported"; rep.disabled = true; }
      });
    }
    box.hidden = false;
    $("cm-foot").innerHTML = user
      ? '<input id="cm-in" maxlength="300" placeholder="Add a comment…" autocomplete="off"><button id="cm-send" disabled>Post</button>'
      : '<div class="cm-note">Sign in to join the conversation. <a href="profile.html?next=' + encodeURIComponent("./#" + key) + '">Sign in</a></div>';
    if (user) {
      if (!myName2) { const p = await sb.from("profiles").select("username").eq("user_id", user.id).maybeSingle(); myName2 = p.data ? p.data.username : null; }
      const inp = $("cm-in"), btn = $("cm-send");
      inp.oninput = () => btn.disabled = !inp.value.trim();
      const send = async () => {
        const body = inp.value.trim(); if (!body) return;
        btn.disabled = true;
        const { error } = await sb.from("clip_comments").insert({ clip_key: cKey, user_id: user.id, author: myName2, body });
        if (error) { toast(error.message); btn.disabled = false; return; }
        inp.value = ""; ccount[cKey] = (ccount[cKey] || 0) + 1; refreshCount(); loadComments();
      };
      btn.onclick = send; inp.onkeydown = e => { if (e.key === "Enter") send(); };
    }
    loadComments();
  }
  function refreshCount() {
    document.querySelectorAll('.reel[data-key="' + cKey + '"] [data-comments] small').forEach(s => s.textContent = fmt(ccount[cKey] || 0));
    $("cm-title").textContent = (ccount[cKey] || 0) + (ccount[cKey] === 1 ? " comment" : " comments");
  }
  async function loadComments() {
    const list = $("cm-list"); list.innerHTML = '<div class="cm-note">Loading…</div>';
    const { data, error } = await sb.from("clip_comments").select("id,user_id,author,body,created_at").eq("clip_key", cKey).order("id", { ascending: false }).limit(100);
    if (error) { list.innerHTML = '<div class="cm-note">Comments are coming soon.</div>'; return; }
    ccount[cKey] = data.length >= (ccount[cKey] || 0) ? data.length : ccount[cKey]; refreshCount();
    list.innerHTML = data.length ? data.map(c =>
      '<div class="cm-row"><a class="avatar sm" href="profile.html?u=' + esc(c.author) + '" style="background:' + avColor(c.author) + ';text-decoration:none">' + esc(c.author[0].toUpperCase()) + "</a>" +
      '<div class="cm-body"><div class="cm-meta"><a href="profile.html?u=' + esc(c.author) + '">@' + esc(c.author) + "</a> · " + ago2(c.created_at) + "</div><div>" + esc(c.body) + "</div>" +
      '<div class="cm-acts">' + (user && c.user_id === user.id ? '<button data-cdel="' + c.id + '">Delete</button>' : (user ? '<button data-crep="' + c.id + '">Report</button>' : "")) + "</div></div></div>").join("")
      : '<div class="cm-note">No comments yet. Start the conversation.</div>';
  }

  // ---------- ads (same setup as homepage) ----------
  function fillAds() {
    document.querySelectorAll(".ad-slot:not([data-filled])").forEach(el => {
      el.dataset.filled = "1";
      const slot = CFG.adSlots[el.dataset.adSlot];
      if (CFG.adsenseClient && slot) {
        if (!document.querySelector("script[src*=adsbygoogle]")) {
          const s = document.createElement("script");
          s.async = true; s.crossOrigin = "anonymous";
          s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + CFG.adsenseClient;
          document.head.appendChild(s);
        }
        el.classList.add("live");
        el.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(CFG.adsenseClient) + '" data-ad-slot="' + esc(slot) + '" data-ad-format="auto"></ins>';
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
      } else el.textContent = "Advertisement";
    });
  }

  // ---------- auth ----------
  let signUpMode = false;
  const open = id => { $(id).hidden = false; };
  const closeAll = () => { $("auth-modal").hidden = true; $("up-modal").hidden = true; };
  document.querySelectorAll("[data-close]").forEach(b => b.onclick = closeAll);
  document.querySelectorAll(".modal").forEach(m => m.addEventListener("click", e => { if (e.target === m) closeAll(); }));

  let myName = null;
  function setUser(u) {
    user = u;
    if (u && !myName) sb.from("profiles").select("username").eq("user_id", u.id).maybeSingle().then(r => {
      if (r.data) { myName = r.data.username; try { localStorage.setItem("sd_username", myName); } catch (e) {} }
    });
  }
  if (sb) {
    sb.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
    sb.auth.onAuthStateChange((ev, session) => {
      setUser(session?.user || null);
      if (ev === "SIGNED_IN" && session) loadVotes();
    });
  }

  function setMode(up) {
    signUpMode = up;
    $("username-wrap").hidden = !up;
    $("a-user").required = up;
    $("auth-title").textContent = up ? "Create your account" : "Sign in to post";
    $("auth-submit").textContent = up ? "Create account" : "Sign in";
    $("auth-switch-text").textContent = up ? "Already have an account?" : "New here?";
    $("auth-switch").textContent = up ? "Sign in" : "Create an account";
    $("a-pass").autocomplete = up ? "new-password" : "current-password";
    $("auth-msg").textContent = "";
  }
  $("auth-switch").onclick = () => setMode(!signUpMode);

  $("post-btn").onclick = () => { if (user) open("up-modal"); else { setMode(false); open("auth-modal"); } };
  // the "+" in the phone tab bar links here with #post
  const openPost = () => { if (location.hash === "#post") { history.replaceState(null, "", location.pathname); if (sb) sb.auth.getSession().then(({ data }) => { setUser(data.session?.user || null); $("post-btn").onclick(); }); } };
  window.addEventListener("hashchange", openPost); openPost();

  $("auth-form").onsubmit = async e => {
    e.preventDefault();
    const msg = $("auth-msg"); msg.className = "msg"; msg.textContent = "One moment…";
    $("auth-submit").disabled = true;
    const email = $("a-email").value.trim(), password = $("a-pass").value;
    let res;
    if (signUpMode) {
      const username = $("a-user").value.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        msg.className = "msg err"; msg.textContent = "Username: 3–20 letters, numbers or underscores.";
        $("auth-submit").disabled = false; return;
      }
      res = await sb.auth.signUp({ email, password, options: { data: { username } } });
    } else {
      res = await sb.auth.signInWithPassword({ email, password });
    }
    $("auth-submit").disabled = false;
    if (res.error) { msg.className = "msg err"; msg.textContent = res.error.message; return; }
    if (!res.data.session) { msg.className = "msg ok"; msg.textContent = "Check your email to confirm your account, then sign in."; return; }
    setUser(res.data.session.user);
    $("auth-form").reset(); closeAll(); open("up-modal");
  };

  $("sign-out").onclick = async () => { await sb.auth.signOut(); closeAll(); };

  // ---------- upload ----------
  $("u-league").innerHTML = '<option value="">Other / not listed</option>' +
    CFG.leagues.map(l => '<option value="' + l.id + '">' + esc(l.name) + "</option>").join("");

  const durationOf = file => new Promise(resolve => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration); };
    v.onerror = () => resolve(NaN);
    v.src = URL.createObjectURL(file);
  });

  $("up-form").onsubmit = async e => {
    e.preventDefault();
    const msg = $("up-msg"), btn = $("up-submit");
    const file = $("u-file").files[0];
    const fail = t => { msg.className = "msg err"; msg.textContent = t; btn.disabled = false; };
    if (!user) return fail("Please sign in again.");
    if (!file) return fail("Choose a video first.");
    if (!/^video\/(mp4|quicktime|webm)$/.test(file.type)) return fail("Use an MP4, MOV or WebM video.");
    if (file.size > MAX_MB * 1024 * 1024) return fail("That video is over " + MAX_MB + " MB. Try trimming it.");
    btn.disabled = true; msg.className = "msg"; msg.textContent = "Checking video…";
    const secs = await durationOf(file);
    if (secs > MAX_SECONDS + 1) return fail("Clips can be up to " + MAX_SECONDS + " seconds. Yours is " + Math.round(secs) + ".");
    msg.textContent = "Uploading… keep this page open.";
    const ext = ({ "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" })[file.type];
    const path = user.id + "/" + crypto.randomUUID() + "." + ext;
    const up = await sb.storage.from("clips").upload(path, file, { contentType: file.type });
    if (up.error) return fail("Upload failed: " + up.error.message);
    const ins = await sb.from("clips").insert({
      user_id: user.id, path,
      caption: $("u-cap").value.trim().slice(0, 150),
      league: $("u-league").value || null,
      author: myName || user.user_metadata?.username || "fan"
    });
    if (ins.error) return fail("Couldn't save your clip: " + ins.error.message);
    $("up-form").reset();
    btn.disabled = false;
    msg.className = "msg ok";
    msg.textContent = "Submitted! Your clip will appear once it's approved.";
  };

  loadFeed();
})();
