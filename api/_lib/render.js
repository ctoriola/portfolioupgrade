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

// Approved testimonials. A deliberately simple slot until the creative version is designed.
// The simple display slot on the home page (to be swapped for the creative
// version later). list: [{ id, quote, name, role, company, photo }], newest first.
export function renderTestimonials(list) {
  if (!list.length) return "";
  return '\n    <section class="kind-words" aria-label="What clients say">\n' + list.map((t) => {
    const who = [t.role, t.company].filter(Boolean).join(", ");
    const photo = t.photo ? '<img src="' + esc(t.photo.src) + '" alt="" width="' + (+t.photo.width) + '" height="' + (+t.photo.height) + '" loading="lazy">' : "";
    const quote = esc(t.quote).split(/\n\s*\n/).map((p) => "<p>" + p.replace(/\n/g, "<br>") + "</p>").join("");
    return '      <figure class="kind-word"><blockquote>' + quote + "</blockquote><figcaption>" + photo +
      "<span><b>" + esc(t.name || (who ? "A client" : "A happy client")) + "</b>" + (who ? "<small>" + esc(who) + "</small>" : "") + "</span></figcaption></figure>";
  }).join("\n") + "\n    </section>\n    ";
}
