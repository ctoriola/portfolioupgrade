/* /kind-words: the form a client fills in from their private invite link.
   The link's token is read from ?t= and sent with each request; the server
   checks it. Photos are cropped square and shrunk here before sending. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let t = params.get("t") || "";
  // keep the token out of the address bar (and so out of screenshots and history),
  // but remember it for this tab so a refresh doesn't lose the form
  try { if (t) sessionStorage.setItem("kw-t", t); else t = sessionStorage.getItem("kw-t") || ""; } catch (e) {}
  if (params.get("t") && history.replaceState) history.replaceState(null, "", location.pathname);

  let quoteMax = 600, photo = null, opened = 0;

  async function rpc(action, payload) {
    let res;
    try {
      res = await fetch("/api/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: action, payload: payload }) });
    } catch (e) { throw new Error("Couldn't reach the server. Check your connection and try again."); }
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }
  function show(id) {
    ["kw-loading", "kw-error", "kw-form", "kw-thanks"].forEach(function (x) { $(x).hidden = x !== id; });
    window.scrollTo(0, 0);
  }
  function fail(text) { $("kw-error-text").textContent = text; show("kw-error"); }

  const quote = $("kw-quote"), name = $("kw-name"), role = $("kw-role"), company = $("kw-company");
  function preview() {
    const n = quote.value.length;
    $("kw-count").textContent = n + "/" + quoteMax;
    $("kw-count").classList.toggle("over", n > quoteMax);
    $("kw-p-quote").textContent = quote.value.trim() || "Your words will show here.";
    const showName = $("kw-show").checked;
    const who = [role.value.trim(), company.value.trim()].filter(Boolean).join(", ");
    $("kw-p-name").textContent = showName && name.value.trim() ? name.value.trim() : who ? "A client" : "A happy client";
    $("kw-p-who").textContent = who;
    const p = $("kw-p-photo"); p.innerHTML = "";
    p.hidden = !(photo && showName);
    if (photo && showName) { const img = document.createElement("img"); img.src = photo.url; img.alt = ""; p.appendChild(img); }
  }
  [quote, name, role, company, $("kw-show")].forEach(function (el) { el.addEventListener("input", preview); el.addEventListener("change", preview); });

  // ---- photo: centre-square crop, 240 px, WebP (or JPEG where the browser can't make WebP)
  const toBlob = (c, type, q) => new Promise(function (r) { c.toBlob(r, type, q); });
  const toBase64 = (blob) => new Promise(function (r, j) { const f = new FileReader(); f.onload = function () { r(String(f.result).split(",")[1]); }; f.onerror = j; f.readAsDataURL(blob); });
  async function shrink(file) {
    if (!/^image\//.test(file.type)) throw new Error("That isn't a photo.");
    if (file.size > 20e6) throw new Error("That photo is over 20 MB. Try a smaller one.");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url;
      try { await img.decode(); } catch (e) { throw new Error("Couldn't open that photo. Try a JPG or PNG."); }
      const side = Math.min(img.naturalWidth, img.naturalHeight), S = Math.min(240, side);
      const c = document.createElement("canvas"); c.width = S; c.height = S;
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
      g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
      let blob = await toBlob(c, "image/webp", 0.85);
      if (!blob || blob.type !== "image/webp") blob = await toBlob(c, "image/jpeg", 0.85);
      return { url: URL.createObjectURL(blob), base64: await toBase64(blob) };
    } finally { URL.revokeObjectURL(url); }
  }
  const input = $("kw-photo");
  input.addEventListener("change", async function () {
    const f = input.files[0]; input.value = "";
    if (!f) return;
    try {
      photo = await shrink(f);
      const a = $("kw-avatar"); a.innerHTML = ""; const img = document.createElement("img"); img.src = photo.url; img.alt = ""; a.appendChild(img);
      a.classList.add("has-photo"); $("kw-photo-remove").hidden = false;
      document.querySelector(".kw-photo-btn").lastChild.textContent = "Change photo";
    } catch (e) { $("kw-msg").textContent = e.message; }
    preview();
  });
  $("kw-photo-remove").addEventListener("click", function () {
    photo = null; const a = $("kw-avatar"); a.innerHTML = ""; a.classList.remove("has-photo");
    $("kw-photo-remove").hidden = true; document.querySelector(".kw-photo-btn").lastChild.textContent = "Add a photo";
    preview();
  });

  // ---- send
  let sending = false;
  $("kw-form").addEventListener("input", function () { if (!sending) $("kw-msg").textContent = ""; });
  $("kw-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (sending) return;
    const msg = $("kw-msg");
    const problem = quote.value.trim().length < 12 ? [quote, "Write a sentence or two first."]
      : quote.value.length > quoteMax ? [quote, "Keep it under " + quoteMax + " characters. Short reads best."]
      : !name.value.trim() ? [name, "Add your name. You can choose not to show it."]
      : !$("kw-consent").checked ? [$("kw-consent"), "Tick the box to say Charles can show this on his site."] : null;
    if (problem) { msg.textContent = problem[1]; problem[0].focus(); return; }
    sending = true; $("kw-submit").disabled = true; msg.textContent = "Sending…";
    try {
      const out = await rpc("kind.submit", {
        t: t, quote: quote.value, name: name.value, role: role.value, company: company.value,
        showName: $("kw-show").checked, consent: $("kw-consent").checked, website: $("kw-website").value,
        elapsed: Date.now() - opened, photo: photo ? { base64: photo.base64 } : null,
      });
      $("kw-thanks-title").textContent = "Thank you" + (out.firstName ? ", " + out.firstName : "") + "!";
      show("kw-thanks");
    } catch (err) {
      msg.textContent = err.message;
      sending = false; $("kw-submit").disabled = false;
    }
  });

  // ---- open the link
  (async function () {
    if (!t) return fail("It's missing the private part. Open the full link Charles sent you, or ask him for a new one.");
    try {
      const inv = await rpc("kind.open", { t: t });
      quoteMax = inv.quoteMax || quoteMax;
      quote.maxLength = quoteMax + 200; // let people paste and then trim
      name.value = inv.name || ""; company.value = inv.company || "";
      const first = (inv.name || "").split(" ")[0];
      $("kw-hello").textContent = first ? "Hi " + first + ", thanks for doing this." : "Thanks for doing this.";
      opened = Date.now();
      show("kw-form"); preview();
    } catch (e) { fail(e.message); }
  })();
})();
