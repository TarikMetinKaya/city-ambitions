// Menu, language picker and the "this page is also in your language" hint. No tracking.
(function () {
  var toggle = document.querySelector("[data-menu]");
  var nav = document.getElementById("nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  var select = document.querySelector("[data-lang-select]");
  if (select) {
    select.addEventListener("change", function () {
      try { localStorage.setItem("ca-lang-chosen", "1"); } catch (e) {}
      window.location.href = select.value;
    });
  }

  // Suggest the visitor's language once, never redirect: search engines and shared links must
  // always land where they point.
  var hint = document.querySelector("[data-lang-hint]");
  if (!hint) return;
  try { if (localStorage.getItem("ca-lang-chosen")) return; } catch (e) {}
  var hints = {};
  try { hints = JSON.parse(hint.getAttribute("data-hints") || "{}"); } catch (e) { return; }
  var links = {};
  document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(function (l) {
    links[l.getAttribute("hreflang").toLowerCase()] = l.getAttribute("href");
  });
  var wanted = (navigator.languages || [navigator.language || ""]).map(function (x) { return x.toLowerCase(); });
  var current = document.documentElement.lang.toLowerCase();
  for (var i = 0; i < wanted.length; i++) {
    var w = wanted[i];
    var base = w.split("-")[0];
    if (w === current || base === current.split("-")[0]) return; // already in a language they read
    var match = Object.keys(hints).filter(function (k) {
      var kl = k.toLowerCase();
      return kl === w || kl.split("-")[0] === base;
    })[0];
    if (match && links[match.toLowerCase()]) {
      var h = hints[match];
      var target = new URL(links[match.toLowerCase()], window.location.href);
      hint.innerHTML = '<div class="wrap"><span></span><button type="button"></button></div>';
      var span = hint.querySelector("span");
      span.textContent = h.text + " ";
      var a = document.createElement("a");
      a.href = target.pathname;
      a.textContent = h.link + " →";
      a.addEventListener("click", function () { try { localStorage.setItem("ca-lang-chosen", "1"); } catch (e) {} });
      span.appendChild(a);
      var close = hint.querySelector("button");
      close.textContent = "×";
      close.setAttribute("aria-label", h.close);
      close.addEventListener("click", function () {
        hint.classList.remove("show");
        try { localStorage.setItem("ca-lang-chosen", "1"); } catch (e) {}
      });
      hint.classList.add("show");
      return;
    }
  }
})();

// Analytics (SITE-2). Only present when the build sets GA_MEASUREMENT_ID (body[data-ga]).
// Visitors in a European time zone (EU, UK, Switzerland, Turkey...) are asked first and Google's
// script is not even loaded until they accept; elsewhere it loads straight away. The choice lives
// in localStorage and can be changed from the footer. window.caTrack(name, params) is always
// defined so pages can call it; without analytics it does nothing.
(function () {
  window.caTrack = function (name, params) { if (window.gtag) window.gtag("event", name, params || {}); };
  var body = document.body;
  var id = body.getAttribute("data-ga");
  if (!id) return;
  var strings = {};
  try { strings = JSON.parse(body.getAttribute("data-consent") || "{}"); } catch (e) {}
  var lang = document.documentElement.lang;
  var KEY = "ca-consent";
  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  var loaded = false;
  function load() {
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", id, { site_lang: lang, page_type: body.getAttribute("data-page") || "" });
    // Google's script is fetched after the page has loaded and the browser is idle, or on the first
    // tap or scroll, whichever comes first: it used to hold the main thread for about 350 ms during
    // load (SITE-12). Events fired before that wait in dataLayer and are sent once it arrives.
    var fetched = false;
    function fetchScript() {
      if (fetched) return;
      fetched = true;
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
      document.head.appendChild(s);
    }
    function whenIdle() {
      if (window.requestIdleCallback) window.requestIdleCallback(fetchScript, { timeout: 3000 });
      else setTimeout(fetchScript, 2500);
    }
    if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle);
    ["pointerdown", "keydown", "scroll"].forEach(function (ev) {
      window.addEventListener(ev, fetchScript, { once: true, passive: true });
    });
  }

  var tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  var needsConsent = /^Europe\//.test(tz) || ["Asia/Nicosia", "Asia/Famagusta", "Atlantic/Canary", "Atlantic/Madeira",
    "Atlantic/Azores", "Atlantic/Reykjavik", "Atlantic/Faroe", "Arctic/Longyearbyen"].indexOf(tz) >= 0;

  var banner = null;
  function showBanner() {
    if (banner) { banner.hidden = false; return; }
    banner = document.createElement("div");
    banner.className = "consent";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-live", "polite");
    banner.innerHTML = '<div class="consent-inner"><p></p><div class="consent-actions">' +
      '<button type="button" class="btn btn-secondary" data-c="no"></button>' +
      '<button type="button" class="btn btn-primary" data-c="yes"></button></div></div>';
    var p = banner.querySelector("p");
    p.textContent = (strings.text || "") + " ";
    var more = document.createElement("a");
    more.href = strings.privacy || "/privacy/";
    more.textContent = strings.more || "Privacy";
    p.appendChild(more);
    banner.querySelector('[data-c="yes"]').textContent = strings.accept || "OK";
    banner.querySelector('[data-c="no"]').textContent = strings.decline || "No";
    banner.addEventListener("click", function (e) {
      var c = e.target.getAttribute("data-c");
      if (!c) return;
      write(c === "yes" ? "granted" : "denied");
      banner.hidden = true;
      if (c === "yes") load();
      else if (loaded) { window.location.reload(); } // stop an already running session
    });
    document.body.appendChild(banner);
  }

  var choice = read();
  if (choice === "granted" || (!needsConsent && choice !== "denied")) load();
  else if (choice !== "denied") showBanner();

  document.addEventListener("click", function (e) {
    var open = e.target.closest("[data-consent-open]");
    if (open) { e.preventDefault(); showBanner(); return; }
    var el = e.target.closest("[data-track]");
    if (el) window.caTrack(el.getAttribute("data-track"), { placement: el.getAttribute("data-placement") || "", site_lang: lang });
  });
  var select = document.querySelector("[data-lang-select]");
  if (select) select.addEventListener("change", function () {
    window.caTrack("language_switch", { from_lang: lang, to_path: select.value });
  });
  document.querySelectorAll(".faq details").forEach(function (d, i) {
    d.addEventListener("toggle", function () {
      if (d.open) window.caTrack("faq_open", { question: i + 1, site_lang: lang });
    });
  });
})();

