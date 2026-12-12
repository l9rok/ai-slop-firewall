(function () {
  "use strict";

  const modal = document.getElementById("installModal");
  const close = document.getElementById("closeModal");

  function openModal() {
    if (modal) modal.hidden = false;
  }
  function closeModal() {
    if (modal) modal.hidden = true;
  }

  document.querySelectorAll("[data-open-install]").forEach(function (el) {
    el.addEventListener("click", function (event) {
      event.preventDefault();
      openModal();
    });
  });
  if (close) close.addEventListener("click", closeModal);
  if (modal) {
    modal.addEventListener("click", function (event) {
      if (event.target === modal) closeModal();
    });
  }
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeModal();
  });

  const form = document.getElementById("waitlistForm");
  const email = document.getElementById("email");
  const note = document.getElementById("formNote");
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const value = (email.value || "").trim();
      if (!value || value.indexOf("@") === -1) {
        note.textContent = "Проверьте email.";
        return;
      }
      try {
        const key = "aislop_waitlist";
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        if (list.indexOf(value) === -1) list.push(value);
        localStorage.setItem(key, JSON.stringify(list));
      } catch (_) {}
      note.textContent = "Спасибо! Это демо-форма: email сохранён только в вашем браузере.";
      form.reset();
    });
  }

  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const targets = document.querySelectorAll(".section-head, .card, .step, .price-card, .compare, .demo-band, .waitlist, .how-note");
  targets.forEach(function (el) { el.classList.add("reveal"); });
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("in");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: "0px 0px -40px 0px" });
  targets.forEach(function (el) { observer.observe(el); });
})();
