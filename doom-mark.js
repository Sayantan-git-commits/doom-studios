// Doom 3D mark. Any <img data-doom-mark src="doom-mark.webp"> draws its graph upward when its button, link or card is hovered or focused.
// data-doom-mark="loop" keeps climbing for as long as it is on screen (loading). Frames: scratch/logo/render.cjs -> one tall picture, 70 square frames.
(() => {
  const STILL = 'doom-mark.webp?v=2', RISE = 'doom-mark-rise.webp?v=2', FRAMES = 70, FPS = 50, REST = 650;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let strip; const load = () => strip ||= new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = RISE; });
  function wire(img) {
    const loop = img.dataset.doomMark === 'loop', host = img.closest('a,button,[data-mark-host]') || img; let wanted = loop, running = false;
    async function play() {
      if (running || calm.matches) return; running = true;
      try { await load(); } catch { running = false; return; }
      img.src = RISE; img.style.objectFit = 'cover'; img.style.objectPosition = '50% 0'; await img.decode().catch(() => {});
      const start = performance.now();
      const step = now => {
        const n = Math.min(FRAMES - 1, Math.floor((now - start) / 1000 * FPS)); img.style.objectPosition = `50% ${n / (FRAMES - 1) * 100}%`;
        if (n < FRAMES - 1) return requestAnimationFrame(step); // always finishes the climb, so leaving early never snaps
        img.src = STILL; img.style.objectFit = img.style.objectPosition = '';
        setTimeout(() => { running = false; if (wanted && (!loop || img.checkVisibility?.({ visibilityProperty: true }))) play(); }, REST);
      };
      requestAnimationFrame(step);
    }
    if (loop) { new IntersectionObserver(() => play()).observe(img); const box = img.closest('.canvas-buffering'); if (box) new MutationObserver(() => box.classList.contains('hidden') || play()).observe(box, { attributes: true, attributeFilter: ['class'] }); return; }
    host.addEventListener('pointerenter', () => { wanted = true; play(); }); host.addEventListener('pointerleave', () => wanted = false);
    if (host !== img) host.addEventListener('focusin', e => e.target.matches(':focus-visible') && play());
  }
  document.querySelectorAll('[data-doom-mark]').forEach(wire);
  (window.requestIdleCallback || setTimeout)(() => load().catch(() => {}));
})();
