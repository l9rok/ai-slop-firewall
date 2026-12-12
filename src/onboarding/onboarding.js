(function () {
  "use strict";

  const S = globalThis.AISlopStorage;
  const I = globalThis.AISlopI18n;
  const U = globalThis.AISlopUtils;

  let settings = null;
  let step = 1;

  const $ = function (id) { return document.getElementById(id); };
  const lang = function () { return (settings && settings.language) || I.defaultLanguage; };
  const t = function (key) { return I.t(key, lang()); };

  function applyLanguage() {
    I.apply(document, lang());
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-lang") === lang());
    });
    updateNav();
  }

  function updateNav() {
    $("next").textContent = step >= 3 ? t("onboardStart") : t("next");
    $("back").style.visibility = step <= 1 ? "hidden" : "visible";
    document.querySelector(".nav").style.display = step >= 4 ? "none" : "flex";
    document.querySelectorAll(".dot").forEach(function (dot, index) {
      dot.classList.toggle("active", index < step);
    });
  }

  function go(nextStep) {
    step = nextStep;
    document.querySelectorAll(".step").forEach(function (el) {
      el.classList.toggle("active", Number(el.getAttribute("data-step")) === step);
    });
    updateNav();
  }

  function setControls() {
    if (!settings) return;
    document.querySelectorAll("[data-site]").forEach(function (input) {
      const site = input.getAttribute("data-site");
      input.checked = !!(settings.sites && settings.sites[site]);
    });
    $("sensitivity").value = settings.sensitivity != null ? settings.sensitivity : 60;
    $("sensValue").textContent = String(settings.sensitivity != null ? settings.sensitivity : 60);
    $("action").value = settings.action || "label";
  }

  function collect() {
    const sites = {};
    document.querySelectorAll("[data-site]").forEach(function (input) {
      sites[input.getAttribute("data-site")] = input.checked;
    });
    return {
      enabled: true,
      onboardingDone: true,
      language: lang(),
      sites: sites,
      sensitivity: Number($("sensitivity").value),
      action: $("action").value
    };
  }

  function saveAndFinish() {
    S.saveSettings(collect()).then(function (next) {
      settings = next;
      go(4);
    });
  }

  function bind() {
    $("next").addEventListener("click", function () {
      if (step >= 3) saveAndFinish();
      else go(step + 1);
    });
    $("back").addEventListener("click", function () {
      if (step > 1) go(step - 1);
    });
    $("demo").addEventListener("click", function () {
      S.saveSettings({ onboardingDone: true, language: lang() }).then(function () {
        S.openDemo();
      });
    });
    $("openDemo").addEventListener("click", function () { S.openDemo(); });
    $("openOptions").addEventListener("click", function () { S.openOptions(); });
    $("closeTab").addEventListener("click", function () { window.close(); });
    $("sensitivity").addEventListener("input", function (event) {
      $("sensValue").textContent = event.target.value;
    });
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const nextLang = btn.getAttribute("data-lang");
        S.saveSettings({ language: nextLang }).then(function (next) {
          settings = next;
          applyLanguage();
        });
      });
    });
  }

  S.getSettings().then(function (loaded) {
    settings = loaded;
    applyLanguage();
    setControls();
    if (settings.onboardingDone) {
      // Reopening the onboarding page should still work as a mini-tour.
      go(1);
    }
    bind();
  });
})();
