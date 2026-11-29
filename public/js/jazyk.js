// Přepínač jazyka (CZ / SK / EN) – malý soubor, který se načítá na každé stránce.
// Velký slovník (/js/jazyk-preklad.js, ~190 kB) se stáhne jen pro slovenštinu a angličtinu – čeští návštěvníci ho nepotřebují (audit 29. 11.).
// Nové texty rozhraní se dál doplňují do SLOVNIK / FRAZE v jazyk-preklad.js.
(() => {
  "use strict";
  const JAZYKY = { cs: "CZ", sk: "SK", en: "EN" };
  let jazyk = "cs";
  try { jazyk = localStorage.getItem("hp_jazyk") || ""; } catch {}
  if (!JAZYKY[jazyk]) jazyk = /^sk\b/i.test(navigator.language || "") ? "sk" : "cs";
  window.HP_JAZYK = jazyk;
  if (jazyk !== "cs") {
    document.documentElement.lang = jazyk;
    const s = document.createElement("script");
    s.src = "/js/jazyk-preklad.js";
    document.head.appendChild(s);
    return; // přepínač vykreslí jazyk-preklad.js
  }
  function prepinac() {
    const hlava = document.querySelector("header.top");
    if (!hlava || hlava.querySelector(".jazyky")) return;
    const el = document.createElement("div");
    el.className = "jazyky";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Jazyk");
    for (const [k, v] of Object.entries(JAZYKY)) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = v; b.lang = k;
      b.className = "jz" + (k === jazyk ? " on" : "");
      b.setAttribute("aria-pressed", String(k === jazyk));
      b.addEventListener("click", () => {
        if (k === jazyk) return;
        try { localStorage.setItem("hp_jazyk", k); } catch {}
        location.reload();
      });
      el.appendChild(b);
    }
    const nav = hlava.querySelector("nav.tabs");
    if (nav) hlava.insertBefore(el, nav); else hlava.appendChild(el);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", prepinac); else prepinac();
})();
