/* Backstage: lock screen and sign-in. The desktop and its apps build on this. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  };

  // One endpoint for everything. Errors come back as { error } with a friendly message.
  async function rpc(action, payload) {
    let res;
    try {
      res = await fetch("/api/rpc", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: action, payload: payload || {} }),
      });
    } catch (e) { throw new Error("Can't reach Backstage. Check your connection."); }
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const err = new Error(data.error || "Something went wrong."); err.status = res.status;
      // the session ran out while working: back to the lock screen
      if (res.status === 401 && action.indexOf("auth.") !== 0) document.dispatchEvent(new CustomEvent("backstage:expired"));
      throw err;
    }
    return data;
  }

  // ---------- sound effects: tiny synthesised blips, off unless switched on ----------
  const SOUNDS = {
    open: [[523, 0], [784, 0.06]], close: [[659, 0], [440, 0.06]], pop: [[880, 0], [1175, 0.04]],
    bin: [[300, 0], [180, 0.07], [110, 0.14]], unlock: [[523, 0], [659, 0.09], [784, 0.18], [1047, 0.27]],
    error: [[220, 0], [175, 0.1]],
    launch: [[196, 0], [262, 0.07], [330, 0.14], [392, 0.21], [523, 0.28], [659, 0.35]], land: [[1047, 0], [784, 0.1], [1047, 0.2], [1319, 0.32]],
  };
  let audio = null;
  function soundOn() { return store.get("bs-sound") === "on"; }
  function sound(name) {
    if (!soundOn() || !SOUNDS[name]) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = audio.currentTime + 0.01;
      SOUNDS[name].forEach(function (n) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = name === "error" ? "square" : "triangle";
        o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t0 + n[1]);
        g.gain.exponentialRampToValueAtTime(0.12, t0 + n[1] + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + 0.16);
        o.connect(g); g.connect(audio.destination);
        o.start(t0 + n[1]); o.stop(t0 + n[1] + 0.18);
      });
    } catch (e) {}
  }
  function setSound(on) { store.set("bs-sound", on ? "on" : "off"); if (on) sound("pop"); }

  window.Backstage = { rpc: rpc, sound: sound, soundOn: soundOn, setSound: setSound, store: store };

  const lock = $("lock"), desk = $("desk"), padlock = $("padlock"), msg = $("msg");
  const stepEmail = $("step-email"), stepCode = $("step-code");
  const emailIn = $("email"), sendBtn = $("send"), codeBox = $("code"), resend = $("resend");
  const digits = Array.prototype.slice.call(codeBox.querySelectorAll("input"));
  let email = "", resendTimer = 0;

  function say(text, isError) { msg.textContent = text || ""; msg.classList.toggle("err", !!isError); }

  // ---------- step 1: email ----------
  async function sendCode() {
    email = emailIn.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say("That doesn't look like an email address.", true); emailIn.focus(); return; }
    sendBtn.disabled = true; say("Sending…");
    try {
      await rpc("auth.sendCode", { email: email });
      store.set("bs-email", email);
      stepEmail.hidden = true; stepCode.hidden = false;
      $("lock-sub").textContent = "Check " + email + " for a 6-digit code. It works once, for 10 minutes.";
      say(""); clearDigits(); digits[0].focus(); startResendTimer();
      padlock.classList.add("waiting");
    } catch (e) { say(e.message, true); }
    finally { sendBtn.disabled = false; }
  }
  stepEmail.addEventListener("submit", function (e) { e.preventDefault(); sendCode(); });

  function startResendTimer() {
    let left = 30; resend.disabled = true;
    clearInterval(resendTimer);
    const tick = function () {
      resend.textContent = left > 0 ? "New code in " + left + "s" : "Send a new code";
      if (left-- <= 0) { clearInterval(resendTimer); resend.disabled = false; }
    };
    tick(); resendTimer = setInterval(tick, 1000);
  }
  resend.addEventListener("click", function () { emailIn.value = email; sendCode(); });
  $("change").addEventListener("click", function () {
    stepCode.hidden = true; stepEmail.hidden = false; padlock.classList.remove("waiting");
    $("lock-sub").textContent = "Only Charles gets in. Enter your email and we'll send a 6-digit code.";
    say(""); emailIn.focus(); emailIn.select();
  });

  // ---------- step 2: six digits ----------
  function clearDigits() { digits.forEach(function (d) { d.value = ""; }); }
  function code() { return digits.map(function (d) { return d.value; }).join(""); }
  function fill(text, from) {
    const chars = String(text).replace(/\D/g, "").split("");
    let i = from;
    chars.forEach(function (c) { if (i < digits.length) digits[i++].value = c; });
    digits[Math.min(i, digits.length - 1)].focus();
    if (code().length === 6) verify();
  }
  digits.forEach(function (d, i) {
    d.addEventListener("input", function () {
      codeBox.classList.remove("shake");
      const v = d.value.replace(/\D/g, "");
      if (v.length > 1) { d.value = ""; fill(v, i); return; } // paste or autofill into one box
      d.value = v;
      if (v && i < digits.length - 1) digits[i + 1].focus();
      if (code().length === 6) verify();
    });
    d.addEventListener("keydown", function (e) {
      if (e.key === "Backspace" && !d.value && i > 0) { digits[i - 1].value = ""; digits[i - 1].focus(); e.preventDefault(); }
      if (e.key === "ArrowLeft" && i > 0) digits[i - 1].focus();
      if (e.key === "ArrowRight" && i < digits.length - 1) digits[i + 1].focus();
    });
    d.addEventListener("paste", function (e) {
      const t = (e.clipboardData || window.clipboardData).getData("text");
      if (t) { e.preventDefault(); fill(t, 0); }
    });
  });

  let verifying = false;
  async function verify() {
    if (verifying) return; verifying = true;
    digits.forEach(function (d) { d.disabled = true; }); say("Checking…");
    try {
      await rpc("auth.verifyCode", { email: email, code: code() });
      say(""); unlock();
    } catch (e) {
      say(e.message, true); sound("error");
      codeBox.classList.remove("shake"); void codeBox.offsetWidth; codeBox.classList.add("shake");
      digits.forEach(function (d) { d.disabled = false; });
      setTimeout(function () { clearDigits(); codeBox.classList.remove("shake"); digits[0].focus(); }, 450);
    } finally { verifying = false; }
  }
  stepCode.addEventListener("submit", function (e) { e.preventDefault(); if (code().length === 6) verify(); });

  // ---------- in and out ----------
  function unlock() {
    clearInterval(resendTimer);
    padlock.classList.remove("waiting"); padlock.classList.add("unlocked"); sound("unlock");
    setTimeout(showDesk, 750);
  }
  function showDesk() {
    lock.hidden = true; desk.hidden = false;
    try { if (localStorage.getItem("ct-me") === null) localStorage.setItem("ct-me", "1"); } catch (e) { /* storage blocked */ } // don't count Charles's own visits
    document.dispatchEvent(new CustomEvent("backstage:open"));
  }
  function showLock() {
    document.dispatchEvent(new CustomEvent("backstage:close"));
    desk.hidden = true; lock.hidden = false;
    padlock.classList.remove("unlocked", "waiting");
    stepCode.hidden = true; stepEmail.hidden = false;
    emailIn.value = store.get("bs-email") || "";
    (emailIn.value ? sendBtn : emailIn).focus();
  }
  $("signout").addEventListener("click", async function () {
    try { await rpc("auth.signOut"); } catch (e) {}
    showLock(); say("Signed out. See you soon.");
  });
  document.addEventListener("backstage:expired", function () {
    if (desk.hidden) return;
    showLock(); say("Your session ended. Sign in again to carry on.", true);
  });

  rpc("auth.me").then(function (r) { r.signedIn ? showDesk() : showLock(); }).catch(function (e) { showLock(); say(e.message, true); });
})();
