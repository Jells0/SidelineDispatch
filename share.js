/* Sideline Dispatch: share sheet + shared-item cards (used by Clips, Community, Groups, Messages).
   SD.openShare({kind:"yt"|"clip"|"take"|"group", ref, title})  -> send to a chat, post to a group, or copy link
   SD.card(item)                                                 -> HTML preview of a shared item */
(function () {
  const CFG = window.SITE_CONFIG || {};
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const root = (document.querySelector("script[src*='share.js']") || {}).dataset?.root || "";
  const SD = window.SD = window.SD || {};
  let sb = null, me = null, myName = null;

  SD.client = function () {
    if (sb) return sb;
    if (window.SD_sb) return (sb = window.SD_sb);
    if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) return null;
    return (sb = window.SD_sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey));
  };
  SD.me = async function () {
    const c = SD.client(); if (!c) return null;
    if (me) return { user: me, name: myName };
    const { data } = await c.auth.getSession();
    me = data.session ? data.session.user : null;
    if (me) {
      const p = await c.from("profiles").select("username").eq("user_id", me.id).maybeSingle();
      myName = p.data ? p.data.username : null;
    }
    return me ? { user: me, name: myName } : null;
  };

  SD.link = function (it) {
    const base = location.origin + "/";
    if (it.kind === "yt") return base + "#y:" + it.ref;
    if (it.kind === "clip") return base + "#c:" + it.ref;
    if (it.kind === "take") return base + "community.html#take-" + it.ref;
    if (it.kind === "group") return base + "groups.html?g=" + it.ref;
    return base;
  };
  const relLink = it => (root || "./") + SD.link(it).slice(location.origin.length + 1);

  SD.card = function (it) {
    if (!it || !it.kind) return "";
    const href = esc(relLink(it)), title = esc(it.title || "");
    if (it.kind === "yt") return '<a class="sd-card" href="' + href + '"><span class="sd-thumb"><img src="https://i.ytimg.com/vi/' + esc(it.ref) + '/hqdefault.jpg" alt="" loading="lazy"><i>▶</i></span><span class="sd-ct"><b>' + title + "</b><small>Clip · Sideline Dispatch</small></span></a>";
    if (it.kind === "clip") {
      const vid = it.clip_path && SD.client() ? SD.client().storage.from("clips").getPublicUrl(it.clip_path).data.publicUrl : null;
      return '<a class="sd-card" href="' + href + '">' + (vid ? '<span class="sd-thumb"><video src="' + esc(vid) + '#t=0.5" muted playsinline preload="metadata"></video><i>▶</i></span>' : '<span class="sd-thumb sd-ic">🎬</span>') +
        '<span class="sd-ct"><b>' + (title || "Fan clip") + "</b><small>" + (it.clip_status === "pending" ? "In review: only you can see it" : "Fan clip") + "</small></span></a>";
    }
    if (it.kind === "take") return '<a class="sd-card" href="' + href + '"><span class="sd-thumb sd-ic">🔥</span><span class="sd-ct"><b>' + title + "</b><small>Hot take · Community</small></span></a>";
    if (it.kind === "group") return '<a class="sd-card" href="' + href + '"><span class="sd-thumb sd-ic">👥</span><span class="sd-ct"><b>' + title + "</b><small>Group invite</small></span></a>";
    return "";
  };

  function toast(text) {
    const t = document.createElement("div"); t.className = "sd-toast"; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3000);
  }
  SD.toast = toast;

  // ---------- the share sheet ----------
  SD.openShare = async function (it) {
    document.querySelectorAll(".sd-share").forEach(x => x.remove());
    const wrap = document.createElement("div");
    wrap.className = "sd-share";
    wrap.innerHTML = '<div class="sd-sheet" role="dialog" aria-label="Share"><div class="sd-grab"></div><div class="sd-head"><b>Share</b><button class="sd-x" aria-label="Close">×</button></div>' +
      '<div class="sd-prev">' + SD.card(it) + '</div><div class="sd-body"><div class="sd-muted">Loading…</div></div>' +
      '<div class="sd-foot"><button data-copy>🔗 Copy link</button>' + (navigator.share ? "<button data-native>↗ More</button>" : "") + "</div></div>";
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener("click", e => { if (e.target === wrap || e.target.closest(".sd-x")) close(); });
    wrap.querySelector("[data-copy]").onclick = async () => { try { await navigator.clipboard.writeText(SD.link(it)); toast("Link copied"); } catch (e) { prompt("Copy this link", SD.link(it)); } };
    const nat = wrap.querySelector("[data-native]");
    if (nat) nat.onclick = () => navigator.share({ title: it.title || "Sideline Dispatch", url: SD.link(it) }).catch(() => {});

    const body = wrap.querySelector(".sd-body");
    const who = await SD.me();
    if (!who) {
      body.innerHTML = '<div class="sd-muted">Sign in to send this to friends or your groups.<br><a href="' + root + 'profile.html?next=' + encodeURIComponent(location.pathname.replace(/^\//, "") + location.search + location.hash) + '">Sign in</a></div>';
      return;
    }
    const c = SD.client();
    const [inbox, groups] = await Promise.all([
      c.rpc("my_inbox").then(r => r.data || [], () => []),
      c.rpc("group_list", { q: null, mine: true, lim: 30 }).then(r => r.data || [], () => [])
    ]);
    const chatName = x => x.title || x.people.map(p => "@" + p).join(", ") || "Chat";
    body.innerHTML =
      '<input class="sd-search" placeholder="Send to… (type a username)" autocomplete="off">' +
      '<div class="sd-list" data-list="people"></div>' +
      (inbox.length ? '<div class="sd-label">Recent chats</div><div class="sd-list">' + inbox.slice(0, 8).map(x =>
        '<div class="sd-row"><span class="avatar sm" style="background:' + (window.SD_avatarColor ? SD_avatarColor(x.people[0] || "x") : "#475569") + '">' + (x.is_group ? "👥" : esc((x.people[0] || "?")[0].toUpperCase())) + '</span><span class="sd-name">' + esc(chatName(x)) + '</span><button data-conv="' + x.conv_id + '">Send</button></div>').join("") + "</div>" : "") +
      (groups.length ? '<div class="sd-label">Post to a group</div><div class="sd-list">' + groups.map(g =>
        '<div class="sd-row"><span class="sd-gic">👥</span><span class="sd-name">' + esc(g.name) + '</span><button data-group="' + g.id + '">Post</button></div>').join("") + "</div>"
        : '<div class="sd-muted" style="padding:6px 0 0">Join a <a href="' + root + 'groups.html">group</a> to share clips with your crew.</div>');

    const payload = { share_kind: it.kind, share_ref: String(it.ref), share_title: String(it.title || "").slice(0, 200) };
    const done = btn => { btn.textContent = "Sent ✓"; btn.disabled = true; btn.classList.add("sent"); };
    body.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      b.disabled = true;
      let res;
      if (b.dataset.conv) res = await c.from("messages").insert({ conv_id: +b.dataset.conv, user_id: who.user.id, ...payload });
      else if (b.dataset.group) res = await c.from("group_posts").insert({ group_id: +b.dataset.group, user_id: who.user.id, author: who.name, ...payload });
      else if (b.dataset.user) {
        const s = await c.rpc("start_chat", { usernames: [b.dataset.user], chat_title: null });
        res = s.error ? s : await c.from("messages").insert({ conv_id: s.data, user_id: who.user.id, ...payload });
      }
      if (res && res.error) { b.disabled = false; toast(res.error.message); return; }
      done(b);
    });
    const search = body.querySelector(".sd-search"), people = body.querySelector("[data-list=people]");
    let timer;
    search.oninput = () => {
      clearTimeout(timer);
      const q = search.value.trim().replace(/^@/, "").toLowerCase();
      if (q.length < 2) { people.innerHTML = ""; return; }
      timer = setTimeout(async () => {
        const { data } = await c.from("profiles").select("username").ilike("username", q.replace(/[%_\\]/g, "\\$&") + "%").neq("user_id", who.user.id).limit(6);
        people.innerHTML = (data || []).map(p => '<div class="sd-row"><span class="avatar sm" style="background:' + (window.SD_avatarColor ? SD_avatarColor(p.username) : "#475569") + '">' + esc(p.username[0].toUpperCase()) + '</span><span class="sd-name">@' + esc(p.username) + '</span><button data-user="' + esc(p.username) + '">Send</button></div>').join("") ||
          '<div class="sd-muted">No one found.</div>';
      }, 220);
    };
  };

  // styles live here so any page can use the sheet
  const css = document.createElement("style");
  css.textContent =
    ".sd-share{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:90;display:flex;align-items:flex-end;justify-content:center}" +
    "@media(min-width:700px){.sd-share{align-items:center}}" +
    ".sd-sheet{background:#fff;color:#0f172a;width:100%;max-width:440px;max-height:85dvh;border-radius:18px 18px 0 0;display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom)}" +
    "@media(min-width:700px){.sd-sheet{border-radius:16px}}" +
    ".sd-grab{width:40px;height:4px;border-radius:4px;background:#cbd5e1;margin:8px auto 0}" +
    ".sd-head{display:flex;align-items:center;justify-content:space-between;padding:8px 16px}.sd-head b{font-size:17px}" +
    ".sd-x{border:0;background:#f1f5f9;width:32px;height:32px;border-radius:50%;font-size:20px;cursor:pointer}" +
    ".sd-prev{padding:0 16px 8px}.sd-body{overflow:auto;padding:0 16px 8px;flex:1}" +
    ".sd-search{width:100%;padding:10px 14px;border:1px solid #e2e8f0;border-radius:999px;font:inherit;font-size:15px;margin:4px 0 6px}" +
    ".sd-label{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#64748b;margin:12px 0 4px}" +
    ".sd-row{display:flex;align-items:center;gap:10px;padding:7px 0}.sd-name{flex:1;min-width:0;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".sd-row button{border:0;background:#d7263d;color:#fff;font:inherit;font-weight:700;font-size:13.5px;padding:7px 16px;border-radius:999px;cursor:pointer}" +
    ".sd-row button.sent{background:#e2e8f0;color:#334155}.sd-gic{width:32px;height:32px;border-radius:10px;background:#f1f5f9;display:flex;align-items:center;justify-content:center}" +
    ".sd-muted{color:#64748b;font-size:14px;padding:12px 0;text-align:center}.sd-muted a{color:#d7263d;font-weight:700}" +
    ".sd-foot{display:flex;gap:8px;padding:10px 16px 14px;border-top:1px solid #e2e8f0}.sd-foot button{flex:1;border:1px solid #e2e8f0;background:#fff;border-radius:999px;padding:10px;font:inherit;font-weight:700;cursor:pointer}" +
    ".sd-card{display:flex;gap:10px;align-items:center;text-decoration:none;color:inherit;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:8px;max-width:360px}" +
    ".sd-thumb{position:relative;flex:0 0 auto;width:54px;height:72px;border-radius:8px;overflow:hidden;background:#0f172a;display:flex;align-items:center;justify-content:center}" +
    ".sd-thumb img,.sd-thumb video{width:100%;height:100%;object-fit:cover}.sd-thumb i{position:absolute;color:#fff;font-style:normal;font-size:16px;text-shadow:0 1px 4px #000}" +
    ".sd-thumb.sd-ic{background:#f1f5f9;font-size:24px;height:54px}" +
    ".sd-ct{display:flex;flex-direction:column;min-width:0}.sd-ct b{font-size:14px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.sd-ct small{color:#64748b;font-size:12px;margin-top:2px}" +
    ".sd-toast{position:fixed;left:50%;bottom:calc(var(--bot-h,0px) + 20px);transform:translateX(-50%);background:#111;color:#fff;padding:10px 16px;border-radius:999px;font-size:13.5px;z-index:95;max-width:90%;text-align:center}";
  document.head.appendChild(css);
})();
