(function () {
  const CFG = window.SITE_CONFIG, $ = id => document.getElementById(id), app = $("app");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const color = n => (window.SD_avatarColor ? window.SD_avatarColor(n) : "#475569");
  const params = new URLSearchParams(location.search);
  const next = params.get("next");
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) { app.innerHTML = '<div class="empty">Accounts are coming soon.</div>'; return; }
  const sb = ((window.SD && SD.client()) || window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey));
  let me = null, myName = null;

  const ago = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); if (m < 60) return Math.max(m, 1) + "m"; const h = Math.round(m / 60); if (h < 24) return h + "h"; const d = Math.round(h / 24); return d < 7 ? d + "d" : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }); };
  const remember = name => { try { localStorage.setItem("sd_username", name); } catch (e) {} };

  // ---------- sign in / create account ----------
  function authForm(mode, note) {
    const up = mode === "up";
    app.innerHTML = '<form class="card auth" id="af"><h1>' + (up ? "Create your account" : "Welcome back") + '</h1><p class="muted" style="margin:0">' +
      (up ? "Post clips and hot takes, follow fans and build your feed." : "Sign in to post, react and follow.") + "</p>" +
      (up ? '<label for="a-user">Username</label><input id="a-user" required maxlength="20" placeholder="e.g. hoopsfan22" autocomplete="username">' : "") +
      '<label for="a-email">Email</label><input id="a-email" type="email" required autocomplete="email">' +
      '<label for="a-pass">Password</label><input id="a-pass" type="password" required minlength="8" autocomplete="' + (up ? "new-password" : "current-password") + '">' +
      '<button class="b red" type="submit">' + (up ? "Create account" : "Sign in") + '</button><div class="msg' + (note ? " err" : "") + '" id="a-msg">' + (note || "") + "</div>" +
      (up ? '<p class="muted" style="font-size:12.5px;margin-top:12px">By joining you agree to our <a href="terms.html">terms and community rules</a> and <a href="privacy.html">privacy policy</a>. There\'s no tolerance for objectionable content or abusive users. You must be 13 or older.</p>' : "") +
      '<div class="switch">' + (up ? 'Already have an account? <button type="button" id="sw">Sign in</button>' : 'New here? <button type="button" id="sw">Create an account</button>') + "</div></form>";
    $("sw").onclick = () => authForm(up ? "in" : "up");
    $("af").onsubmit = async e => {
      e.preventDefault();
      const msg = $("a-msg"); msg.className = "msg"; msg.textContent = "One moment…";
      const email = $("a-email").value.trim(), password = $("a-pass").value;
      let res;
      if (up) {
        const username = $("a-user").value.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(username)) { msg.className = "msg err"; msg.textContent = "Usernames are 3–20 letters, numbers or underscores."; return; }
        const taken = await sb.from("profiles").select("user_id").eq("username", username).maybeSingle();
        if (taken.data) { msg.className = "msg err"; msg.textContent = "@" + username + " is taken. Try another."; return; }
        res = await sb.auth.signUp({ email, password, options: { data: { username } } });
      } else res = await sb.auth.signInWithPassword({ email, password });
      if (res.error) { msg.className = "msg err"; msg.textContent = res.error.message; return; }
      if (!res.data.session) { msg.className = "msg ok"; msg.textContent = "Check your email to confirm your account, then sign in."; return; }
      me = res.data.session.user;
      await loadMyName();
      if (next && /^[a-z0-9_.\-?=&#/]+$/i.test(next) && !/^\/\//.test(next)) location.href = next;
      else location.href = "profile.html";
    };
  }

  async function loadMyName() {
    const { data } = await sb.from("profiles").select("username").eq("user_id", me.id).maybeSingle();
    myName = data ? data.username : (me.user_metadata && me.user_metadata.username) || null;
    if (myName) remember(myName);
  }

  // ---------- a profile ----------
  async function showProfile(uname) {
    const { data, error } = await sb.rpc("profile_card", { uname });
    const p = data && data[0];
    if (error || !p) { app.innerHTML = '<div class="card empty"><b>@' + esc(uname) + "</b> doesn't exist.</div>"; return; }
    document.title = "@" + p.username + " — Sideline Dispatch";
    const own = me && me.id === p.user_id;
    let following = false;
    if (me && !own) {
      const f = await sb.from("follows").select("followee").eq("follower", me.id).eq("followee", p.user_id).maybeSingle();
      following = !!f.data;
    }
    const isAdmin = own ? (await sb.rpc("is_admin")).data : false;
    app.innerHTML =
      '<section class="card"><div class="head"><div class="top"><span class="avatar lg" style="background:' + color(p.username) + '">' + esc(p.username[0].toUpperCase()) + "</span>" +
      '<div class="who"><h1>@' + esc(p.username) + '</h1><div class="muted">Joined ' + new Date(p.created_at).toLocaleDateString([], { month: "long", year: "numeric" }) + "</div></div></div>" +
      (p.bio ? '<div class="bio">' + esc(p.bio) + "</div>" : (own ? '<div class="bio muted">Add a bio so fans know who you root for.</div>' : "")) +
      (p.fav_team ? '<div class="facts"><span>🏟️ ' + esc(p.fav_team) + "</span></div>" : "") +
      '<div class="stats"><span><b>' + p.takes + '</b> takes</span><span><b id="fc">' + p.followers + "</b> followers</span><span><b>" + p.following + "</b> following</span><span><b>" + p.fires + "</b> 🔥</span></div>" +
      '<div class="btns">' +
      (own ? '<button class="b" id="edit-btn">Edit profile</button><a class="b" href="messages.html">Messages</a><a class="b" href="groups.html?tab=mine">Groups</a><a class="b dark" href="./">Post a clip</a><a class="b" href="community.html">Post a take</a>' +
        (isAdmin ? '<a class="b" href="admin.html">Admin</a>' : "") + '<button class="b" id="settings-btn">⚙ Settings</button>'
        : (me ? '<button class="b ' + (following ? "" : "red") + '" id="follow">' + (following ? "Following" : "Follow") + "</button>" +
                '<a class="b" href="messages.html?to=' + encodeURIComponent(p.username) + '">Message</a>' +
                '<button class="b" id="more-btn" aria-label="More options">⋯</button>' 
              : '<a class="b red" href="profile.html?next=' + encodeURIComponent("profile.html?u=" + p.username) + '">Sign in to follow</a>')) +
      "</div></div>" +
      '<nav class="tabs2"><button class="on" data-t="takes">Takes</button><button data-t="clips">Clips</button>' + (own ? '<button data-t="liked">Liked</button>' : "") + "</nav></section>" +
      '<section class="card list" id="list"></section>';

    if (own) {
      const signOut = async () => { await sb.auth.signOut(); try { localStorage.removeItem("sd_username"); } catch (e) {} location.href = "./"; };
      $("settings-btn").onclick = () => {
        document.querySelectorAll(".sp-wrap").forEach(x => x.remove());
        const picks = window.SD_sports && SD_sports.picks();
        const w = document.createElement("div"); w.className = "sp-wrap";
        w.innerHTML = '<div class="sp-sheet" role="dialog" aria-label="Settings"><div class="sp-head"><b>Settings</b><button class="sp-x" aria-label="Close">×</button></div><div class="set-list">' +
          '<button data-s="sports">🏈 My sports<span class="sub">' + (picks ? picks.length + " selected" : "All sports") + "</span></button>" +
          '<button data-s="edit">✏️ Edit profile & messaging privacy</button>' +
          '<button data-s="feedback">💬 Send feedback</button>' +
          '<button data-alerts>🔔 Alerts<span class="sub">' + (localStorage.getItem("sd_push_token") ? "On" : "Off") + "</span></button>" +
          '<a href="app.html">📲 Get the app<span class="sub">Alpha</span></a>' +
          (isAdmin ? '<a href="admin.html#inbox">🛡️ Admin inbox</a>' : "") +
          '<a href="terms.html">📜 Community rules</a><a href="privacy.html">🔒 Privacy policy</a><a href="about.html">ℹ️ About</a>' +
          '<button data-s="out" class="danger">Sign out</button><a href="delete-account.html" class="danger">Delete account</a></div></div>';
        document.body.appendChild(w);
        w.addEventListener("click", e => {
          if (e.target === w || e.target.closest(".sp-x")) return w.remove();
          const b = e.target.closest("button[data-s]"); if (!b) return;
          const s = b.dataset.s; w.remove();
          if (s === "sports" && window.SD_sports) SD_sports.open();
          else if (s === "feedback" && window.SD_feedback) SD_feedback.open();
          else if (s === "edit") $("edit-btn").click();
          else if (s === "out") signOut();
        });
      };
      $("edit-btn").onclick = async () => {
        $("e-bio").value = p.bio || ""; $("e-team").value = p.fav_team || ""; $("e-msg").textContent = "";
        const r = await sb.from("profiles").select("dm_policy").eq("user_id", me.id).maybeSingle();
        $("e-dm").value = (r.data && r.data.dm_policy) || "following";
        $("edit").hidden = false;
      };
    }
    const mb = $("more-btn");
    const blockedNow = () => window.SD_blocks && SD_blocks.has(p.username);
    if (mb) mb.onclick = () => {
      document.querySelectorAll(".sp-wrap").forEach(x => x.remove());
      const w = document.createElement("div"); w.className = "sp-wrap";
      const bl = blockedNow();
      w.innerHTML = '<div class="sp-sheet" role="dialog" aria-label="Options"><div class="sp-head"><b>@' + esc(p.username) + '</b><button class="sp-x" aria-label="Close">×</button></div><div class="set-list">' +
        '<button data-o="block" class="danger">' + (bl ? "Unblock @" : "🚫 Block @") + esc(p.username) + '<span class="sub">' + (bl ? "See their posts again" : "Hide everything they post and stop their messages") + "</span></button>" +
        '<button data-o="report">⚑ Report @' + esc(p.username) + '<span class="sub">Abuse, spam, impersonation or anything against the rules</span></button></div></div>';
      document.body.appendChild(w);
      w.addEventListener("click", async e => {
        if (e.target === w || e.target.closest(".sp-x")) return w.remove();
        const b = e.target.closest("button[data-o]"); if (!b) return;
        if (b.dataset.o === "block") {
          if (!bl && !confirm("Block @" + p.username + "? Their takes, comments, posts and clips will be hidden for you, and they won't be able to message you.")) return;
          const ok = bl ? await SD_blocks.unblock(p.user_id, p.username) : await SD_blocks.block(p.user_id, p.username);
          w.remove(); SD.toast(ok ? (bl ? "Unblocked" : "Blocked. You won't see their posts.") : "Couldn't do that. Try again.");
          if (ok) showProfile(p.username);
        } else {
          const why = prompt("What's wrong with @" + p.username + "'s account? (abuse, spam, impersonation…)", "");
          if (why === null) return;
          const r = await SD_blocks.report("user", p.user_id, p.user_id, why.slice(0, 500));
          w.remove(); SD.toast(r === "ok" ? "Thanks. Our team reviews reports within 24 hours." : "Couldn't send. Try again.");
        }
      });
    };
    if (!own && blockedNow()) {
      $("list").innerHTML = '<div class="empty">You blocked @' + esc(p.username) + '. Their posts are hidden.<br><br><button class="b" id="unb">Unblock</button></div>';
      $("unb").onclick = async () => { if (await SD_blocks.unblock(p.user_id, p.username)) showProfile(p.username); };
      document.querySelector(".tabs2").hidden = true;
      return;
    }
    const fb = $("follow");
    if (fb) fb.onclick = async () => {
      fb.disabled = true;
      const res = following ? await sb.from("follows").delete().eq("follower", me.id).eq("followee", p.user_id)
                            : await sb.from("follows").insert({ follower: me.id, followee: p.user_id });
      fb.disabled = false;
      if (res.error) return;
      following = !following;
      fb.textContent = following ? "Following" : "Follow"; fb.classList.toggle("red", !following);
      $("fc").textContent = Number($("fc").textContent) + (following ? 1 : -1);
    };
    document.querySelectorAll(".tabs2 button").forEach(b => b.onclick = () => {
      document.querySelectorAll(".tabs2 button").forEach(x => x.classList.toggle("on", x === b));
      ({ takes: showTakes, clips: showClips, liked: showLiked })[b.dataset.t](p, own);
    });
    showTakes(p, own);
  }

  async function showTakes(p, own) {
    const list = $("list"); list.innerHTML = '<div class="empty">Loading…</div>';
    const { data } = await sb.rpc("take_feed", { sort: "new", parent: null, lim: 50, before_id: null, by_user: p.user_id });
    list.innerHTML = (data || []).length ? data.map(t =>
      '<article class="take"><div class="meta"><b>@' + esc(t.author) + "</b>· " + ago(t.created_at) + (t.sport ? ' <span class="badge">' + esc(t.sport) + "</span>" : "") + "</div>" +
      (t.topic ? '<div class="meta">📰 ' + esc(t.topic) + "</div>" : "") +
      '<div class="body">' + esc(t.body) + '</div><div class="stats-row"><span>🔥 ' + t.fire + "</span><span>🧢 " + t.cap + "</span><span>😂 " + t.laugh + "</span><span>💬 " + t.replies +
      '</span><a href="community.html#take-' + t.id + '" style="margin-left:auto;color:var(--red);font-weight:700;text-decoration:none">Open</a></div></article>').join("")
      : '<div class="empty">' + (own ? 'No takes yet. <a href="community.html">Post your first one</a>.' : "No takes yet.") + "</div>";
  }

  async function showClips(p, own) {
    const list = $("list"); list.innerHTML = '<div class="empty">Loading…</div>';
    const { data } = await sb.rpc("user_clips", { uid: p.user_id });
    const url = path => sb.storage.from("clips").getPublicUrl(path).data.publicUrl;
    list.innerHTML = (data || []).length ? '<div class="grid">' + data.map(c =>
      '<div class="cell"><video src="' + esc(url(c.path)) + '#t=0.5" muted playsinline preload="metadata"></video>' +
      (c.status !== "approved" ? '<span class="tag">' + (c.status === "pending" ? "In review" : "Not approved") + "</span>" : "") + "</div>").join("") + "</div>"
      : '<div class="empty">' + (own ? 'No clips yet. <a href="./">Post one</a> from the Clips page.' : "No clips yet.") + "</div>";
  }

  async function showLiked() {
    const list = $("list"); list.innerHTML = '<div class="empty">Loading…</div>';
    const [votes, hl] = await Promise.all([
      sb.from("votes").select("item,value,created_at").eq("value", 1).order("created_at", { ascending: false }).limit(60).then(r => r.data || [], () => []),
      fetch("data/highlights.json?t=" + Date.now()).then(r => r.json()).then(d => d.items || [], () => [])
    ]);
    const byId = Object.fromEntries(hl.map(h => ["y:" + h.id, h]));
    const liked = votes.map(v => byId[v.item]).filter(Boolean);
    list.innerHTML = liked.length ? '<div class="grid">' + liked.map(h =>
      '<a href="https://www.youtube.com/shorts/' + esc(h.id) + '" target="_blank" rel="noopener"><img src="https://i.ytimg.com/vi/' + esc(h.id) + '/hqdefault.jpg" alt="" loading="lazy"><span class="tag">' + esc(h.channel) + "</span></a>").join("") + "</div>"
      : '<div class="empty">Clips you ♥ will show up here.</div>';
  }

  $("e-cancel").onclick = () => $("edit").hidden = true;
  $("edit-form").onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.from("profiles").update({ bio: $("e-bio").value.trim() || null, fav_team: $("e-team").value.trim() || null, dm_policy: $("e-dm").value }).eq("user_id", me.id);
    if (error) { $("e-msg").className = "msg err"; $("e-msg").textContent = error.message; return; }
    $("edit").hidden = true; showProfile(myName);
  };

  (async () => {
    const { data } = await sb.auth.getSession();
    me = data.session ? data.session.user : null;
    if (me) await loadMyName();
    const u = params.get("u");
    if (u) return showProfile(u.toLowerCase());
    if (!me) return authForm(params.get("mode") === "up" ? "up" : "in");
    if (next) { location.href = next; return; }
    showProfile(myName);
  })();
})();
