// Passcode for a static site. Pages and data are AES-256-GCM files; the key comes from the passcode
// (PBKDF2). Nothing here can open them without it. build.mjs fills in the salt and iteration count.
window.BMLock = (() => {
  const SALT = "QGdocwylvJPkBljHqG26xw==", ITER = 600000, SLOT = "bm-lock";
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), to64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const load = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  async function open(key, file) {
    const r = await fetch(file, { cache: "no-cache" });   // always check for a newer version
    if (!r.ok) throw new Error(file + " " + r.status);
    const b = new Uint8Array(await r.arrayBuffer());
    const zipped = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, key, b.slice(12));
    return new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  const good = async key => { try { return await open(key, "locked/check.bin") === "ok"; } catch (e) { if (e.name === "OperationError") return false; throw e; } };
  const forget = () => { for (const s of [sessionStorage, localStorage]) s.removeItem(SLOT); };
  async function saved() {
    const raw = sessionStorage.getItem(SLOT) || localStorage.getItem(SLOT); if (!raw) return null;
    const key = await load(un64(raw)); if (await good(key)) return key;
    forget(); return null;                    // the passcode was changed
  }
  async function unlock(pass, keep) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass.normalize("NFKC").trim()), "PBKDF2", false, ["deriveBits"]);
    const raw = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: un64(SALT), iterations: ITER }, base, 256);
    if (!await good(await load(raw))) return false;
    (keep ? localStorage : sessionStorage).setItem(SLOT, to64(raw)); return true;
  }
  // a locked page: draw it if unlocked, otherwise go to the front page
  async function page(name) {
    const back = "./" + (name === "network" ? "?to=network" + (location.search ? "&" + location.search.slice(1) : "") : "") + location.hash;
    let key = null; try { key = await saved(); } catch (e) { document.body.textContent = "Could not load this page. Try reloading."; return; }
    if (!key) { location.replace(back); return; }
    const html = await open(key, `locked/${name}.bin`);
    window.BM_HOOD = async id => JSON.parse(await open(key, `locked/hood/${id}.bin`));
    document.open(); document.write(html); document.close();
  }
  return { saved, unlock, page };
})();
