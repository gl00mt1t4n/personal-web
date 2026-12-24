const POINTER_IDLE_HOLD_MS = 2000;
const POINTER_IDLE_DECAY_MS = 900;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function createPointerController({
  canvas,
  getAutoPointer,
  onInteract,
  onMoveFrame,
}) {
  const target = {
    x: 0.5,
    y: 0.5,
    down: false,
    active: false,
    lastInputMs: -Infinity,
  };

  const spring = {
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    down: 0,
    active: false,
  };

  let pendingFrameId = null;

  function resolveAuto(seconds) {
    const auto = getAutoPointer(seconds);
    return {
      x: Number.isFinite(auto?.x) ? auto.x : 0.5,
      y: Number.isFinite(auto?.y) ? auto.y : 0.5,
      vx: Number.isFinite(auto?.vx) ? auto.vx : 0,
      vy: Number.isFinite(auto?.vy) ? auto.vy : 0,
      down: auto?.down ? 1 : 0,
      active: false,
    };
  }

  function step(dt, seconds, nowMs = performance.now()) {
    const auto = resolveAuto(seconds);
    const idleMs = nowMs - target.lastInputMs;
    let userWeight = 0;

    if (target.down) {
      userWeight = 1;
    } else if (target.active && idleMs <= POINTER_IDLE_HOLD_MS) {
      userWeight = 1;
    } else if (target.active && idleMs < POINTER_IDLE_HOLD_MS + POINTER_IDLE_DECAY_MS) {
      const t = (idleMs - POINTER_IDLE_HOLD_MS) / POINTER_IDLE_DECAY_MS;
      userWeight = 1 - t * t * (3 - 2 * t);
    } else {
      target.active = false;
    }

    const tx = auto.x + (target.x - auto.x) * userWeight;
    const ty = auto.y + (target.y - auto.y) * userWeight;

    const safeDt = clamp(dt, 0.001, 0.05);
    const stiffness = 135;
    const damping = 16;
    const ax = (tx - spring.x) * stiffness - spring.vx * damping;
    const ay = (ty - spring.y) * stiffness - spring.vy * damping;

    spring.vx += ax * safeDt;
    spring.vy += ay * safeDt;
    spring.x = clamp01(spring.x + spring.vx * safeDt);
    spring.y = clamp01(spring.y + spring.vy * safeDt);
    spring.down = target.down ? 1 : 0;
    spring.active = userWeight > 0.01;

    return {
      x: spring.x,
      y: spring.y,
      vx: spring.vx,
      vy: spring.vy,
      down: spring.down,
      active: spring.active,
    };
  }

  function sample(seconds, nowMs = performance.now()) {
    if (target.active || target.down) {
      return step(1 / 60, seconds, nowMs);
    }
    return resolveAuto(seconds);
  }

  function scheduleMoveFrame() {
    if (pendingFrameId !== null || typeof onMoveFrame !== 'function') return;
    pendingFrameId = requestAnimationFrame(() => {
      pendingFrameId = null;
      onMoveFrame();
    });
  }

  function updateFromEvent(event) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    target.x = clamp01((event.clientX - rect.left) / rect.width);
    target.y = clamp01((event.clientY - rect.top) / rect.height);
    target.active = true;
    target.lastInputMs = performance.now();
  }

  function handlePointerDown(event) {
    target.down = true;
    updateFromEvent(event);
    onInteract?.(event);
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (err) {
        if (err?.name !== 'NotFoundError') {
          console.warn('[satz/pointer] setPointerCapture failed:', err);
        }
      }
    }
    scheduleMoveFrame();
  }

  function handlePointerMove(event) {
    updateFromEvent(event);
    if (target.down) {
      onInteract?.(event);
    }
    scheduleMoveFrame();
  }

  function handlePointerRelease() {
    target.down = false;
    target.lastInputMs = performance.now();
  }

  function handlePointerLeave() {
    if (!target.down) {
      target.lastInputMs = performance.now();
    }
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerRelease);
    canvas.addEventListener('pointercancel', handlePointerRelease);
    canvas.addEventListener('pointerleave', handlePointerLeave);
  }

  return {
    resolveAuto,
    step,
    sample,

    reset() {
      target.x = 0.5;
      target.y = 0.5;
      target.active = false;
      target.down = false;
      target.lastInputMs = -Infinity;
      spring.x = 0.5;
      spring.y = 0.5;
      spring.vx = 0;
      spring.vy = 0;
      spring.down = 0;
      spring.active = false;
    },

    dispose() {
      if (pendingFrameId !== null) {
        cancelAnimationFrame(pendingFrameId);
        pendingFrameId = null;
      }
      if (canvas) {
        canvas.removeEventListener('pointerdown', handlePointerDown);
        canvas.removeEventListener('pointermove', handlePointerMove);
        canvas.removeEventListener('pointerup', handlePointerRelease);
        canvas.removeEventListener('pointercancel', handlePointerRelease);
        canvas.removeEventListener('pointerleave', handlePointerLeave);
      }
    },
  };
}