// Gameplay video (SITE-13): nothing is requested from YouTube until the visitor presses play.
(function () {
  document.querySelectorAll("[data-video]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var box = document.createElement("div");
      box.className = "video";
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(btn.getAttribute("data-video")) + "?autoplay=1&playsinline=1&rel=0";
      f.title = btn.getAttribute("aria-label") || "Video";
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.allowFullscreen = true;
      box.appendChild(f);
      btn.parentNode.replaceChild(box, btn);
    });
  });
})();

// Countdown to the next version (SITE-17). The target is a fixed instant, so every visitor sees the
// same time left; once it passes, the box says the version is rolling out.
(function () {
  var boxes = document.querySelectorAll("[data-countdown]");
  if (!boxes.length) return;
  function tick() {
    boxes.forEach(function (box) {
      var left = new Date(box.getAttribute("data-countdown")).getTime() - Date.now();
      if (!(left > 0)) {
        box.classList.add("done");
        var label = box.querySelector(".cd-label");
        if (label) label.textContent = box.getAttribute("data-done") || label.textContent;
        var note = box.querySelector(".cd-note");
        if (note) note.hidden = true;
        return;
      }
      var mins = Math.floor(left / 60000);
      var parts = { d: Math.floor(mins / 1440), h: Math.floor((mins % 1440) / 60), m: mins % 60 };
      Object.keys(parts).forEach(function (k) {
        var el = box.querySelector('[data-cd="' + k + '"]');
        if (el) el.textContent = String(parts[k]);
      });
      var row = box.querySelector(".cd-row");
      if (row) row.removeAttribute("aria-hidden");
    });
  }
  tick();
  setInterval(tick, 30000);
})();
