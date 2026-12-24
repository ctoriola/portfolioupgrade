// Turns Backstage's data (data/*.json) into the HTML that sits between the
// page markers. Keep the output identical in shape to the hand-written pages.

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function niceDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] : "";
}

// state: "open" | "booked" or "break" (both with until: YYYY-MM-DD) | "heads-down"; note: optional short line
export function statusLabel(s) {
  if (s.state === "booked" && s.until) return "Booked until " + niceDate(s.until);
  if (s.state === "break" && s.until) return "On a break until " + niceDate(s.until);
  if (s.state === "heads-down") return "Heads down on current work";
  return "Open to contract and freelance work";
}

// About page, under Get in touch
export function renderStatusAbout(s) {
  const cls = s.state === "open" ? "status" : "status is-" + esc(s.state);
  const note = s.note ? " · " + esc(s.note.replace(/[.\s]+$/, "")) : "";
  return '<p class="' + cls + '"><i></i><span>' + esc(statusLabel(s)) + note +
    ' · <span data-abuja-time>--:--</span> in Abuja (WAT, GMT+1)</span></p>';
}

// Home page sign-off line
export function renderStatusHome(s) {
  if (s.state === "booked" && s.until)
    return '<span class="dim">Booked until ' + esc(niceDate(s.until)) + " and planning what comes next, from Abuja (WAT, GMT+1). Email is the fastest way to reach me.</span>";
  if (s.state === "break" && s.until)
    return '<span class="dim">On a break until ' + esc(niceDate(s.until)) + ", from Abuja (WAT, GMT+1). Email still reaches me, and I'll reply when I'm back.</span>";
  if (s.state === "heads-down")
    return '<span class="dim">Heads down on current work right now, from Abuja (WAT, GMT+1). Email still reaches me, just a little slower.</span>';
  return '<span class="dim">Open to contract and freelance work, from Abuja (WAT, GMT+1). Email is the fastest way to reach me.</span>';
}

// llms.txt, for AI assistants: one line starting "Availability: "
export function renderAvailability(s) {
  const year = s.until ? " " + s.until.slice(0, 4) : "";
  const note = s.note ? " " + s.note.replace(/[.\s]+$/, "") + "." : "";
  if (s.state === "booked" && s.until) return "Availability: Booked until " + niceDate(s.until) + year + "; enquiries for work after that are welcome." + note;
  if (s.state === "break" && s.until) return "Availability: On a break until " + niceDate(s.until) + year + "; enquiries are welcome and will be answered after that." + note;
  if (s.state === "heads-down") return "Availability: Heads down on current work; enquiries are welcome, replies may be slower." + note;
  return "Availability: Open to new contract and freelance work." + note;
}

// Home page logo row: one <li> per client, in order
export function renderClients(list) {
  return "\n" + list.map((c) =>
    '        <li><img style="--h:' + Number(c.h) + 'px" src="' + esc(c.src) + '" alt="' + esc(c.name) +
    '" width="' + Number(c.width) + '" height="' + Number(c.height) + '" loading="lazy"></li>').join("\n") + "\n      ";
}

// Approved testimonials: every one, in the "What clients say" section.
// list: [{ id, quote, name, role, company, photo, featured }], newest first.
export function renderTestimonials(list) {
  if (!list.length) return "";
  return '\n    <section class="kind-words" aria-label="What clients say">\n' + list.map((t) => {
    const who = [t.role, t.company].filter(Boolean).join(", ");
    const photo = t.photo ? '<img src="' + esc(t.photo.src) + '" alt="" width="' + (+t.photo.width) + '" height="' + (+t.photo.height) + '" loading="lazy">' : "";
    const quote = esc(t.quote).split(/\n\s*\n/).map((p) => "<p>" + p.replace(/\n/g, "<br>") + "</p>").join("");
    return '      <figure class="kind-word" id="kw-' + esc(t.id) + '"><blockquote>' + quote + "</blockquote><figcaption>" + photo +
      "<span><b>" + esc(t.name || (who ? "A client" : "A happy client")) + "</b>" + (who ? "<small>" + esc(who) + "</small>" : "") + "</span></figcaption></figure>";
  }).join("\n") + "\n    </section>\n    ";
}

// The featured few (4 at most) float behind Charles in the hero: cursors carry
// them out of his phone (assets/js/home.js). Each links to its full version
// below; screen readers get them there, so these are hidden from them.
export const FEATURED_MAX = 4;
export function renderFeatured(list) {
  const picked = list.filter((t) => t.featured).slice(0, FEATURED_MAX);
  if (!picked.length) return "";
  return '\n      <div class="hero-words" aria-hidden="true">\n' + picked.map((t, i) => {
    const who = [t.role, t.company].filter(Boolean).join(", ");
    const photo = t.photo ? '<img src="' + esc(t.photo.src) + '" alt="" width="40" height="40">' : "";
    return '        <a class="hw" href="#kw-' + esc(t.id) + '" tabindex="-1" data-slot="' + i + '"><span class="hw-in"><span class="hw-q">' + esc(t.quote.replace(/\s+/g, " ")) + '</span>' +
      '<span class="hw-by">' + photo + "<span><b>" + esc(t.name || (who ? "A client" : "A happy client")) + "</b>" + (who ? "<small>" + esc(who) + "</small>" : "") + "</span></span></span></a>";
  }).join("\n") + "\n      </div>\n      ";
}

