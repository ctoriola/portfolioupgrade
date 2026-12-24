/* Moved out of about.html so the site's security policy can refuse inline scripts. */
(function () {
  const words = ["APIs.", "brand systems.", "motion.", "dashboards.", "livestreams.", "pitch decks."];
  const el = document.getElementById("rotator");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let i = 0;
  setInterval(function () { i = (i + 1) % words.length; el.innerHTML = "<span>" + words[i] + "</span>"; }, 1800);
})();
