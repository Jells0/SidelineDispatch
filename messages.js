(function () {
  const CFG = window.SITE_CONFIG, $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const color = n => (window.SD_avatarColor ? window.SD_avatarColor(n) : "#475569");
  const params = new URLSearchParams(location.search);
  const dm = $("dm");
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) { $("inbox").innerHTML = '<div class="empty">Messages are coming soon.</div>'; return; }
  const sb = SD.client();
  let me = null, myName = null, inbox = [], cur = null, lastId = 0, firstId = null, chan = null, poll = null;

  const when = iso => {
    const d = new Date(iso), m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "now"; if (m < 60) return m + "m"; if (m < 1440) return Math.round(m / 60) + "h";
    if (m < 10080) return Math.round(m / 1440) + "d"; return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const chatName = c => c.title || (c.people.length ? c.people.map(p => "@" + p).join(", ") : "Just you");
  const avatar = c => c.is_group
    ? '<span class="avatar gav">👥</span>'
    : '<span class="avatar" style="background:' + color(c.people[0] || "x") + '">' + esc((c.people[0] || "?")[0].toUpperCase()) + "</span>";

  // ---------- inbox ----------
  async function loadInbox() {
    const { data, error } = await sb.rpc("my_inbox");
    if (error) { $("inbox").innerHTML = '<div class="empty">Couldn\'t load messages.</div>'; return; }
    inbox = data;
    $("inbox").innerHTML = data.length ? data.map(c =>
      '<a class="conv' + (cur && cur.conv_id === c.conv_id ? " on" : "") + (c.unread > 0 ? " unread" : "") + '" href="messages.html?c=' + c.conv_id + '" data-c="' + c.conv_id + '">' + avatar(c) +
      '<span class="ci"><b>' + esc(chatName(c)) + '</b><span class="pv">' + (c.last_body ? (c.last_author === myName ? "You: " : (c.is_group && c.last_author ? "@" + esc(c.last_author) + ": " : "")) + esc(c.last_body) : "Say hi 👋") + "</span></span>" +
      "<time>" + when(c.last_at) + "</time>" + (c.unread > 0 ? '<span class="dot"></span>' : "") + "</a>").join("")
      : '<div class="empty"><b>No messages yet</b><br>Start a chat with a friend, or share a clip from the feed.</div>';
  }
  $("inbox").addEventListener("click", e => {
    const a = e.target.closest("[data-c]"); if (!a) return;
    e.preventDefault(); openChat(+a.dataset.c, true);
  });

  // ---------- one chat ----------
  function msgHTML(m, prev) {
    const share = m.share_kind ? SD.card({ kind: m.share_kind, ref: m.share_ref, title: m.share_title }) : "";
    const day = new Date(m.created_at).toDateString();
    const newDay = !prev || new Date(prev.created_at).toDateString() !== day;
    const sameRun = prev && !newDay && prev.user_id === m.user_id && (new Date(m.created_at) - new Date(prev.created_at)) < 300000;
    const who = m.author || "fan";
    return (newDay ? '<div class="day">' + (day === new Date().toDateString() ? "Today" : new Date(m.created_at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })) + "</div>" : "") +
      (cur.is_group && !m.mine && !sameRun ? '<div class="who">@' + esc(who) + "</div>" : "") +
      '<div class="m' + (m.mine ? " mine" : "") + '" data-id="' + m.id + '" title="' + new Date(m.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + '">' +
      (m.mine ? "" : (sameRun ? '<span class="sp"></span>' : '<a href="profile.html?u=' + esc(who) + '" class="avatar" style="background:' + color(who) + ';text-decoration:none">' + esc(who[0].toUpperCase()) + "</a>")) +
      "<div>" + (m.body ? '<div class="bub">' + esc(m.body) + "</div>" : "") + share + "</div>" +
      '<button class="opts" data-opts aria-label="Message options">⋯</button></div>';
  }

  let msgs = [];
  function paint(scrollToEnd) {
    const th = $("thread"); if (!th) return;
    const nearEnd = th.scrollHeight - th.scrollTop - th.clientHeight < 120;
    th.innerHTML = (firstId && msgs.length >= 50 ? '<button class="btn" id="older" style="align-self:center;margin-bottom:8px">Load earlier</button>' : "") +
      (msgs.length ? msgs.map((m, i) => msgHTML(m, msgs[i - 1])).join("") : '<div class="blank"><div class="big">👋</div>No messages yet. Say something!</div>');
    if (scrollToEnd || nearEnd) th.scrollTop = th.scrollHeight;
    const o = $("older"); if (o) o.onclick = loadOlder;
  }

  async function fetchNew() {
    if (!cur) return;
    const { data } = await sb.rpc("chat_messages", { cid: cur.conv_id, after_id: lastId || null, before_id: null, lim: 100 });
    if (!data || !data.length) return;
    msgs = msgs.concat(data.filter(m => !msgs.some(x => x.id === m.id)));
    lastId = msgs[msgs.length - 1].id;
    paint(false);
    if (document.visibilityState === "visible") { await sb.rpc("mark_read", { cid: cur.conv_id }); if (window.SD_refreshUnread) SD_refreshUnread(); }
  }
  async function loadOlder() {
    const { data } = await sb.rpc("chat_messages", { cid: cur.conv_id, after_id: null, before_id: firstId, lim: 50 });
    if (!data || !data.length) { firstId = null; return paint(false); }
    const th = $("thread"), h = th.scrollHeight;
    msgs = data.concat(msgs); firstId = data.length === 50 ? data[0].id : null;
    paint(false); th.scrollTop = th.scrollHeight - h;
  }

  async function openChat(cid, push) {
    if (push) history.pushState(null, "", "messages.html?c=" + cid);
    if (!inbox.some(c => c.conv_id === cid)) await loadInbox();
    cur = inbox.find(c => c.conv_id === cid);
    if (!cur) { $("chat").innerHTML = '<div class="blank"><b>Chat not found</b>You may have left this chat.</div>'; dm.classList.add("chatting"); return; }
    dm.classList.add("chatting");
    document.querySelectorAll(".conv").forEach(a => a.classList.toggle("on", +a.dataset.c === cid));
    $("chat").innerHTML = '<div class="ph"><a class="ib back" href="messages.html" aria-label="Back">←</a>' + avatar(cur) +
      '<div class="t"><b>' + esc(chatName(cur)) + "</b><small>" + (cur.is_group ? cur.people.length + 1 + " people" : '<a href="profile.html?u=' + esc(cur.people[0] || "") + '" style="color:inherit">View profile</a>') + "</small></div>" +
      '<button class="ib" id="info-btn" aria-label="Chat details">ⓘ</button></div>' +
      '<div class="thread" id="thread"><div class="blank">Loading…</div></div>' +
      '<div class="composer"><textarea id="txt" rows="1" maxlength="1000" placeholder="Message…"></textarea><button class="send" id="send" disabled>Send</button></div>';
    $("chat").querySelector(".back").onclick = e => { e.preventDefault(); history.pushState(null, "", "messages.html"); closeChat(); };
    $("info-btn").onclick = showInfo;
    const ta = $("txt"), btn = $("send");
    ta.oninput = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 120) + "px"; btn.disabled = !ta.value.trim(); };
    ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width:761px)").matches) { e.preventDefault(); send(); } };
    btn.onclick = send;
    msgs = []; lastId = 0;
    const { data } = await sb.rpc("chat_messages", { cid, after_id: null, before_id: null, lim: 50 });
    msgs = data || []; lastId = msgs.length ? msgs[msgs.length - 1].id : 0; firstId = msgs.length === 50 ? msgs[0].id : null;
    paint(true);
    await sb.rpc("mark_read", { cid }); if (window.SD_refreshUnread) SD_refreshUnread();
    const row = inbox.find(c => c.conv_id === cid); if (row) row.unread = 0;
    document.querySelectorAll('.conv[data-c="' + cid + '"]').forEach(a => { a.classList.remove("unread"); const d = a.querySelector(".dot"); if (d) d.remove(); });
    // live updates, with a slow poll as a backup
    if (chan) sb.removeChannel(chan);
    chan = sb.channel("chat-" + cid).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "conv_id=eq." + cid }, fetchNew).subscribe();
    clearInterval(poll); poll = setInterval(fetchNew, 6000);
    if (!window.matchMedia("(max-width:760px)").matches) ta.focus();
  }
  function closeChat() {
    cur = null; dm.classList.remove("chatting");
    if (chan) { sb.removeChannel(chan); chan = null; } clearInterval(poll);
    document.querySelectorAll(".conv").forEach(a => a.classList.remove("on"));
    loadInbox();
  }
  window.addEventListener("popstate", () => { const c = new URLSearchParams(location.search).get("c"); if (c) openChat(+c, false); else closeChat(); });

  async function send() {
    const ta = $("txt"), btn = $("send"), body = ta.value.trim();
    if (!body) return;
    btn.disabled = true;
    const { error } = await sb.from("messages").insert({ conv_id: cur.conv_id, user_id: me.id, body });
    if (error) { btn.disabled = false; return SD.toast(/row-level security/i.test(error.message) ? "You can't message this person." : error.message); }
    ta.value = ""; ta.style.height = "auto";
    await fetchNew(); paint(true);
    loadInbox();
  }

  // message options: unsend mine, report theirs
  document.addEventListener("click", async e => {
    const o = e.target.closest("[data-opts]");
    document.querySelectorAll(".menu").forEach(m => m.remove());
    if (!o) return;
    const el = o.closest(".m"), id = +el.dataset.id, mine = el.classList.contains("mine");
    const m = document.createElement("div"); m.className = "menu";
    const r = o.getBoundingClientRect();
    m.style.top = Math.min(r.bottom + 4, innerHeight - 110) + "px"; m.style.left = Math.max(8, Math.min(r.left - 120, innerWidth - 170)) + "px";
    const msg = msgs.find(x => x.id === id);
    m.innerHTML = (msg && msg.body ? '<button data-do="copy">Copy text</button>' : "") + (mine ? '<button data-do="unsend">Unsend</button>' : '<button data-do="report">⚑ Report</button>');
    document.body.appendChild(m);
    m.onclick = async ev => {
      const what = ev.target.dataset.do; m.remove();
      if (what === "copy") { try { await navigator.clipboard.writeText(msg.body); SD.toast("Copied"); } catch (x) {} }
      if (what === "unsend") { const { error } = await sb.from("messages").delete().eq("id", id); if (!error) { msgs = msgs.filter(x => x.id !== id); paint(false); loadInbox(); } }
      if (what === "report") { const { error } = await sb.rpc("report_message", { mid: id }); SD.toast(error ? "Couldn't send report." : "Reported. Our team will review it."); }
    };
    e.stopPropagation();
  });

  // ---------- chat details ----------
  async function showInfo() {
    const { data: rows } = await sb.from("conversation_members").select("user_id").eq("conv_id", cur.conv_id);
    const ids = (rows || []).map(r => r.user_id);
    const { data: ps } = ids.length ? await sb.from("profiles").select("user_id,username").in("user_id", ids) : { data: [] };
    const other = !cur.is_group ? (ps || []).find(p => p.user_id !== me.id) : null;
    let blocked = false;
    if (other) { const b = await sb.from("blocks").select("blocked").eq("blocked", other.user_id).maybeSingle(); blocked = !!b.data; }
    $("info-body").innerHTML = "<h2>" + (cur.is_group ? "Group chat" : "Chat details") + "</h2>" +
      (cur.is_group ? '<input id="i-title" maxlength="50" placeholder="Name this chat" value="' + esc(cur.title || "") + '" style="margin-bottom:8px">' : "") +
      (ps || []).map(p => '<div class="mrow"><span class="avatar sm" style="background:' + color(p.username) + '">' + esc(p.username[0].toUpperCase()) + "</span><b>@" + esc(p.username) + (p.user_id === me.id ? " (you)" : "") + '</b><a class="btn" href="profile.html?u=' + esc(p.username) + '">Profile</a></div>').join("") +
      '<div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">' +
      (cur.is_group ? '<button class="btn" id="i-add">＋ Add people</button><button class="btn" id="i-save">Save name</button>' : "") +
      (other ? '<button class="btn" id="i-block">' + (blocked ? "Unblock @" : "Block @") + esc(other.username) + "</button>" : "") +
      '<button class="btn" id="i-leave" style="color:#b91c1c">' + (cur.is_group ? "Leave group chat" : "Delete chat") + '</button><button class="btn" data-close>Close</button></div>';
    $("info").hidden = false;
    $("info-body").querySelector("[data-close]").onclick = () => $("info").hidden = true;
    if ($("i-save")) $("i-save").onclick = async () => { await sb.from("conversations").update({ title: $("i-title").value.trim() || null }).eq("id", cur.conv_id); $("info").hidden = true; await loadInbox(); openChat(cur.conv_id, false); };
    if ($("i-add")) $("i-add").onclick = () => { $("info").hidden = true; openNew(cur.conv_id); };
    if ($("i-block")) $("i-block").onclick = async () => {
      if (blocked) await sb.from("blocks").delete().eq("blocked", other.user_id);
      else { if (!confirm("Block @" + other.username + "? They won't be able to message you.")) return; await sb.from("blocks").insert({ blocker: me.id, blocked: other.user_id }); }
      $("info").hidden = true; SD.toast(blocked ? "Unblocked" : "Blocked");
    };
    $("i-leave").onclick = async () => {
      if (!confirm(cur.is_group ? "Leave this group chat?" : "Delete this chat from your inbox?")) return;
      await sb.from("conversation_members").delete().eq("conv_id", cur.conv_id).eq("user_id", me.id);
      $("info").hidden = true; history.pushState(null, "", "messages.html"); closeChat();
    };
  }
  $("info").addEventListener("click", e => { if (e.target === $("info")) $("info").hidden = true; });

  // ---------- new chat / add people ----------
  let picked = [], addTo = null;
  function openNew(convId) {
    addTo = convId || null; picked = [];
    if (params.get("to") && !convId) picked = [params.get("to").toLowerCase()];
    $("new-title").textContent = addTo ? "Add people" : "New message";
    $("n-q").value = ""; $("n-res").innerHTML = ""; $("n-msg").textContent = ""; $("n-name").value = "";
    renderPicked(); $("new").hidden = false; $("n-q").focus();
  }
  function renderPicked() {
    $("n-chips").innerHTML = picked.map(u => '<button class="chip" data-u="' + esc(u) + '">@' + esc(u) + " ×</button>").join("");
    $("n-name").hidden = addTo || picked.length < 2;
    $("n-go").disabled = !picked.length;
    $("n-go").textContent = addTo ? "Add" : picked.length > 1 ? "Start group chat" : "Chat";
  }
  $("n-chips").onclick = e => { const b = e.target.closest("[data-u]"); if (b) { picked = picked.filter(u => u !== b.dataset.u); renderPicked(); } };
  let t;
  $("n-q").oninput = () => {
    clearTimeout(t);
    const q = $("n-q").value.trim().replace(/^@/, "").toLowerCase();
    if (q.length < 2) { $("n-res").innerHTML = ""; return; }
    t = setTimeout(async () => {
      const { data } = await sb.from("profiles").select("username").ilike("username", q.replace(/[%_\\]/g, "\\$&") + "%").neq("user_id", me.id).limit(8);
      $("n-res").innerHTML = (data || []).map(p => '<div class="pick" data-p="' + esc(p.username) + '"><span class="avatar sm" style="background:' + color(p.username) + '">' + esc(p.username[0].toUpperCase()) + "</span><b>@" + esc(p.username) + "</b>" + (picked.includes(p.username) ? "✓" : "") + "</div>").join("") || '<div class="note">No one found.</div>';
    }, 200);
  };
  $("n-res").onclick = e => {
    const p = e.target.closest("[data-p]"); if (!p) return;
    const u = p.dataset.p; picked = picked.includes(u) ? picked.filter(x => x !== u) : picked.concat(u).slice(0, 20);
    renderPicked(); $("n-q").value = ""; $("n-res").innerHTML = ""; $("n-q").focus();
  };
  $("n-go").onclick = async () => {
    $("n-go").disabled = true; $("n-msg").textContent = "";
    if (addTo) {
      const { error } = await sb.rpc("add_to_chat", { cid: addTo, usernames: picked });
      if (error) { $("n-msg").className = "msg err"; $("n-msg").textContent = error.message; $("n-go").disabled = false; return; }
      $("new").hidden = true; await loadInbox(); return openChat(addTo, false);
    }
    const { data, error } = await sb.rpc("start_chat", { usernames: picked, chat_title: $("n-name").value.trim() || null });
    if (error) { $("n-msg").className = "msg err"; $("n-msg").textContent = error.message; $("n-go").disabled = false; return; }
    $("new").hidden = true; await loadInbox(); openChat(data, true);
  };
  document.querySelectorAll("#new [data-close]").forEach(b => b.onclick = () => $("new").hidden = true);
  $("new").addEventListener("click", e => { if (e.target === $("new")) $("new").hidden = true; });
  $("new-btn").onclick = () => openNew();
  $("new-btn2").onclick = () => openNew();

  (async () => {
    const who = await SD.me();
    if (!who) {
      dm.innerHTML = '<section class="pane" style="grid-column:1/-1"><div class="blank"><div class="big">💬</div><b>Messages</b>Sign in to chat with friends, start group chats and share clips.<br><br><a class="btn red" href="profile.html?next=messages.html">Sign in</a></div></section>';
      return;
    }
    me = who.user; myName = who.name;
    await loadInbox();
    const c = params.get("c");
    if (c) openChat(+c, false);
    else if (params.get("to")) openNew();
    setInterval(() => { if (!cur || window.matchMedia("(min-width:761px)").matches) loadInbox(); }, 20000);
  })();
})();
