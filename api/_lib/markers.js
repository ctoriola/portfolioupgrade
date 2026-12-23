// Published content lives in the pages between marker comments:
//   <!-- data:NAME -->…<!-- /data:NAME -->
// Backstage replaces only what's between them; everything else is untouched.

const open = (n) => "<!-- data:" + n + " -->";
const close = (n) => "<!-- /data:" + n + " -->";

function find(html, name) {
  const a = html.indexOf(open(name)), b = html.indexOf(close(name));
  if (a < 0 || b < 0 || b < a) throw new Error("Marker data:" + name + " not found");
  if (html.indexOf(open(name), a + 1) >= 0) throw new Error("Marker data:" + name + " appears twice");
  return { start: a + open(name).length, end: b };
}

export function readBlock(html, name) {
  const { start, end } = find(html, name);
  return html.slice(start, end);
}

export function replaceBlock(html, name, inner) {
  const { start, end } = find(html, name);
  return html.slice(0, start) + inner + html.slice(end);
}

export function hasBlock(html, name) {
  try { find(html, name); return true; } catch { return false; }
}
