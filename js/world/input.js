// Pointer tap-to-move and tap-to-interact raycaster for both mouse and touchscreens.

import * as THREE from 'three';

const TAP_MAX_DRAG_PX = 14;

function findInteractable(obj) {
  let curr = obj;
  while (curr) {
    if (curr.userData && curr.userData.interact) {
      return { interact: curr.userData.interact, root: curr };
    }
    curr = curr.parent;
  }
  return null;
}

function findHoverSign(obj) {
  let curr = obj;
  while (curr) {
    if (curr.userData && curr.userData.hoverSign) {
      return curr.userData.hoverSign;
    }
    curr = curr.parent;
  }
  return null;
}

export function attachWorldInput(
  canvas,
  { camera, ground, getInteractables, getHoverables, onGroundTap, onInteractTap, onHoverSign, onWheelZoom },
) {
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  let enabled = true;
  let downPos = null;
  let activePointerId = null;
  let lastHoverCheck = 0;
  let lastHoverId = null;

  function handlePointerMove(ev) {
    if (!enabled || ev.pointerType !== 'mouse' || typeof onHoverSign !== 'function') return;
    const now = performance.now();
    if (now - lastHoverCheck < 60) return;
    lastHoverCheck = now;

    const hoverables = (getHoverables?.() || []).filter((obj) => obj && obj.visible);
    if (hoverables.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const hits = raycaster.intersectObjects(hoverables, true);
    const sign = hits.length > 0 ? findHoverSign(hits[0].object) : null;
    const nextId = sign ? sign.id : null;
    if (nextId !== lastHoverId || sign) {
      lastHoverId = nextId;
      onHoverSign(sign, ev.clientX, ev.clientY);
    }
  }

  function handlePointerLeave() {
    if (lastHoverId !== null) {
      lastHoverId = null;
      onHoverSign?.(null, 0, 0);
    }
  }

  function handlePointerDown(ev) {
    if (!enabled) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    activePointerId = ev.pointerId;
    downPos = { x: ev.clientX, y: ev.clientY };
  }

  function handlePointerUp(ev) {
    if (!enabled || !downPos || ev.pointerId !== activePointerId) {
      downPos = null;
      activePointerId = null;
      return;
    }

    const dx = ev.clientX - downPos.x;
    const dy = ev.clientY - downPos.y;
    downPos = null;
    activePointerId = null;

    if (Math.hypot(dx, dy) > TAP_MAX_DRAG_PX) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);

    const interactables = (getInteractables?.() || []).filter((obj) => obj && obj.visible);
    if (interactables.length > 0) {
      const hits = raycaster.intersectObjects(interactables, true);
      for (const hit of hits) {
        if (!hit.object.visible && !hit.object.parent?.visible) continue;
        const found = findInteractable(hit.object);
        if (found && found.root.visible) {
          onInteractTap?.(found.interact, found.root.position.clone());
          return;
        }
      }
    }

    if (ground) {
      const groundHits = raycaster.intersectObject(ground, false);
      if (groundHits.length > 0) {
        onGroundTap?.(groundHits[0].point.clone());
      }
    }
  }

  function handlePointerCancel() {
    downPos = null;
    activePointerId = null;
  }

  function handleWheel(ev) {
    if (!enabled || typeof onWheelZoom !== 'function') return;
    if (!Number.isFinite(ev.deltaY) || ev.deltaY === 0) return;
    ev.preventDefault();
    onWheelZoom(ev.deltaY);
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('wheel', handleWheel, { passive: false });

  return {
    setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      if (!enabled) {
        downPos = null;
        activePointerId = null;
        handlePointerLeave();
      }
    },
    dispose() {
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerCancel);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('wheel', handleWheel);
    },
  };
}
