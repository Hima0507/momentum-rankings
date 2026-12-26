// Login. The published data files are encrypted (AES-256-GCM) with a key derived
// from the owner's ID and password, so only those credentials can read them.
// The device keeps the derived key, never the password, until "Log out".
(() => {
  "use strict";
  const LOCKED = true;   // prepare_site.py sets this to true in the published copy
  const ROUNDS = 600000, KEY = "mr-login";
  const $ = id => document.getElementById(id), text = s => new TextEncoder().encode(s);
  let open, key;
  const ready = new Promise(r => { open = r; });

  async function json(path, opt) {
    const r = await fetch("data/" + (LOCKED ? path.replace(".json", ".bin") : path), opt);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    if (!LOCKED) return r.json();
    const b = new Uint8Array(await r.arrayBuffer());
    const zip = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, key, b.subarray(12));
    return new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }

  async function derive(id, pass) {
    const salt = await crypto.subtle.digest("SHA-256", text("momentum-rankings|" + id.trim().toLowerCase()));
    const base = await crypto.subtle.importKey("raw", text(pass.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, base, 256));
  }
  const useKey = async raw => { key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); };

  function saved() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && { id: s.id, raw: Uint8Array.from(atob(s.k), c => c.charCodeAt(0)) };
    } catch { return null; }
  }
  function forget() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
  function form(msg) { $("gate").hidden = false; $("app").hidden = true; $("gmsg").textContent = msg || ""; }
  function enter(id) {
    $("who").textContent = `Logged in as ${id}`;
    $("gate").hidden = true; $("app").hidden = false; open();
  }
  // "ok", "wrong" (credentials do not open the data) or "offline"
  async function test() {
    try { await json("index.json", { cache: "no-cache" }); return "ok"; } catch (e) { return e.name === "OperationError" ? "wrong" : "offline"; }
  }

  $("gform").onsubmit = async e => {
    e.preventDefault();
    const id = $("gid").value.trim(), b = $("gbtn");
    b.disabled = true; b.textContent = "Checking…"; $("gmsg").textContent = "";
    try {
      const raw = await derive(id, $("gpass").value);
      await useKey(raw);
      const r = await test();
      if (r === "ok") {
        try { localStorage.setItem(KEY, JSON.stringify({ id, k: btoa(String.fromCharCode(...raw)) })); } catch { /* private mode */ }
        $("gpass").value = ""; enter(id);
      } else $("gmsg").textContent = r === "wrong" ? "The ID or password is not correct." : "Could not connect. Check your internet and try again.";
    } catch { $("gmsg").textContent = "This browser is too old for the login. Update it and try again."; }
    b.disabled = false; b.textContent = "Log in";
  };
  $("signout").onclick = () => { forget(); location.reload(); };

  window.Gate = { json, ready };
  (async () => {
    if (!LOCKED) { $("account").hidden = true; return enter("local copy"); }
    try { localStorage.removeItem("mr-user"); } catch { /* old login */ }
    const s = saved();
    if (!s) return form();
    try { await useKey(s.raw); } catch { forget(); return form(); }
    // Offline still enters: the page then shows its own connection message.
    if (await test() === "wrong") { forget(); return form("The login has changed. Log in again."); }
    enter(s.id);
  })();
})();
