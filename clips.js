(function () {
  const CFG = window.SITE_CONFIG;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LG = Object.fromEntries(CFG.leagues.map(l => [l.id, l.name]));
  const MAX_MB = 50, MAX_SECONDS = 90, AD_EVERY = 6;

  // nav: same league tabs as the homepage, plus Clips (active)
  $("tabs").innerHTML = '<a href="./">Top Stories</a>' +
    CFG.leagues.map(l => '<a href="./#' + l.id + '">' + esc(l.name) + "</a>").join("") +
    '<a href="clips.html" class="active">▶ Clips</a>';

  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) {
    $("feed").innerHTML = '<section class="reel"><div class="reel-empty"><h2>Clips are coming soon</h2><p>Fan highlights from the stands will show up here.</p></div></section>';
    $("post-btn").hidden = true;
    return;
  }

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
  let user = null, muted = true;

  // ---------- feed ----------
  const publicUrl = path => sb.storage.from("clips").getPublicUrl(path).data.publicUrl;

  function reelHTML(c) {
    return '<section class="reel"><div class="reel-inner">' +
      '<video data-src="' + esc(publicUrl(c.path)) + '" playsinline loop muted preload="none"></video>' +
      '<div class="info"><div class="who">@' + esc(c.author) +
      (c.league && LG[c.league] ? ' <span class="badge">' + esc(LG[c.league]) + "</span>" : "") + "</div>" +
      (c.caption ? '<div class="cap">' + esc(c.caption) + "</div>" : "") + "</div>" +
      '<div class="side">' +
      '<button class="icon-btn" data-sound title="Sound">' + (muted ? "🔇" : "🔊") + "</button>" +
      '<button class="icon-btn" data-report="' + esc(c.id) + '" title="Report this clip">⚑</button>' +
      "</div></div></section>";
  }
  const adReel = () => '<section class="reel reel-ad"><div class="reel-inner"><div class="ad-slot" data-ad-slot="infeed"></div></div></section>';

  async function loadFeed() {
    const { data, error } = await sb.from("clips")
      .select("id,path,caption,league,author,created_at")
      .eq("status", "approved").order("created_at", { ascending: false }).limit(60);
    if (error || !data || !data.length) {
      $("feed").innerHTML = '<section class="reel"><div class="reel-empty"><h2>No clips yet</h2><p>Be the first. Tap <b>+ Post a clip</b> to share something you filmed at a game.</p></div></section>';
      return;
    }
    const out = [];
    data.forEach((c, i) => { out.push(reelHTML(c)); if ((i + 1) % AD_EVERY === 0) out.push(adReel()); });
    $("feed").innerHTML = out.join("");
    fillAds();
    watchVideos();
  }

  function watchVideos() {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        const v = e.target;
        if (e.isIntersecting) {
          if (!v.src) v.src = v.dataset.src;
          v.muted = muted;
          v.play().then(() => v.parentElement.classList.remove("paused")).catch(() => {});
        } else {
          v.pause();
        }
      });
    }, { root: $("feed"), threshold: 0.6 });
    document.querySelectorAll(".reel video").forEach(v => io.observe(v));
  }

  $("feed").addEventListener("click", async e => {
    const t = e.target;
    if (t.matches("video")) {
      if (t.paused) { t.play(); t.parentElement.classList.remove("paused"); }
      else { t.pause(); t.parentElement.classList.add("paused"); }
    } else if (t.closest("[data-sound]")) {
      muted = !muted;
      document.querySelectorAll(".reel video").forEach(v => v.muted = muted);
      document.querySelectorAll("[data-sound]").forEach(b => b.textContent = muted ? "🔇" : "🔊");
    } else if (t.closest("[data-report]")) {
      const b = t.closest("[data-report]");
      if (b.classList.contains("done")) return;
      b.classList.add("done");
      b.innerHTML = "<small>Sent</small>";
      await sb.from("reports").insert({ clip_id: b.dataset.report });
    }
  });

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

  function setUser(u) {
    user = u;
    $("who").textContent = u ? "Signed in as @" + (u.user_metadata?.username || "fan") : "";
  }
  sb.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
  sb.auth.onAuthStateChange((_e, session) => setUser(session?.user || null));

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
      author: user.user_metadata?.username || "fan"
    });
    if (ins.error) return fail("Couldn't save your clip: " + ins.error.message);
    $("up-form").reset();
    btn.disabled = false;
    msg.className = "msg ok";
    msg.textContent = "Submitted! Your clip will appear once it's approved.";
  };

  loadFeed();
})();
