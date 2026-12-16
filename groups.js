(function () {
  const CFG = window.SITE_CONFIG, $ = id => document.getElementById(id), app = $("app");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const color = n => (window.SD_avatarColor ? window.SD_avatarColor(n) : "#475569");
  const params = new URLSearchParams(location.search);
  const MAX_MB = 50, MAX_SECONDS = 90;
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) { app.innerHTML = '<div class="empty">Groups are coming soon.</div>'; return; }
  const sb = SD.client();
  let me = null, myName = null;

  const ago = iso => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)); if (m < 1) return "now"; if (m < 60) return m + "m"; const h = Math.round(m / 60); if (h < 24) return h + "h"; const d = Math.round(h / 24); return d < 7 ? d + "d" : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }); };
  const tile = (g, lg) => '<span class="tile' + (lg ? " lg" : "") + '" style="background:' + color(g.slug) + '">' + esc(g.name[0].toUpperCase()) + "</span>";
  const signInHref = () => "profile.html?next=" + encodeURIComponent("groups.html" + location.search);

  // ---------- list: your groups / discover ----------
  async function showList(tab) {
    document.title = "Groups — Sideline Dispatch";
    tab = tab || (me ? "mine" : "discover");
    app.innerHTML = '<div class="gp-head"><h1>Groups</h1>' + (me ? '<button class="btn red" id="new">+ Create</button>' : '<a class="btn red" href="' + signInHref() + '">Sign in</a>') + "</div>" +
      '<div class="seg"><button data-t="mine">Your groups</button><button data-t="discover">Discover</button></div>' +
      '<div class="gsearch"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="gq" placeholder="Search groups, teams, sports" autocomplete="off"></div>' +
      '<div class="box gl" id="gl"><div class="empty">Loading…</div></div>';
    if ($("new")) $("new").onclick = openCreate;
    const segs = app.querySelectorAll(".seg button");
    const load = async () => {
      segs.forEach(b => b.classList.toggle("on", b.dataset.t === tab));
      if (tab === "mine" && !me) { $("gl").innerHTML = '<div class="empty">Sign in to see your groups. <a href="' + signInHref() + '">Sign in</a></div>'; return; }
      const q = $("gq").value.trim() || null;
      const { data, error } = await sb.rpc("group_list", { q, mine: tab === "mine", lim: 60 });
      if (error) { $("gl").innerHTML = '<div class="empty">Couldn\'t load groups. Try again in a moment.</div>'; return; }
      $("gl").innerHTML = data.length ? data.map(g =>
        '<a class="grow-row" href="groups.html?g=' + esc(g.slug) + '">' + tile(g) + '<span class="ginfo"><b>' + esc(g.name) + "</b><small>" +
        (g.sport ? esc(g.sport) + " · " : "") + g.members + (g.members == 1 ? " member" : " members") + (g.posts_week ? " · " + g.posts_week + " posts this week" : "") + (g.is_private ? ' · <span class="lock">🔒 Private</span>' : "") +
        "</small>" + (g.about ? "<p>" + esc(g.about) + "</p>" : "") + "</span>" + (g.am_member ? "" : '<span class="btn">View</span>') + "</a>").join("")
        : (tab === "mine" ? '<div class="empty"><b>You haven\'t joined any groups yet.</b><br>Find your team in Discover or start your own.</div>'
                          : '<div class="empty"><b>No groups found.</b><br>' + (me ? "Be the first: create one for your team." : "") + "</div>");
    };
    segs.forEach(b => b.onclick = () => { tab = b.dataset.t; load(); });
    let t; $("gq").oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
    load();
  }

  // ---------- create ----------
  function openCreate() { $("g-msg").textContent = ""; $("create").hidden = false; $("g-name").focus(); }
  document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => $("create").hidden = true);
  $("create").addEventListener("click", e => { if (e.target === $("create")) $("create").hidden = true; });
  const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34);
  $("create-form").onsubmit = async e => {
    e.preventDefault();
    const msg = $("g-msg"), btn = $("g-submit"), name = $("g-name").value.trim();
    if (name.length < 3) { msg.className = "msg err"; msg.textContent = "Names need at least 3 characters."; return; }
    btn.disabled = true; msg.className = "msg"; msg.textContent = "Creating…";
    let slug = slugify(name); if (slug.length < 3) slug = (slug + "-group").replace(/^-/, "");
    let res;
    for (let i = 0; i < 4; i++) {
      const s = i ? slug + "-" + Math.floor(Math.random() * 900 + 100) : slug;
      res = await sb.from("groups").insert({ slug: s, name, about: $("g-about").value.trim() || null, sport: $("g-sport").value || null, is_private: $("g-private").checked });
      if (!res.error) { slug = s; break; }
      if (res.error.code !== "23505") break;
    }
    btn.disabled = false;
    if (res.error) { msg.className = "msg err"; msg.textContent = res.error.message; return; }
    location.href = "groups.html?g=" + slug;
  };

  // ---------- a group's page ----------
  let G = null, isMember = false, role = null, tab = "posts", oldest = null, pickedFile = null;

  async function showGroup(slug) {
    const { data: g } = await sb.from("groups").select("id,slug,name,about,sport,is_private,owner,created_at").eq("slug", slug).maybeSingle();
    if (!g) { app.innerHTML = '<div class="box empty"><b>That group doesn\'t exist.</b><br><a href="groups.html">Browse groups</a></div>'; return; }
    G = g; document.title = g.name + " — Sideline Dispatch Groups";
    const [mem, count] = await Promise.all([
      me ? sb.from("group_members").select("role").eq("group_id", g.id).eq("user_id", me.id).maybeSingle() : Promise.resolve({ data: null }),
      sb.rpc("group_list", { q: null, mine: false, lim: 100 })
    ]);
    isMember = !!(mem && mem.data); role = isMember ? mem.data.role : null;
    const row = (count.data || []).find(x => x.id === g.id);
    const members = row ? row.members : null;
    const code = params.get("code");
    const canSee = !g.is_private || isMember;

    app.innerHTML = '<section class="box"><div class="cover" style="background:linear-gradient(135deg,' + color(g.slug) + ',#0b1f3a)"></div><div class="gtop">' + tile(g, true) +
      "<h1>" + esc(g.name) + '</h1><div class="sub">' + (g.is_private ? '<span class="lock">🔒 Private group</span>' : "<span>🌐 Public group</span>") +
      (members != null ? "<span>" + members + (members == 1 ? " member" : " members") + "</span>" : "") + (g.sport ? '<span class="badge">' + esc(g.sport) + "</span>" : "") + "</div>" +
      (g.about ? '<p class="about">' + esc(g.about) + "</p>" : "") + '<div class="gbtns" id="gbtns"></div></div>' +
      (canSee ? '<nav class="tabs"><button data-t="posts">Posts</button><button data-t="clips">Clips</button><button data-t="members">Members</button></nav>' : "") + "</section>" +
      '<div id="composer"></div><section class="box" id="list"></section><button class="btn loadmore" id="more" hidden>Load more</button>';

    const btns = $("gbtns");
    if (!me) btns.innerHTML = '<a class="btn red" href="' + signInHref() + '">Sign in to join</a>';
    else if (!isMember) btns.innerHTML = (g.is_private && !code) ? '<span class="muted" style="font-size:14px">This group is invite-only. Ask a member for the invite link.</span>' : '<button class="btn red" id="join">Join group</button>';
    else btns.innerHTML = '<button class="btn dark" id="invite">＋ Invite</button><button class="btn" id="shr">Share to chat</button>' +
      (role === "owner" ? '<button class="btn" id="del">Delete group</button>' : '<button class="btn" id="leave">Leave</button>');
    if ($("join")) $("join").onclick = async () => {
      $("join").disabled = true;
      const { error } = await sb.rpc("join_group", { gslug: g.slug, code: code || null });
      if (error) { $("join").disabled = false; return SD.toast(error.message); }
      history.replaceState(null, "", "groups.html?g=" + g.slug); showGroup(g.slug);
    };
    if ($("invite")) $("invite").onclick = async () => {
      let url = location.origin + "/groups.html?g=" + g.slug;
      if (g.is_private) { const r = await sb.rpc("group_invite", { gid: g.id }); if (r.data) url += "&code=" + r.data; }
      if (navigator.share) return navigator.share({ title: "Join " + g.name + " on Sideline Dispatch", url }).catch(() => {});
      try { await navigator.clipboard.writeText(url); SD.toast("Invite link copied"); } catch (e) { prompt("Copy this invite link", url); }
    };
    if ($("shr")) $("shr").onclick = () => SD.openShare({ kind: "group", ref: g.slug, title: g.name });
    if ($("leave")) $("leave").onclick = async () => {
      if (!confirm("Leave " + g.name + "?")) return;
      await sb.from("group_members").delete().eq("group_id", g.id).eq("user_id", me.id); showGroup(g.slug);
    };
    if ($("del")) $("del").onclick = async () => {
      if (!confirm("Delete " + g.name + " and all of its posts? This can't be undone.")) return;
      const { error } = await sb.from("groups").delete().eq("id", g.id);
      if (error) return SD.toast(error.message);
      location.href = "groups.html";
    };

    if (!canSee) { $("list").innerHTML = '<div class="empty">🔒 Posts in private groups are only visible to members.</div>'; return; }
    app.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { tab = b.dataset.t; renderTab(); });
    renderTab();
  }

  function renderTab() {
    app.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === tab));
    $("more").hidden = true; oldest = null;
    $("composer").innerHTML = "";
    if (tab === "posts") { if (isMember) renderComposer(); loadPosts(false); }
    if (tab === "clips") loadClips();
    if (tab === "members") loadMembers();
  }

  function renderComposer() {
    $("composer").innerHTML = '<div class="box compose"><span class="avatar" style="background:' + color(myName || "x") + '">' + esc((myName || "?")[0].toUpperCase()) + "</span>" +
      '<div class="grow"><textarea id="p-text" maxlength="500" placeholder="Share something with ' + esc(G.name) + '…"></textarea><div class="file-chip" id="p-file" hidden></div>' +
      '<div class="row"><label class="attach">🎬 Clip<input type="file" id="p-vid" accept="video/mp4,video/quicktime,video/webm" hidden></label>' +
      '<button class="btn red" id="p-post" disabled>Post</button></div><div class="msg" id="p-msg"></div></div></div>';
    const ta = $("p-text"), btn = $("p-post");
    const sync = () => { btn.disabled = !ta.value.trim() && !pickedFile; };
    ta.oninput = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; sync(); };
    $("p-vid").onchange = () => {
      pickedFile = $("p-vid").files[0] || null;
      $("p-file").hidden = !pickedFile;
      $("p-file").innerHTML = pickedFile ? "🎬 " + esc(pickedFile.name) + ' <button class="act" id="p-unpick">Remove</button>' : "";
      if ($("p-unpick")) $("p-unpick").onclick = () => { pickedFile = null; $("p-vid").value = ""; $("p-file").hidden = true; sync(); };
      sync();
    };
    btn.onclick = post;
  }

  const durationOf = file => new Promise(resolve => {
    const v = document.createElement("video"); v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration); };
    v.onerror = () => resolve(NaN); v.src = URL.createObjectURL(file);
  });

  async function post() {
    const btn = $("p-post"), msg = $("p-msg"), body = $("p-text").value.trim();
    const fail = t => { msg.className = "msg err"; msg.textContent = t; btn.disabled = false; };
    btn.disabled = true; msg.className = "msg"; msg.textContent = "";
    const row = { group_id: G.id, user_id: me.id, author: myName, body: body || null };
    if (pickedFile) {
      const f = pickedFile;
      if (!/^video\/(mp4|quicktime|webm)$/.test(f.type)) return fail("Use an MP4, MOV or WebM video.");
      if (f.size > MAX_MB * 1048576) return fail("That video is over " + MAX_MB + " MB. Try trimming it.");
      msg.textContent = "Checking video…";
      const secs = await durationOf(f);
      if (secs > MAX_SECONDS + 1) return fail("Clips can be up to " + MAX_SECONDS + " seconds.");
      msg.textContent = "Uploading… keep this page open.";
      const ext = ({ "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" })[f.type];
      const path = me.id + "/" + crypto.randomUUID() + "." + ext;
      const up = await sb.storage.from("clips").upload(path, f, { contentType: f.type });
      if (up.error) return fail("Upload failed: " + up.error.message);
      const ins = await sb.from("clips").insert({ user_id: me.id, path, caption: body.slice(0, 150) || null, author: myName, group_id: G.id }).select("id").single();
      if (ins.error) return fail("Couldn't save your clip: " + ins.error.message);
      Object.assign(row, { share_kind: "clip", share_ref: ins.data.id, share_title: body.slice(0, 200) || "Fan clip" });
    }
    const { error } = await sb.from("group_posts").insert(row);
    if (error) return fail(error.message);
    pickedFile = null; renderComposer();
    if (row.share_kind === "clip") { $("p-msg").className = "msg ok"; $("p-msg").textContent = "Posted! Your clip shows to the group once it's reviewed (usually quick)."; }
    loadPosts(false);
  }

  function postHTML(p) {
    const share = p.share_kind ? { kind: p.share_kind, ref: p.share_ref, title: p.share_title, clip_path: p.clip_path, clip_status: p.clip_status } : null;
    return '<article class="post" data-id="' + p.id + '" data-mine="' + (p.mine ? 1 : 0) + '"><a href="profile.html?u=' + esc(p.author) + '" class="avatar" style="background:' + color(p.author) + ';text-decoration:none">' + esc(p.author[0].toUpperCase()) + "</a>" +
      '<div class="grow"><div class="meta"><a href="profile.html?u=' + esc(p.author) + '">@' + esc(p.author) + "</a>· " + ago(p.created_at) + "</div>" +
      (p.body && !(share && share.kind === "clip" && share.title === p.body) ? '<div class="pbody">' + esc(p.body) + "</div>" : "") +
      (share ? SD.card(share) : "") +
      '<div class="pacts">' + (share ? '<button class="act" data-fwd>↗ Share</button>' : "") +
      '<span style="position:relative;margin-left:auto"><button class="act" data-menu aria-label="More">⋯</button></span></div></div></article>';
  }

  let posts = {};
  async function loadPosts(more) {
    const { data, error } = await sb.rpc("group_feed", { gid: G.id, lim: 30, before_id: more ? oldest : null });
    if (error) { $("list").innerHTML = '<div class="empty">Couldn\'t load posts.</div>'; return; }
    data.forEach(p => posts[p.id] = p);
    const html = data.map(postHTML).join("");
    if (!more) $("list").innerHTML = html || '<div class="empty"><b>No posts yet.</b><br>' + (isMember ? "Start the conversation or drop a clip." : "Join to post.") + "</div>";
    else $("list").insertAdjacentHTML("beforeend", html);
    if (data.length) oldest = data[data.length - 1].id;
    $("more").hidden = data.length < 30;
  }
  document.addEventListener("click", e => { if (e.target.id === "more") loadPosts(true); });

  async function loadClips() {
    $("list").innerHTML = '<div class="empty">Loading…</div>';
    const { data } = await sb.rpc("group_feed", { gid: G.id, lim: 100, before_id: null });
    const clips = (data || []).filter(p => p.share_kind === "yt" || (p.share_kind === "clip" && p.clip_path));
    $("list").innerHTML = clips.length ? '<div class="cgrid">' + clips.map(p => {
      const href = p.share_kind === "yt" ? "./#y:" + p.share_ref : "./#c:" + p.share_ref;
      const media = p.share_kind === "yt" ? '<img src="https://i.ytimg.com/vi/' + esc(p.share_ref) + '/hqdefault.jpg" alt="" loading="lazy">'
        : '<video src="' + esc(sb.storage.from("clips").getPublicUrl(p.clip_path).data.publicUrl) + '#t=0.5" muted playsinline preload="metadata"></video>';
      return '<a href="' + esc(href) + '">' + media + "<span>" + esc(p.share_title || "@" + p.author) + "</span></a>";
    }).join("") + "</div>" : '<div class="empty">Clips shared in this group show up here.' + (isMember ? "<br>Tap ↗ on any clip to post it here, or upload your own." : "") + "</div>";
  }

  async function loadMembers() {
    $("list").innerHTML = '<div class="empty">Loading…</div>';
    const { data } = await sb.from("group_members").select("user_id,role,joined_at").eq("group_id", G.id).order("joined_at").limit(500);
    const ids = (data || []).map(m => m.user_id);
    const names = ids.length ? (await sb.from("profiles").select("user_id,username").in("user_id", ids)).data || [] : [];
    const byId = Object.fromEntries(names.map(n => [n.user_id, n.username]));
    const mod = role === "owner" || role === "admin";
    $("list").innerHTML = (data || []).map(m => {
      const u = byId[m.user_id] || "fan";
      return '<div class="grow-row"><a href="profile.html?u=' + esc(u) + '" class="avatar" style="background:' + color(u) + ';text-decoration:none">' + esc(u[0].toUpperCase()) + '</a><span class="ginfo"><b>@' + esc(u) + "</b><small>Joined " + new Date(m.joined_at).toLocaleDateString([], { month: "short", year: "numeric" }) + "</small></span>" +
        (m.role !== "member" ? '<span class="role">' + m.role + "</span>" : "") +
        (mod && m.role === "member" ? '<button class="act" data-kick="' + m.user_id + '">Remove</button>' : "") + "</div>";
    }).join("") || '<div class="empty">No members.</div>';
  }

  $("app").addEventListener("click", async e => {
    const kick = e.target.closest("[data-kick]");
    if (kick) { if (!confirm("Remove this member?")) return; await sb.from("group_members").delete().eq("group_id", G.id).eq("user_id", kick.dataset.kick); return loadMembers(); }
    const art = e.target.closest(".post"); if (!art) return;
    const p = posts[art.dataset.id];
    if (e.target.closest("[data-fwd]")) return SD.openShare({ kind: p.share_kind, ref: p.share_ref, title: p.share_title || p.body || "" });
    const mb = e.target.closest("[data-menu]");
    if (mb) {
      document.querySelectorAll(".menu").forEach(m => m.remove());
      const canDel = art.dataset.mine === "1" || role === "owner" || role === "admin";
      const m = document.createElement("div"); m.className = "menu";
      m.innerHTML = (canDel ? '<button data-do="delete">🗑 Delete</button>' : "") + (me && art.dataset.mine !== "1" ? '<button data-do="report">⚑ Report</button>' : "") + '<button data-do="close">Cancel</button>';
      mb.parentElement.appendChild(m);
      m.onclick = async ev => {
        const what = ev.target.closest("button") && ev.target.closest("button").dataset.do; m.remove();
        if (what === "delete") { const { error } = await sb.from("group_posts").delete().eq("id", p.id); if (error) return SD.toast("Couldn't delete."); art.remove(); SD.toast("Deleted"); }
        if (what === "report") { const { error } = await sb.from("group_post_reports").insert({ post_id: p.id, user_id: me.id }); SD.toast(error && error.code !== "23505" ? "Couldn't send report." : "Thanks. Our team will take a look."); }
      };
    }
  });

  (async () => {
    const who = await SD.me();
    if (who) { me = who.user; myName = who.name; }
    const g = params.get("g");
    if (g) showGroup(g.toLowerCase()); else showList(params.get("tab"));
  })();
})();
