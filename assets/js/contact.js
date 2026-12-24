/* About page: the contact form. Without JavaScript it posts to /api/contact
   and lands on /message-sent; with it, it sends through /api/rpc without a reload. */
(function () {
  "use strict";
  const form = document.getElementById("message");
  if (!form || !window.fetch) return;
  // the Netlify copy has no server: there the plain form post is passed on to the main site
  if (/netlify\.app$/.test(location.hostname)) return;
  form.noValidate = true;
  const msg = form.querySelector(".cf-msg"), text = form.elements.message, count = form.querySelector(".cf-count");
  let started = 0, sending = false;
  form.addEventListener("focusin", function () { if (!started) started = Date.now(); });
  function counter() { const n = text.value.length; count.textContent = n > 2400 ? n + "/3000" : ""; }
  text.addEventListener("input", counter);
  form.addEventListener("input", function () { if (!sending) msg.textContent = ""; });

  function problem() {
    const f = form.elements;
    if (!f.name.value.trim()) return [f.name, "Add your name."];
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.email.value.trim())) return [f.email, "Check your email address: that's where the reply goes."];
    if (f.message.value.trim().length < 10) return [f.message, "Write a little more, so I know how to help."];
    return null;
  }
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (sending) return;
    const p = problem();
    if (p) { msg.textContent = p[1]; p[0].focus(); return; }
    sending = true; form.classList.add("sending"); msg.textContent = "Sending…";
    const f = form.elements;
    try {
      const res = await fetch("/api/rpc", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mail.send", payload: {
          name: f.name.value, email: f.email.value, topic: f.topic.value, message: f.message.value,
          website: f.website.value, elapsed: started ? Date.now() - started : 0,
        } }),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || "That didn't send. Please try again, or email me.");
      const done = document.getElementById("message-sent");
      done.querySelector(".cf-first").textContent = data.firstName ? " " + data.firstName : "";
      form.hidden = true; done.hidden = false; done.focus();
      document.dispatchEvent(new CustomEvent("ct:goal", { detail: { g: "message", to: f.topic.value.replace(/[^\w.\-/]/g, "").slice(0, 40) } }));
    } catch (err) {
      msg.textContent = err.message === "Failed to fetch" ? "Couldn't reach the server. Check your connection, or email me." : err.message;
    }
    sending = false; form.classList.remove("sending");
  });
})();
