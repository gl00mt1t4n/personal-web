// The "easter eggs" panel beside Home's intro. Resting the mouse on the trigger opens it, and it stays while the mouse is
// on either; a click, tap or Enter pins it. Escape, a click elsewhere or tabbing past it closes it.
const trigger = document.querySelector(".eggs"), panel = document.getElementById("eggs");
const OPEN_AFTER = 180, CLOSE_AFTER = 350; // ms: long enough to pass over the trigger, and to cross the horizon to the panel
let pinned = false, timer = 0;

const set = (open) => {
  clearTimeout(timer);
  if (!open) pinned = false;
  panel.hidden = !open;
  trigger.ariaExpanded = String(open);
};
const soon = (open, ms) => { clearTimeout(timer); timer = setTimeout(set, ms, open); };

for (const el of [trigger, panel]) {
  el.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") soon(true, panel.hidden ? OPEN_AFTER : 0); });
  el.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse" && !pinned) soon(false, CLOSE_AFTER); });
}
trigger.addEventListener("click", () => {
  const pin = !pinned;
  set(pin);
  pinned = pin;
});

const inside = (node) => trigger.contains(node) || panel.contains(node);
const listeners = {
  pointerdown: (ev) => { if (!inside(ev.target)) set(false); },
  focusin: (ev) => { if (!inside(ev.target)) set(false); },
  keydown: (ev) => {
    if (ev.key !== "Escape" || panel.hidden) return;
    if (panel.contains(document.activeElement)) trigger.focus();
    set(false);
  },
};
// nav.js swaps the page out without unloading it, and runs this file again on the next visit.
const gone = new AbortController();
for (const [type, handle] of Object.entries(listeners)) {
  document.addEventListener(type, (ev) => (trigger.isConnected ? handle(ev) : gone.abort()), { signal: gone.signal });
}
