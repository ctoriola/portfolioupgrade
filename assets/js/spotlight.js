/* The Spotlight on the home page: what Charles is building right now.
   The section is plain HTML (written by Backstage's Launchpad); this makes
   it feel alive: relative commit times, a day count, the reveal, and a pulse
   that fetches the latest commits from the server (cached there for 10 min). */
(function () {
  "use strict";
  const root = document.querySelector(".spot");
  if (!root) return;
  const preview = document.body.classList.contains("spot-preview");

  function ago(iso) {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (!(s >= 0)) return null;
    if (s < 90) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + "d ago";
    return null; // older: keep the date
  }
  function times() {
    root.querySelectorAll(".spot-log time").forEach(function (t) { const a = ago(t.getAttribute("datetime")); if (a) t.textContent = a; });
  }
  function dayCount() {
    const li = root.querySelector("[data-day]");
    if (!li) return;
    const n = Math.floor((Date.now() - Date.parse(li.getAttribute("data-day") + "T00:00:00+01:00")) / 864e5) + 1;
    if (n >= 1) { li.title = li.textContent; li.textContent = "Day " + n; }
  }
  function liveLight() {
    const b = root.querySelector(".spot-live"), pushed = Date.parse(root.getAttribute("data-pushed"));
    if (!b || !pushed) return;
    const days = (Date.now() - pushed) / 864e5;
    const st = days <= 3 ? ["building", "building"] : days <= 14 ? ["active", "this fortnight"] : ["paused", "paused"];
    b.className = "spot-live is-" + st[0];
    b.querySelector("em").textContent = st[1];
  }

  // fresh commits from the server
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function update(p) {
    const log = root.querySelector(".spot-log");
    if (p.commits && p.commits.length && log) {
      const first = log.querySelector("code");
      if (!first || first.textContent !== p.commits[0].sha) {
        log.textContent = "";
        p.commits.slice(0, 5).forEach(function (c) {
          const li = el("li"); li.appendChild(el("code", "", c.sha)); li.appendChild(el("span", "", c.msg));
          const t = el("time", "", ""); t.setAttribute("datetime", c.at);
          t.textContent = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(c.at));
          li.appendChild(t); log.appendChild(li);
        });
      }
    }
    const bars = root.querySelectorAll(".spot-weeks i");
    if (p.weeks && p.weeks.length === bars.length) {
      const max = Math.max.apply(null, [1].concat(p.weeks));
      p.weeks.forEach(function (n, i) { bars[i].className = "l" + (n ? Math.max(1, Math.ceil((n / max) * 6)) : 0); });
      const total = p.weeks.reduce(function (a, b) { return a + b; }, 0);
      const b = root.querySelector(".spot-scale b"); if (b) { b.textContent = total; b.nextSibling.textContent = total === 1 ? " commit" : " commits"; }
      root.querySelector(".spot-weeks").setAttribute("aria-label", total + (total === 1 ? " commit" : " commits") + " in the last 12 weeks");
    }
    if (p.pushedAt) root.setAttribute("data-pushed", p.pushedAt);
    liveLight(); times();
  }
  function pulse() {
    if (preview || !/(^|\.)charlestoriola\.com$|^localhost$/.test(location.hostname)) return; // the Netlify copy has no server
    fetch("/api/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "spotlight.pulse" }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.pulse) update(d.pulse); })
      .catch(function () {});
  }

  times(); dayCount(); liveLight();
  if (preview || !("IntersectionObserver" in window)) root.classList.add("on");
  else {
    const io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { root.classList.add("on"); io.disconnect(); }
    }, { threshold: 0.3 });
    io.observe(root);
  }
  pulse();
  setInterval(times, 60e3);
})();
