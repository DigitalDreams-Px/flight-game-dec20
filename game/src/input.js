// Keyboard and mouse input. Keys are tracked as a set so combinations (banking
// while climbing, throttle while dropping) all work at once; holding the mouse
// and dragging steers like a stick.

export function createInput(canvas, hooks) {
  const keys = new Set();
  const state = { pitch: 0, bank: 0, throttle: 0 };
  let drag = null;

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space') hooks.onDrop();
    if (event.code === 'Enter') hooks.onConfirm();
    if (event.code === 'KeyC') hooks.onCamera();
    if (event.code === 'KeyP' || event.code === 'Escape') hooks.onPause();
    if (event.code === 'KeyM') hooks.onMute();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) drag.moved = true;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
  });
  canvas.addEventListener('pointerup', () => {
    if (drag && !drag.moved) hooks.onClick();
    drag = null;
  });

  function read() {
    let pitch = 0;
    let bank = 0;
    let throttle = 0;
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) bank += 1;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) bank -= 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR')) throttle += 1;
    if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyF')) throttle -= 1;
    if (drag && drag.moved) {
      bank += Math.max(-1, Math.min(1, (drag.dx || 0) / 130));
      pitch += Math.max(-1, Math.min(1, -(drag.dy || 0) / 130));
    }
    state.pitch = Math.max(-1, Math.min(1, pitch));
    state.bank = Math.max(-1, Math.min(1, bank));
    state.throttle = throttle;
    return state;
  }

  return { read };
}
