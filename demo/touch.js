// In an offset sandbox frame, Chrome can dispatch a tap's synthetic click
// above the button that received the touch. Only handle stationary button taps.
let pending;
document.addEventListener(
  "touchstart",
  (event) => {
    const button = event.target.closest("button");
    pending = button && event.touches.length === 1 ? button : null;
  },
  { passive: true },
);
function cancelTap() {
  pending = null;
}
document.addEventListener("touchmove", cancelTap, { passive: true });
document.addEventListener("touchcancel", cancelTap);
document.addEventListener(
  "touchend",
  (event) => {
    const button = pending;
    cancelTap();
    if (
      !button ||
      !event.cancelable ||
      event.touches.length ||
      !button.contains(event.target)
    )
      return;
    event.preventDefault();
    button.focus({ preventScroll: true });
    button.click();
  },
  { passive: false },
);
