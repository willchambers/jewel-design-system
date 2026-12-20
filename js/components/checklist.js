/* Checklist — see css/components/checklist.css for markup.
   Optional: without it the boxes still tick, done steps still fold and the
   current step keeps its accent edge, all from CSS. This adds:

   - the count: sets max and value on the .progress__bar in .checklist__bar,
     writes "2 / 5" in its .progress__value ("Complete" at the end, or the
     text in data-checklist-complete), and turns the bar to the success tone;
   - [data-checklist-next]: scrolls to the first step not yet done and
     focuses its checkbox. Hidden once every step is done;
   - [data-checklist-show-done]: flips its aria-pressed, which CSS reads to
     unfold the done steps. Hidden until a step is done;
   - data-checklist-save="<key>" on .checklist: remembers the ticks in this
     browser (localStorage). Give each checkbox a value so an edit to the
     list keeps the right ticks; without one, its position is used.

   Events: 'jewel:checklistchange' on .checklist when a step is ticked or
   cleared, detail { done, total, complete, input, step }.
   API: el.jewelChecklist  .refresh()  .next()  .reset()  .done  .total */

(() => {
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  Jewel.register('checklist', (root) => {
    const boxes = () => [...root.querySelectorAll('.checklist__head input[type="checkbox"]')];
    const bar = root.querySelector('.checklist__bar .progress__bar');
    const value = root.querySelector('.checklist__bar .progress__value');
    const nextBtn = root.querySelector('[data-checklist-next]');
    const doneBtn = root.querySelector('[data-checklist-show-done]');
    const saveKey = root.dataset.checklistSave ? `jewel-checklist:${root.dataset.checklistSave}` : null;
    // A checkbox with no value attribute reports "on": fall back to its position.
    const idOf = (box, i) => (box.hasAttribute('value') ? box.value : String(i));

    function refresh() {
      const all = boxes();
      const done = all.filter((b) => b.checked).length;
      const total = all.length;
      const complete = total > 0 && done === total;
      if (bar) {
        bar.max = total || 1;
        bar.value = done;
        bar.setAttribute('aria-valuetext', `${done} of ${total}`);
        bar.closest('.progress')?.classList.toggle('progress--success', complete);
      }
      if (value) value.textContent = complete ? (root.dataset.checklistComplete || 'Complete') : `${done} / ${total}`;
      if (nextBtn) nextBtn.hidden = complete || total === 0;
      if (doneBtn) doneBtn.hidden = done === 0;
      return { done, total, complete };
    }

    function save() {
      if (!saveKey) return;
      store.set(saveKey, boxes().map((b, i) => (b.checked ? idOf(b, i) : null)).filter((id) => id !== null));
    }

    function next() {
      const box = boxes().find((b) => !b.checked && !b.disabled);
      if (!box) return;
      box.closest('.checklist__step')?.scrollIntoView({ block: 'start', behavior: Jewel.reducedMotion.matches ? 'auto' : 'smooth' });
      box.focus({ preventScroll: true });
    }

    function changed(input) {
      save();
      root.dispatchEvent(new CustomEvent('jewel:checklistchange', {
        bubbles: true,
        detail: { ...refresh(), input, step: input?.closest('.checklist__step') || null },
      }));
    }

    root.addEventListener('change', (e) => {
      if (e.target.matches?.('.checklist__head input[type="checkbox"]')) changed(e.target);
    });
    nextBtn?.addEventListener('click', next);
    doneBtn?.addEventListener('click', () => {
      doneBtn.setAttribute('aria-pressed', String(doneBtn.getAttribute('aria-pressed') !== 'true'));
    });

    // Saved ticks win over the checked attributes in the markup.
    const saved = saveKey && store.get(saveKey);
    if (Array.isArray(saved)) boxes().forEach((b, i) => { b.checked = saved.includes(idOf(b, i)); });
    refresh();

    root.jewelChecklist = {
      refresh,
      next,
      reset() {
        boxes().forEach((b) => { b.checked = false; });
        changed(null);
      },
      get done() { return boxes().filter((b) => b.checked).length; },
      get total() { return boxes().length; },
    };
  });
})();
