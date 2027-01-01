(() => {
  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  const finePointer = window.matchMedia?.("(pointer: fine)")?.matches ?? false;
  if (prefersReducedMotion || !finePointer) return;

  const MAX_TILT = 6;

  const bindTilt = (el, target = el, scale = 1) => {
    el.addEventListener("pointermove", (e) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      const ry = (nx * MAX_TILT * 2).toFixed(2);
      const rx = (-ny * MAX_TILT * 2).toFixed(2);

      if (target === el) {
        el.style.setProperty("--tilt-x", `${rx}deg`);
        el.style.setProperty("--tilt-y", `${ry}deg`);
      } else {
        target.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`;
      }
    });

    const reset = () => {
      if (target === el) {
        el.style.removeProperty("--tilt-x");
        el.style.removeProperty("--tilt-y");
      } else {
        target.style.transform = "";
      }
    };

    el.addEventListener("pointerleave", reset);
    el.addEventListener("pointercancel", reset);
  };

  const heroArt = document.querySelector(".landing-hero-art");
  const summitRig = heroArt?.querySelector(".summit-rig");
  if (heroArt && summitRig) bindTilt(heroArt, summitRig, 1.02);

  document.querySelectorAll(".landing-card, .card[data-tilt]").forEach((card) => {
    bindTilt(card);
  });
})();
