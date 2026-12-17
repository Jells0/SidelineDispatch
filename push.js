// Sideline Dispatch alerts: score alerts + replies/messages, on the web (incl. home-screen app) and in the store app.
(function () {
  const FN = "https://pjreellfibsvcnksstnr.supabase.co/functions/v1/push";
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const webOk = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
  const DEFAULT = { final: true, start: false, social: true };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function prefs() { try { return Object.assign({}, DEFAULT, JSON.parse(ls.get("sd_push_prefs") || "{}")); } catch (e) { return Object.assign({}, DEFAULT); } }
  function leagues() { const l = window.SD_sports && SD_sports.leagues(); return l ? [...l] : null; }
  function sportsLabel() {
    const p = window.SD_sports && SD_sports.picks();
    if (!p) return "All sports";
    const names = SD_sports.list.filter(x => p.includes(x[0])).map(x => x[1]);
    return names.length > 3 ? names.slice(0, 3).join(", ") + " +" + (names.length - 3) : names.join(", ");
  }
  function support() {
    if (native) return "ok";
    if (!webOk) return ios ? (standalone ? "old-ios" : "ios-browser") : "none";
    if (ios && !standalone) return "ios-browser";
    return "ok";
  }
  const b64ToBytes = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };

  async function client() {
    if (window.SD_ensureClient) return await SD_ensureClient();
    return window.SD_sb || null;
  }
  async function rpc(name, args) {
    const c = await client(); if (!c) throw new Error("Couldn't connect. Try again.");
    const { error } = await c.rpc(name, args); if (error) throw new Error(error.message);
  }

  // ---- get this device's push address ----
  async function subscribeWeb() {
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") throw new Error("denied");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = await fetch(FN).then(r => r.json());
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
    }
    return { kind: "web", token: sub.endpoint, sub: sub.toJSON() };
  }
  function subscribeNative() {
    const P = cap.Plugins.PushNotifications;
    return new Promise(async (ok, bad) => {
      try {
        let p = await P.checkPermissions();
        if (p.receive === "prompt" || p.receive === "prompt-with-rationale") p = await P.requestPermissions();
        if (p.receive !== "granted") return bad(new Error("denied"));
        const done = [];
        done.push(await P.addListener("registration", t => { done.forEach(h => h.remove && h.remove()); ok({ kind: cap.getPlatform() === "ios" ? "apns" : "fcm", token: t.value, sub: null }); }));
        done.push(await P.addListener("registrationError", e => { done.forEach(h => h.remove && h.remove()); bad(new Error(e && e.error || "registration failed")); }));
        await P.register();
      } catch (e) { bad(e); }
    });
  }

  async function save(p) {
    const s = native ? await subscribeNative() : await subscribeWeb();
    await rpc("save_push_sub", { p_kind: s.kind, p_token: s.token, p_sub: s.sub, p_leagues: leagues(), p_prefs: p });
    ls.set("sd_push_token", s.token); ls.set("sd_push_prefs", JSON.stringify(p)); ls.set("sd_push_user", (window.SD_user || "") + "|" + Date.now());
    return s.token;
  }
  async function turnOff() {
    const t = ls.get("sd_push_token");
    if (t) await rpc("remove_push_sub", { p_token: t }).catch(() => {});
    if (!native && webOk) { try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {} }
    ls.set("sd_push_token", null);
  }
  async function test(token) {
    const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test", token }) }).then(r => r.json()).catch(() => ({}));
    return r.result === "sent";
  }

  // keep the server in step: new sports picks, or signed in since alerts were turned on
  async function sync() {
    const t = ls.get("sd_push_token"); if (!t) return;
    try { if (!window.SD_user) await rpc("forget_push_user", { p_token: t }); await save(prefs()); } catch (e) {}
  }
  window.addEventListener("sd-sports", () => { if (ls.get("sd_push_token")) sync(); });

  // ---- the Alerts sheet ----
  function css() {
    if (document.getElementById("al-css")) return;
    const s = document.createElement("style"); s.id = "al-css";
    s.textContent = ".al-rows{display:flex;flex-direction:column;margin:10px 0 6px}.al-row{display:flex;align-items:center;gap:12px;padding:12px 2px;border-bottom:1px solid #eef2f7;font-weight:600;cursor:pointer}" +
      ".al-row input{width:20px;height:20px;accent-color:#d7263d}.al-row small{display:block;font-weight:500;color:#64748b;font-size:13px}.al-sports{display:flex;align-items:center;gap:8px;margin:6px 0 4px;color:#334155}" +
      ".al-sports button{margin-left:auto;background:none;border:0;color:#d7263d;font:inherit;font-weight:700;cursor:pointer}.al-help{background:#f4f6f9;border-radius:12px;padding:12px 14px;margin:10px 0;line-height:1.45}" +
      ".al-foot{display:flex;gap:10px;align-items:center;margin-top:12px}.al-foot .sp-note{flex:1}.al-off{background:none;border:1px solid #cbd5e1;border-radius:999px;padding:10px 16px;font:inherit;font-weight:700;cursor:pointer}";
    document.head.appendChild(s);
  }
  function open() {
    css();
    document.querySelectorAll(".sp-wrap").forEach(x => x.remove());
    const on = !!ls.get("sd_push_token"), p = prefs(), sup = support(), signedIn = !!window.SD_user;
    const w = document.createElement("div"); w.className = "sp-wrap";
    let inner = '<div class="sp-head"><b>🔔 Alerts</b><button type="button" class="sp-x" aria-label="Close">×</button></div>';
    if (sup === "ios-browser") {
      inner += '<div class="al-help"><b>On iPhone, alerts work in the app.</b><br>Tap Share <span aria-hidden="true">⬆︎</span> then <b>Add to Home Screen</b>, open <b>Sideline</b> from your home screen, and turn alerts on there. <a href="/app.html">How to install</a></div>';
    } else if (sup !== "ok") {
      inner += '<div class="al-help">' + (sup === "old-ios" ? "Alerts need iOS 16.4 or newer. Update your iPhone in Settings > General > Software Update." : "This browser can't show alerts. Try Chrome, Edge, Firefox or Safari, or install the app.") + "</div>";
    } else {
      inner += '<p class="sp-sub">' + (on ? "Alerts are on for this device. Choose what you get:" : "Get a notification on this device when:") + "</p>" +
        '<div class="al-rows">' +
        '<label class="al-row"><input type="checkbox" id="al-final"' + (p.final ? " checked" : "") + '><span>Final scores<small>When a game in your sports ends</small></span></label>' +
        '<label class="al-row"><input type="checkbox" id="al-start"' + (p.start ? " checked" : "") + '><span>Games starting<small>Tip-off, kickoff, first pitch</small></span></label>' +
        '<label class="al-row"><input type="checkbox" id="al-social"' + (p.social ? " checked" : "") + '><span>Replies, comments &amp; messages<small>' + (signedIn ? "For @" + esc(window.SD_user) : '<a href="/profile.html">Sign in</a> to get these') + "</small></span></label></div>" +
        '<div class="al-sports">Sports: <b>' + esc(sportsLabel()) + '</b><button type="button" id="al-sports">Change</button></div>' +
        '<div class="al-foot"><span class="sp-note" id="al-note"></span>' + (on ? '<button type="button" class="al-off" id="al-off">Turn off</button>' : "") +
        '<button type="button" class="sp-save" id="al-save">' + (on ? "Save" : "Turn on alerts") + "</button></div>";
    }
    w.innerHTML = '<div class="sp-sheet" role="dialog" aria-label="Alerts">' + inner + "</div>";
    document.body.appendChild(w);
    w.addEventListener("click", e => { if (e.target === w || e.target.closest(".sp-x")) w.remove(); });
    const $ = id => w.querySelector("#" + id), note = $("al-note");
    if (!$("al-save")) return;
    $("al-sports").onclick = () => { w.remove(); if (window.SD_sports) SD_sports.open(); };
    $("al-save").onclick = async () => {
      const np = { final: $("al-final").checked, start: $("al-start").checked, social: $("al-social").checked };
      if (!np.final && !np.start && !np.social) { note.textContent = "Pick at least one, or tap Turn off."; return; }
      const first = !ls.get("sd_push_token");
      $("al-save").disabled = true; note.textContent = first ? "Allow notifications when asked…" : "Saving…";
      try {
        const token = await save(np);
        note.textContent = first ? "Done! Sending a test…" : "Saved ✓";
        if (first) note.textContent = (await test(token)) ? "You're set. Check for a test alert." : "Alerts are on.";
        setTimeout(() => w.remove(), first ? 2600 : 900);
      } catch (e) {
        $("al-save").disabled = false;
        note.textContent = /denied/.test(e.message) ? "Notifications are blocked. Allow them for this site in your settings, then try again." : (e.message || "Something went wrong. Try again.");
      }
    };
    if ($("al-off")) $("al-off").onclick = async () => { note.textContent = "Turning off…"; await turnOff(); note.textContent = "Alerts are off."; setTimeout(() => w.remove(), 900); };
  }

  window.SD_push = { open, sync, support, isOn: () => !!ls.get("sd_push_token") };
})();
