/* Zoom — see css/components/zoom.css for markup.
   Put data-component="zoom" on .zoom. The picture opens fitted to the
   stage (100%) and zooms up to 8 times that; data-zoom-max="4" changes
   the limit.

   - Pointer: drag moves it once it's zoomed in. Two fingers pinch. A
     double tap or double click zooms in on that spot, and at the limit
     goes back to fit.
   - Wheel: zooms with Ctrl or Cmd held (which is also what a trackpad
     pinch sends), so a page still scrolls past a viewer that sits in it.
     In a .zoom--fill viewer there's nothing to scroll, so a plain wheel
     zooms too.
   - Keyboard, with the stage focused: + and − zoom, 0 fits, and the arrow
     keys move it while it's zoomed in.
   - Buttons: [data-zoom="in"], [data-zoom="out"], [data-zoom="fit"]. The
     script sets aria-disabled on the ones that can't do anything, and
     writes the level in .zoom__level.
   - It refits when the stage changes size (a sheet opening, a phone
     turning) and when its image loads.

   State: data-state="fit" | "zoomed" on .zoom.
   Events: 'jewel:zoomchange' on .zoom, detail { level } (1 is fit).
   API: el.jewelZoom  .fit()  .zoom(factor)  .refresh()  .level
   Call .refresh() after you swap the picture in the canvas. */

