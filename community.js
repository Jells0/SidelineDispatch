(function () {
  const CFG = window.SITE_CONFIG, $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const color = n => (window.SD_avatarColor ? window.SD_avatarColor(n) : "#475569");
  const SPORTS = ["NFL", "NBA", "MLB", "NHL", "College FB", "Soccer", "UFC", "Boxing", "Golf", "Tennis", "NASCAR", "WWE", "Other"];
  const LGNAME = Object.fromEntries(CFG.leagues.map(l => [l.id, l.name]));
  const MAX = 280;
  const REACTS = [["fire", "🔥", "Fire take"], ["cap", "🧢", "Cap (disagree)"], ["laugh", "😂", "Funny"]];

  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) { $("feed").innerHTML = '<div class="empty">Community is coming soon.</div>'; return; }
  const sb = ((window.SD && SD.client()) || window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey));
  let user = null, sort = "hot", oldest = null, mine = {}, topic = null;

  function ago(iso) {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    if (m < 1) return "now"; if (m < 60) return m + "m"; const h = Math.round(m / 60); if (h < 24) return h + "h";
    const d = Math.round(h / 24); return d < 7 ? d + "d" : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  }
  function toast(html) {
    const t = document.createElement("div"); t.className = "toast"; t.innerHTML = html;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3800);
  }
  const needSignIn = () => toast('Sign in to join the conversation. <a href="profile.html?next=community.html">Sign in</a>');
  let myName = null;
  const uname = () => myName || "fan";

  // ---------- composer ----------
  function renderComposer() {
    if (!user) {
      $("composer").innerHTML = '<div class="box signin-prompt"><p>Got a hot take? Join the conversation.</p><a class="btn-red" href="profile.html?next=community.html" style="text-decoration:none">Sign in</a></div>';
      return;
    }
    $("composer").innerHTML =
      '<div class="box compose"><span class="avatar" style="background:' + color(uname()) + '">' + esc(uname()[0].toUpperCase()) + "</span>" +
      '<div class="grow"><div id="topic-slot"></div><textarea id="c-text" maxlength="400" placeholder="What\'s your hot take?"></textarea>' +
      '<div class="row"><select id="c-sport" aria-label="Sport"><option value="">Sport</option>' + SPORTS.map(s => "<option>" + s + "</option>").join("") + "</select>" +
      '<span style="display:flex;align-items:center;gap:10px"><span class="count" id="c-count">' + MAX + '</span><button class="btn-red" id="c-post" disabled>Post</button></span></div></div></div>';
    const ta = $("c-text"), btn = $("c-post"), cnt = $("c-count");
    ta.addEventListener("input", () => {
      ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px";
      const left = MAX - ta.value.length; cnt.textContent = left; cnt.classList.toggle("over", left < 0);
      btn.disabled = !ta.value.trim() || left < 0;
    });
    btn.onclick = async () => {
      btn.disabled = true;
      const row = { user_id: user.id, author: uname(), body: ta.value.trim(), sport: $("c-sport").value || null,
        topic: topic ? topic.title.slice(0, 200) : null, topic_url: topic ? topic.link : null };
      const { error } = await sb.from("takes").insert(row);
      if (error) { toast(esc(error.message)); btn.disabled = false; return; }
      ta.value = ""; setTopic(null); cnt.textContent = MAX;
      setSort("new");
    };
    renderTopic();
  }
  function setTopic(t) { topic = t; renderTopic(); }
  function renderTopic() {
    const slot = $("topic-slot"); if (!slot) return;
    slot.innerHTML = topic ? '<span class="topic-chip">💬 <span>' + esc(topic.title) + '</span><button aria-label="Remove topic">×</button></span>' : "";
    if (topic) slot.querySelector("button").onclick = () => setTopic(null);
  }

  // ---------- trending topics (today's top headlines) ----------
  async function loadTrending() {
    const d = await fetch("data/headlines.json?t=" + Date.now()).then(r => r.json()).catch(() => null);
    const items = (d && d.items || []).slice(0, 10);
    if (!items.length) return;
    $("trend").hidden = false;
    $("trend-row").innerHTML = items.map((h, i) =>
      '<div class="tcard"><span class="badge" style="align-self:flex-start">' + esc(LGNAME[h.league] || h.league) + '</span><div class="t">' + esc(h.title) +
      '</div><button data-i="' + i + '">🔥 Hot take</button></div>').join("");
    $("trend-row").onclick = e => {
      const b = e.target.closest("button[data-i]"); if (!b) return;
      if (!user) return needSignIn();
      const h = items[+b.dataset.i];
      setTopic({ title: h.title, link: h.link });
      const sportGuess = { nfl: "NFL", nba: "NBA", mlb: "MLB", nhl: "NHL", ncaaf: "College FB", epl: "Soccer" }[h.league] || "";
      $("c-sport").value = sportGuess;
      $("c-text").focus(); window.scrollTo({ top: $("composer").offsetTop - 70, behavior: "smooth" });
    };
  }

  // ---------- feed ----------
  function takeHTML(t, isReply) {
    const my = mine[t.id];
    const reacts = REACTS.map(([k, e, label]) =>
      '<button class="act' + (my === k ? " on" : "") + '" data-react="' + k + '" title="' + label + '">' + e + " <span>" + (Number(t[k]) || "") + "</span></button>").join("");
    return '<article class="take" id="take-' + t.id + '" data-id="' + t.id + '" data-owner="' + (user && t.user_id === user.id ? 1 : 0) + '"><span class="avatar' + (isReply ? " sm" : "") + '" style="background:' + color(t.author) + '">' + esc(t.author[0].toUpperCase()) + "</span>" +
      '<div class="grow"><div class="meta"><a href="profile.html?u=' + esc(t.author) + '" style="color:inherit;text-decoration:none"><b>@' + esc(t.author) + "</b></a>· " + ago(t.created_at) + (t.sport ? ' <span class="badge">' + esc(t.sport) + "</span>" : "") + "</div>" +
      (t.topic ? '<a class="topic-chip" href="' + esc(t.topic_url || "#") + '" target="_blank" rel="noopener nofollow">📰 <span>' + esc(t.topic) + "</span></a>" : "") +
      '<div class="body">' + esc(t.body) + "</div>" +
      '<div class="acts">' + reacts +
      (isReply ? "" : '<button class="act" data-replies>💬 <span>' + (Number(t.replies) || "") + "</span></button>") +
      '<span style="position:relative;margin-left:auto"><button class="act more" data-menu aria-label="More">⋯</button></span></div>' +
      (isReply ? "" : '<div class="thread" hidden></div>') + "</div></article>";
  }

  async function loadMine(ids) {
    if (!user || !ids.length) return;
    const { data } = await sb.from("take_reactions").select("take_id,kind").in("take_id", ids);
    (data || []).forEach(r => mine[r.take_id] = r.kind);
  }

  async function loadFeed(more) {
    if (sort === "following" && !user) { $("feed").innerHTML = '<div class="empty">Sign in and follow fans to build your feed. <a href="profile.html?next=community.html">Sign in</a></div>'; $("more").hidden = true; return; }
    const { data, error } = await sb.rpc("take_feed", { sort, parent: null, lim: 30, before_id: more && sort !== "hot" ? oldest : null });
    if (error) { $("feed").innerHTML = '<div class="empty">Couldn\'t load takes. Try again in a moment.</div>'; return; }
    await loadMine(data.map(t => t.id));
    const html = data.map(t => takeHTML(t)).join("");
    const none = sort === "following" ? '<div class="empty"><b>Nothing here yet.</b><br>Follow fans by tapping their @name, and their takes show up here.</div>'
                                       : '<div class="empty"><b>No takes yet.</b><br>Be the first. Pick a trending story above or post your own.</div>';
    if (!more) $("feed").innerHTML = html || none;
    else $("feed").insertAdjacentHTML("beforeend", html);
    if (data.length) oldest = Math.min(...data.map(t => t.id));
    $("more").hidden = !(sort !== "hot" && data.length === 30);
  }
  function setSort(s) {
    sort = s; oldest = null;
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.sort === s));
    loadFeed(false);
  }
  document.querySelectorAll(".seg button").forEach(b => b.onclick = () => setSort(b.dataset.sort));
  $("more").onclick = () => loadFeed(true);

  async function openThread(art) {
    const th = art.querySelector(".thread");
    if (!th.hidden) { th.hidden = true; return; }
    th.hidden = false; th.innerHTML = '<div class="meta">Loading replies…</div>';
    const id = +art.dataset.id;
    const { data } = await sb.rpc("take_feed", { sort: "new", parent: id, lim: 100 });
    await loadMine((data || []).map(t => t.id));
    th.innerHTML = (data || []).map(t => takeHTML(t, true)).join("") +
      (user ? '<div class="reply-box"><input maxlength="280" placeholder="Reply to @' + esc(art.querySelector(".meta b").textContent.slice(1)) + '"><button class="btn-red">Reply</button></div>'
            : '<div class="meta" style="margin-top:8px"><a href="profile.html?next=community.html">Sign in</a>&nbsp;to reply</div>');
    const box = th.querySelector(".reply-box");
    if (box) {
      const inp = box.querySelector("input"), btn = box.querySelector("button");
      const send = async () => {
        const body = inp.value.trim(); if (!body) return;
        btn.disabled = true;
        const { error } = await sb.from("takes").insert({ user_id: user.id, author: uname(), body, parent_id: id });
        btn.disabled = false;
        if (error) return toast(esc(error.message));
        th.hidden = true; openThread(art);
        const c = art.querySelector("[data-replies] span"); c.textContent = (Number(c.textContent) || 0) + 1;
      };
      btn.onclick = send; inp.onkeydown = e => { if (e.key === "Enter") send(); };
    }
  }

  async function react(art, kind, btn) {
    if (!user) return needSignIn();
    const id = +art.dataset.id, prev = mine[id], next = prev === kind ? null : kind;
    const acts = btn.closest(".acts");
    const bump = (k, d) => { const s = acts.querySelector('[data-react="' + k + '"] span'); const n = (Number(s.textContent) || 0) + d; s.textContent = n || ""; };
    if (prev) { bump(prev, -1); acts.querySelector('[data-react="' + prev + '"]').classList.remove("on"); }
    if (next) { bump(next, 1); btn.classList.add("on"); }
    if (next) mine[id] = next; else delete mine[id];
    const res = next ? await sb.from("take_reactions").upsert({ take_id: id, user_id: user.id, kind: next })
                     : await sb.from("take_reactions").delete().eq("take_id", id).eq("user_id", user.id);
    if (res.error) toast("Couldn't save that reaction.");
  }

  function openMenu(art, btn) {
    document.querySelectorAll(".menu").forEach(m => m.remove());
    const own = user && art.dataset.owner === "1";
    const m = document.createElement("div"); m.className = "menu";
    m.innerHTML = (own ? '<button data-do="delete">🗑 Delete</button>' : "") + '<button data-do="report">⚑ Report</button><button data-do="share">↗ Share</button><button data-do="copy">🔗 Copy link</button>';
    btn.parentElement.appendChild(m);
    m.onclick = async e => {
      const what = e.target.closest("button") && e.target.closest("button").dataset.do; m.remove();
      const id = +art.dataset.id;
      if (what === "share") { const b = art.querySelector(".body"); return SD.openShare({ kind: "take", ref: id, title: (b ? b.textContent : "").slice(0, 200) }); }
      if (what === "copy") { try { await navigator.clipboard.writeText(location.origin + location.pathname + "#take-" + id); toast("Link copied"); } catch (x) {} }
      if (what === "report") {
        if (!user) return needSignIn();
        const { error } = await sb.from("take_reports").insert({ take_id: id, user_id: user.id });
        toast(error && error.code !== "23505" ? "Couldn't send report." : "Thanks. Our team will take a look.");
      }
      if (what === "delete") {
        const { error } = await sb.from("takes").delete().eq("id", id);
        if (error) return toast("Couldn't delete.");
        art.remove(); toast("Deleted");
      }
    };
    setTimeout(() => document.addEventListener("click", function close(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("click", close); } }), 0);
  }

  $("feed").addEventListener("click", e => {
    const art = e.target.closest(".take"); if (!art) return;
    const r = e.target.closest("[data-react]"); if (r) return react(art, r.dataset.react, r);
    if (e.target.closest("[data-replies]")) return openThread(art);
    if (e.target.closest("[data-menu]")) {
      // mark ownership lazily from the feed data we rendered
      return openMenu(art, e.target.closest("[data-menu]"));
    }
  });

  (async () => {
    const { data } = await sb.auth.getSession();
    user = data.session ? data.session.user : null;
    if (user) {
      const p = await sb.from("profiles").select("username").eq("user_id", user.id).maybeSingle();
      myName = p.data ? p.data.username : null;
      try { if (myName) localStorage.setItem("sd_username", myName); } catch (e) {}
    }
    renderComposer();
    if (location.hash.startsWith("#take-")) setSort("new");
    loadTrending();
    await loadFeed(false);
    const target = location.hash && document.querySelector(location.hash);
    if (target) { target.scrollIntoView({ block: "center" }); target.style.background = "#fff7ed"; }
  })();
})();