// ---------------------------------------------------------------- the Spotlight (home page)
// s: data/spotlight.json. Empty object: no section at all. No inline styles
// (Backstage's preview runs under a strict Content Security Policy).
const shortDay = (iso) => iso ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(iso)) : "";
export function liveState(pushedAt, now) {
  const days = (now - Date.parse(pushedAt || 0)) / 864e5;
  return days <= 3 ? ["building", "building"] : days <= 14 ? ["active", "this fortnight"] : ["paused", "paused"];
}
const extLink = (href, text) => '<a class="p-live" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '<span data-px="ext" data-scale="1.3"></span></a>';

export function renderSpotlight(s, now = Date.parse((s && s.since) || 0) || Date.now()) {
  if (!s || !s.repo) return "";
  const [state, label] = liveState(s.pushedAt, now);
  const wk = Array.isArray(s.weeks) ? s.weeks : [];
  const max = Math.max(1, ...wk);
  const total = wk.reduce((a, b) => a + b, 0);
  const commits = (s.commits || []).slice(0, 5);
  const log = commits.length
    ? commits.map((c) => '<li><code>' + esc(c.sha) + "</code><span>" + esc(c.msg) + '</span><time datetime="' + esc(c.at) + '">' + esc(shortDay(c.at)) + "</time></li>").join("")
    : '<li class="spot-quiet"><span>Commits stay private on this one. The bars below are real.</span></li>';
  const meta = [];
  if (s.started) meta.push('<li data-day="' + esc(s.started) + '">Started ' + esc(niceDate(s.started)) + " " + esc(s.started.slice(0, 4)) + "</li>");
  if (s.stack && s.stack.length) meta.push("<li>" + s.stack.map(esc).join(" · ") + "</li>");
  let progress = "";
  if (typeof s.progress === "number") {
    const on = Math.round(s.progress / 5);
    let blocks = "";
    for (let i = 0; i < 20; i++) blocks += i < on ? '<i class="on"></i>' + (i === on - 1 ? '<span class="spot-pen"><span data-px="pen" data-scale="2" data-ink="#2f5bff"></span></span>' : "") : "<i></i>";
    if (!on) blocks = '<span class="spot-pen"><span data-px="pen" data-scale="2" data-ink="#2f5bff"></span></span>' + blocks;
    progress = '<div class="spot-progress"><div class="spot-blocks" role="img" aria-label="About ' + s.progress + '% done">' + blocks + "</div><b>" + s.progress + "%</b></div>";
  }
  const next = (s.next || []).length
    ? '<div class="spot-next"><p>Next up</p><ul>' + s.next.map((n) => '<li' + (n.done ? ' class="done"' : "") + "><i></i>" + esc(n.text) + "</li>").join("") + "</ul></div>"
    : "";
  const links = [s.live && extLink(s.live, "peek at it"), s.code && extLink(s.code, "code")].filter(Boolean).join("");
  return '<section class="spotlight" id="now" aria-labelledby="spot-title">' +
    '<div class="spot-head"><p class="work-kicker"><span data-px="rocket" data-scale="1"></span>Now building</p></div>' +
    '<article class="spot" data-pushed="' + esc(s.pushedAt || "") + '">' +
      '<div class="spot-screen">' +
        '<div class="spot-bar"><i></i><i></i><i></i><span>~/' + esc(s.repo) + ' · git log</span><b class="spot-live is-' + state + '"><i></i><em>' + label + "</em></b></div>" +
        '<ol class="spot-log">' + log + "</ol>" +
        '<div class="spot-weeks" role="img" aria-label="' + total + (total === 1 ? " commit" : " commits") + ' in the last 12 weeks">' +
          wk.map((n) => '<i class="l' + (n ? Math.max(1, Math.ceil((n / max) * 6)) : 0) + '"></i>').join("") + "</div>" +
        '<p class="spot-scale"><span>12 weeks ago</span><span><b>' + total + "</b> " + (total === 1 ? "commit" : "commits") + "</span><span>this week</span></p>" +
      "</div>" +
      '<div class="spot-info">' +
        (meta.length ? '<ul class="p-meta">' + meta.join("") + "</ul>" : "") +
        '<h2 class="spot-title" id="spot-title">' + esc(s.title) + "</h2>" +
        '<p class="spot-pitch">' + esc(s.pitch) + "</p>" +
        (s.now ? '<p class="spot-now"><span>Right now</span>' + esc(s.now) + "</p>" : "") +
        progress + next +
        (links ? '<div class="p-links">' + links + "</div>" : "") +
      "</div>" +
    "</article></section>";
}

// llms.txt, for AI assistants: one line starting "Now building: " ("" when there's no Spotlight)
export function renderNowBuilding(s) {
  if (!s || !s.repo) return "";
  return "Now building: " + s.title + ". " + s.pitch.replace(/[.\s]+$/, "") + "." + (typeof s.progress === "number" ? " About " + s.progress + "% done." : "") + (s.code ? " Code: " + s.code : s.live ? " Preview: " + s.live : "");
}