(() => {
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  Jewel.register('zoom', (root) => {
    const stage = root.querySelector('.zoom__stage');
    const canvas = root.querySelector('.zoom__canvas');
    if (!stage || !canvas) return;
    const levelOut = root.querySelector('.zoom__level');
    const maxLevel = () => Math.max(1, parseFloat(root.dataset.zoomMax) || 8);

    let size = null;                 // the picture's own size, in its units
    let view = { x: 0, y: 0, k: 1 }; // k: CSS pixels per picture unit
    let fitK = 1;
    let lastLevel = null;

    /** The picture's own width and height: an image's pixels, an SVG's viewBox. */
    function measure() {
      const el = canvas.firstElementChild;
      if (!el) return null;
      if (el instanceof HTMLImageElement) return el.naturalWidth ? { w: el.naturalWidth, h: el.naturalHeight } : null;
      const box = el.viewBox?.baseVal;
      if (box?.width && box?.height) return { w: box.width, h: box.height };
      const w = parseFloat(el.getAttribute('width'));
      const h = parseFloat(el.getAttribute('height'));
      return w && h ? { w, h } : null;
    }

    function draw() {
      if (!size) return;
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      const w = size.w * view.k;
      const h = size.h * view.k;
      // Smaller than the stage: centered. Larger: its edges can't pass the stage's.
      view.x = w <= W ? (W - w) / 2 : clamp(view.x, W - w, 0);
      view.y = h <= H ? (H - h) / 2 : clamp(view.y, H - h, 0);
      canvas.style.width = `${w}px`;
      canvas.style.transform = `translate(${view.x}px, ${view.y}px)`;

      const level = view.k / fitK;
      const zoomed = level > 1.001;
      root.dataset.state = zoomed ? 'zoomed' : 'fit';
      if (levelOut) levelOut.textContent = `${Math.round(level * 100)}%`;
      const off = { out: !zoomed, fit: !zoomed, in: level >= maxLevel() - 0.001 };
      root.querySelectorAll('[data-zoom]').forEach((b) => b.setAttribute('aria-disabled', String(!!off[b.dataset.zoom])));
      const rounded = Math.round(level * 100) / 100;
      if (rounded !== lastLevel) {
        lastLevel = rounded;
        root.dispatchEvent(new CustomEvent('jewel:zoomchange', { bubbles: true, detail: { level: rounded } }));
      }
    }

    function fit() {
      if (!size || !stage.clientWidth || !stage.clientHeight) return;
      fitK = Math.min(stage.clientWidth / size.w, stage.clientHeight / size.h);
      view = { x: 0, y: 0, k: fitK };
      draw();
    }

    /** Zoom by a factor, keeping the stage point (px, py) still. */
    function zoomAt(factor, px, py) {
      if (!size) return;
      const k = clamp(view.k * factor, fitK, fitK * maxLevel());
      const ratio = k / view.k;
      view.x = px - (px - view.x) * ratio;
      view.y = py - (py - view.y) * ratio;
      view.k = k;
      draw();
    }
    const center = () => [stage.clientWidth / 2, stage.clientHeight / 2];
    const local = (e) => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left - stage.clientLeft, e.clientY - b.top - stage.clientTop]; };
    const isZoomed = () => root.dataset.state === 'zoomed';

    function refresh() {
      size = measure();
      if (size) fit();
    }

    /* ---- Pointer: drag, pinch, double tap -------------------------------- */
    const pointers = new Map();
    let pinch = null;
    let downAt = null;
    let lastTap = null;

    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { stage.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      pointers.set(e.pointerId, local(e));
      pinch = null;
      downAt = pointers.size === 1 ? { p: local(e), t: e.timeStamp } : null;
      if (isZoomed()) stage.classList.add('is-dragging');
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const before = pointers.get(e.pointerId);
      const now = local(e);
      pointers.set(e.pointerId, now);
      if (pointers.size === 1) {
        view.x += now[0] - before[0];
        view.y += now[1] - before[1];
        draw();
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch && pinch.dist > 0) {
          view.x += mid[0] - pinch.mid[0];
          view.y += mid[1] - pinch.mid[1];
          zoomAt(dist / pinch.dist, mid[0], mid[1]);
        }
        pinch = { dist, mid };
      }
    });
    // Double tap is worked out by hand: touch browsers don't all send dblclick.
    const lift = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      pinch = null;
      if (pointers.size) return;
      stage.classList.remove('is-dragging');
      if (e.type !== 'pointerup' || !downAt) return;
      const p = local(e);
      const still = Math.hypot(p[0] - downAt.p[0], p[1] - downAt.p[1]) < 8 && e.timeStamp - downAt.t < 300;
      if (!still) { lastTap = null; return; }
      if (lastTap && e.timeStamp - lastTap.t < 350 && Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) < 32) {
        lastTap = null;
        if (view.k >= fitK * maxLevel() * 0.99) fit(); else zoomAt(2, p[0], p[1]);
      } else {
        lastTap = { p, t: e.timeStamp };
      }
    };
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);

    /* ---- Wheel, keyboard, buttons ---------------------------------------- */
    stage.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey || root.classList.contains('zoom--fill'))) return;   // let the page scroll
      e.preventDefault();
      const delta = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -50, 50);            // a wheel notch and a trackpad feel alike
      zoomAt(Math.exp(-delta * 0.01), ...local(e));
    }, { passive: false });

    stage.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = 60;
      const move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (e.key === '+' || e.key === '=') zoomAt(1.5, ...center());
      else if (e.key === '-') zoomAt(1 / 1.5, ...center());
      else if (e.key === '0') fit();
      else if (move && isZoomed()) { view.x += move[0]; view.y += move[1]; draw(); }
      else return;   // fitted: the arrow keys scroll the page as usual
      e.preventDefault();
    });

    root.addEventListener('click', (e) => {
      const button = e.target.closest('[data-zoom]');
      if (!button || !root.contains(button) || button.getAttribute('aria-disabled') === 'true') return;
      if (button.dataset.zoom === 'fit') fit();
      else zoomAt(button.dataset.zoom === 'in' ? 1.6 : 1 / 1.6, ...center());
    });

    /* ---- Keeping up with the stage and the picture ------------------------ */
    // A new stage size: refit if it was fitted, otherwise keep the same spot in the middle.
    let seen = [0, 0];
    new ResizeObserver(() => {
      const [W, H] = [stage.clientWidth, stage.clientHeight];
      if (!W || !H || (W === seen[0] && H === seen[1])) return;
      const was = seen;
      seen = [W, H];
      if (!size) { refresh(); return; }
      if (!isZoomed() || !was[0]) { fit(); return; }
      const level = view.k / fitK;
      const at = [(was[0] / 2 - view.x) / view.k, (was[1] / 2 - view.y) / view.k];   // picture point in the middle
      fitK = Math.min(W / size.w, H / size.h);
      view.k = fitK * level;
      view.x = W / 2 - at[0] * view.k;
      view.y = H / 2 - at[1] * view.k;
      draw();
    }).observe(stage);
    canvas.addEventListener('load', refresh, true);   // an <img> that arrives late

    refresh();

    root.jewelZoom = {
      fit,
      zoom: (factor) => zoomAt(factor, ...center()),
      refresh,
      get level() { return view.k / fitK; },
    };
  });
})();
