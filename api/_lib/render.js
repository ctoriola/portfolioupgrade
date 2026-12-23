// Turns Backstage's data (data/*.json) into the HTML that sits between the
// page markers. Keep the output identical in shape to the hand-written pages.

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function niceDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] : "";
}

// state: "open" | "booked" (with until: YYYY-MM-DD) | "heads-down"; note: optional short line
export function statusLabel(s) {
  if (s.state === "booked" && s.until) return "Booked until " + niceDate(s.until);
  if (s.state === "heads-down") return "Heads down right now";
  return "Open to contract and freelance work";
}

// About page, under Get in touch
export function renderStatusAbout(s) {
  const cls = s.state === "open" ? "status" : "status is-" + esc(s.state);
  const note = s.note ? " · " + esc(s.note) : "";
  return '<p class="' + cls + '"><i></i><span>' + esc(statusLabel(s)) + note +
    ' · <span data-abuja-time>--:--</span> in Abuja (WAT, GMT+1)</span></p>';
}

// Home page sign-off line
export function renderStatusHome(s) {
  const lead = s.state === "booked" && s.until
    ? "Booked until " + niceDate(s.until) + ", and happy to plan what comes after"
    : s.state === "heads-down" ? "Heads down on current work right now, but say hello" : "Open to contract and freelance work";
  return '<span class="dim">' + esc(lead) + ", from Abuja (WAT, GMT+1). Email is the fastest way to reach me.</span>";
}

// Home page logo row: one <li> per client, in order
export function renderClients(list) {
  return "\n" + list.map((c) =>
    '        <li><img style="--h:' + Number(c.h) + 'px" src="' + esc(c.src) + '" alt="' + esc(c.name) +
    '" width="' + Number(c.width) + '" height="' + Number(c.height) + '" loading="lazy"></li>').join("\n") + "\n      ";
}

// Approved testimonials. A deliberately simple slot until the creative version is designed.
export function renderTestimonials(list) {
  const shown = list.filter((t) => t.approved);
  if (!shown.length) return "";
  return '\n    <section class="kind-words" aria-label="What clients say">\n' + shown.map((t) =>
    '      <figure class="kind-word"><blockquote>' + esc(t.quote) + "</blockquote><figcaption><b>" + esc(t.name) + "</b>" +
    (t.role || t.company ? "<span>" + esc([t.role, t.company].filter(Boolean).join(", ")) + "</span>" : "") +
    "</figcaption></figure>").join("\n") + "\n    </section>\n    ";
}
