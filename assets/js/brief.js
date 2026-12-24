// "Start a project" on the About page: four quick questions, then it writes
// the message in the contact form below (and picks its topic). Nothing is sent
// from here; the visitor reads it, changes anything, and presses send as usual.
// /about#start opens it straight away.
(function () {
  const box = document.querySelector(".brief");
  const form = document.getElementById("message");
  if (!box || !form) return;
  box.hidden = false;   // without this script the plain form is all there is

  const intro = box.querySelector(".brief-intro"), steps = box.querySelector(".brief-steps");
  const pages = Array.prototype.slice.call(steps.querySelectorAll(".brief-step"));
  const back = steps.querySelector(".brief-back"), next = steps.querySelector(".brief-next"), of = steps.querySelector(".brief-of");
  const bars = steps.querySelectorAll(".brief-bar i");
  let at = 0;

  function show(i) {
    at = i;
    pages.forEach(function (p, k) { p.hidden = k !== i; });
    bars.forEach(function (b, k) { b.classList.toggle("on", k <= i); });
    back.hidden = i === 0;
    next.querySelector(".lbl").textContent = i === pages.length - 1 ? "write my message" : "next";
    of.textContent = "step " + (i + 1) + " of " + pages.length;
    ready();
  }
  // a step's "next" waits for an answer (the last step's fields are optional)
  function answered(i) {
    const p = pages[i];
    if (!p.querySelector("input[type=checkbox], input[type=radio]")) return true;
    return !!p.querySelector("input:checked");
  }
  function ready() { next.disabled = !answered(at); }
  steps.addEventListener("change", function (e) {
    // "Not sure yet" and the others don't mix
    if (e.target.name === "need" && e.target.checked) {
      const unsure = e.target.value === "not sure yet";
      steps.querySelectorAll('input[name="need"]').forEach(function (x) { if (x !== e.target && (x.value === "not sure yet") !== unsure) x.checked = false; });
    }
    ready();
    // a single answer moves on by itself
    if (e.target.type === "radio" && at < pages.length - 1) setTimeout(function () { show(at + 1); focusStep(); }, 220);
  });
  function focusStep() { const f = pages[at].querySelector("input"); if (f) f.focus({ preventScroll: true }); }

  function start() {
    intro.hidden = true; steps.hidden = false; show(0);
    box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    setTimeout(focusStep, 350);
  }
  box.querySelector(".brief-go").addEventListener("click", start);
  back.addEventListener("click", function () { if (at > 0) { show(at - 1); focusStep(); } });

  const list = function (a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; };
  function write() {
    const need = Array.prototype.map.call(steps.querySelectorAll('input[name="need"]:checked'), function (x) { return x.value; });
    const stage = (steps.querySelector('input[name="stage"]:checked') || {}).value || "";
    const when = (steps.querySelector('input[name="when"]:checked') || {}).value || "";
    const what = steps.elements.what.value.trim(), budget = steps.elements.budget.value.trim();
    const unsure = need.length === 1 && need[0] === "not sure yet";
    const lines = [
      unsure ? "Hi Charles, I have a project but I'm not sure yet what it needs." : "Hi Charles, I'm looking for " + list(need) + ".",
      what ? "A bit about it: " + what.replace(/[.\s]+$/, "") + "." : "",
      stage,
      when ? "I'd like it " + when + "." : "",
      budget ? "Budget: " + budget + "." : "",
    ].filter(Boolean);
    form.elements.message.value = lines.join(" ") + "\n\n";
    form.elements.message.dispatchEvent(new Event("input", { bubbles: true }));
    // the form's topic, from the answers
    const has = function (w) { return need.some(function (n) { return n.indexOf(w) >= 0; }); };
    const topic = (has("film") || has("livestream")) && !has("logo") && !has("website") && !has("app") ? "film"
      : /refresh/.test(stage) && has("logo") ? "rebrand" : unsure ? "other" : "build";
    const radio = form.querySelector('input[name="topic"][value="' + topic + '"]');
    if (radio) radio.checked = true;
    document.dispatchEvent(new CustomEvent("ct:goal", { detail: { g: "brief", to: topic } }));
    // hand over to the form
    steps.hidden = true; intro.hidden = false;
    intro.querySelector("p").textContent = "Done: your message is written below. Read it, change anything, and send it when you're ready.";
    intro.querySelector(".brief-go").lastChild.textContent = "start over";
    form.classList.add("brief-filled");
    setTimeout(function () { form.classList.remove("brief-filled"); }, 1600);
    form.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    setTimeout(function () {
      const first = !form.elements.name.value ? form.elements.name : !form.elements.email.value ? form.elements.email : form.elements.message;
      first.focus({ preventScroll: true });
      if (first === form.elements.message) form.elements.message.setSelectionRange(form.elements.message.value.length, form.elements.message.value.length);
    }, 450);
  }
  steps.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!answered(at)) return;
    if (at < pages.length - 1) { show(at + 1); focusStep(); } else write();
  });
  // Escape steps out of the builder
  steps.addEventListener("keydown", function (e) { if (e.key === "Escape") { steps.hidden = true; intro.hidden = false; box.querySelector(".brief-go").focus(); } });

  if (location.hash === "#start") setTimeout(start, 300);
})();
