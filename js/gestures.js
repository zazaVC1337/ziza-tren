/* Жесты главного экрана: свайп между днями, долгое нажатие и диалог завершения дня. */

import {
  SWIPE_THRESHOLD_PX,
  SWIPE_WIDTH_RATIO,
  SWIPE_ANIMATION_MS,
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
  TEXT,
} from './constants.js';

export {
  SWIPE_THRESHOLD_PX,
  SWIPE_WIDTH_RATIO,
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
};

// Чистое решение о переключении дня по параметрам завершённого жеста.
export function resolveSwipe({ dx, dy, width }) {
  if (!(width > 0)) {
    return null;
  }
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX <= absY) {
    return null;
  }
  const farEnough = absX > SWIPE_THRESHOLD_PX || absX > width * SWIPE_WIDTH_RATIO;
  if (!farEnough) {
    return null;
  }
  return dx < 0 ? 'next' : 'prev';
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isInteractiveTarget(target) {
  if (!target || typeof target.closest !== 'function') {
    return false;
  }
  return Boolean(target.closest(
    'button, input, select, textarea, a, label, [role="button"], [contenteditable="true"], .facts, .modal, dialog, .settings-button, .finish-button',
  ));
}

/*
 * Свайп по главному экрану.
 * onNavigate(direction) вызывается один раз после анимации ухода влево/вправо
 * и должен вернуть true при успешном переключении дня.
 */
export function initSwipe({ surface, canStart, isBlocked, onNavigate }) {
  if (!surface) {
    return { destroy() {} };
  }

  let active = null;

  function resetStyle() {
    // Мгновенный сброс без обратной анимации: сначала фиксируем transition: none,
    // затем убираем сдвиг и возвращаем стилевую transition уже в спокойном состоянии.
    surface.style.transition = 'none';
    surface.style.transform = '';
    surface.getBoundingClientRect();
    surface.style.transition = '';
    surface.classList.remove('is-dragging');
  }

  function cancelActive() {
    if (!active) {
      return;
    }
    if (active.pointerId !== null && typeof surface.releasePointerCapture === 'function') {
      try {
        surface.releasePointerCapture(active.pointerId);
      } catch {
        // Захват мог быть уже снят браузером.
      }
    }
    active = null;
    resetStyle();
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (active) {
      // Мультитач: второй палец отменяет жест.
      cancelActive();
      return;
    }
    if (isBlocked && isBlocked()) {
      return;
    }
    if (isInteractiveTarget(event.target)) {
      return;
    }
    if (canStart && !canStart(event)) {
      return;
    }

    active = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      axis: null,
      moved: false,
    };
  }

  function onPointerMove(event) {
    if (!active || event.pointerId !== active.pointerId) {
      return;
    }
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    active.lastX = event.clientX;
    active.lastY = event.clientY;

    if (active.axis === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        return;
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        active.axis = 'x';
        surface.classList.add('is-dragging');
        try {
          surface.setPointerCapture(event.pointerId);
        } catch {
          // Захват не критичен для жеста.
        }
      } else {
        active.axis = 'y';
        return;
      }
    }

    if (active.axis !== 'x') {
      return;
    }
    active.moved = true;
    surface.style.transition = 'none';
    surface.style.transform = `translate3d(${dx}px, 0, 0)`;
  }

  function finishGesture(event, cancelled) {
    if (!active || event.pointerId !== active.pointerId) {
      return;
    }
    const gesture = active;
    active = null;

    if (gesture.pointerId !== null && typeof surface.releasePointerCapture === 'function') {
      try {
        surface.releasePointerCapture(gesture.pointerId);
      } catch {
        // Захват мог быть уже снят.
      }
    }

    surface.classList.remove('is-dragging');

    if (cancelled || gesture.axis !== 'x' || !gesture.moved) {
      resetStyle();
      return;
    }

    const dx = gesture.lastX - gesture.startX;
    const dy = gesture.lastY - gesture.startY;
    const width = surface.clientWidth || window.innerWidth;
    const direction = resolveSwipe({ dx, dy, width });
    const reduced = prefersReducedMotion();
    const duration = reduced ? 0 : SWIPE_ANIMATION_MS;

    if (!direction) {
      if (reduced) {
        resetStyle();
        return;
      }
      // Возврат на место.
      surface.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      surface.style.transform = 'translate3d(0, 0, 0)';
      window.setTimeout(() => {
        resetStyle();
      }, duration + 20);
      return;
    }

    const delta = direction === 'next' ? -1 : 1;
    const offset = delta * Math.max(window.innerWidth, width);

    const commit = () => {
      let switched = false;
      try {
        switched = typeof onNavigate === 'function' && onNavigate(direction) === true;
      } catch {
        switched = false;
      }
      if (!switched) {
        resetStyle();
        return;
      }
      // Новая дата уже отрисована: возвращаем слой с противоположной стороны и плавно ставим на место.
      if (reduced) {
        resetStyle();
        return;
      }
      surface.style.transition = 'none';
      surface.style.transform = `translate3d(${-offset}px, 0, 0)`;
      surface.getBoundingClientRect();
      surface.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      surface.style.transform = 'translate3d(0, 0, 0)';
      window.setTimeout(() => {
        if (!active) {
          resetStyle();
        }
      }, duration + 20);
    };

    if (reduced) {
      surface.style.transition = 'none';
      surface.style.transform = `translate3d(${offset}px, 0, 0)`;
      commit();
      return;
    }

    surface.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    surface.style.transform = `translate3d(${offset}px, 0, 0)`;
    window.setTimeout(commit, duration);
  }

  function onPointerUp(event) {
    finishGesture(event, false);
  }

  function onPointerCancel(event) {
    finishGesture(event, true);
  }

  function onLostCapture(event) {
    if (active && event.pointerId === active.pointerId && active.axis === 'x') {
      // Потеря захвата не должна оставлять слой смещённым.
      cancelActive();
    }
  }

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerUp);
  surface.addEventListener('pointercancel', onPointerCancel);
  surface.addEventListener('lostpointercapture', onLostCapture);

  return {
    cancel() {
      cancelActive();
    },
    destroy() {
      cancelActive();
      surface.removeEventListener('pointerdown', onPointerDown);
      surface.removeEventListener('pointermove', onPointerMove);
      surface.removeEventListener('pointerup', onPointerUp);
      surface.removeEventListener('pointercancel', onPointerCancel);
      surface.removeEventListener('lostpointercapture', onLostCapture);
    },
  };
}

/*
 * Долгое нажатие на название дня.
 * onLongPress вызывается один раз, если палец/кнопка удерживались не меньше LONG_PRESS_MS
 * без смещения больше LONG_PRESS_TOLERANCE_PX.
 */
export function initLongPress({ element, isBlocked, onLongPress }) {
  if (!element) {
    return { destroy() {} };
  }

  let press = null;
  let suppressClickUntil = 0;
  let triggered = false;

  function clearPress() {
    if (press && press.timer !== null) {
      window.clearTimeout(press.timer);
    }
    press = null;
  }

  function trigger() {
    const current = press;
    if (!current) {
      return;
    }
    press = null;
    if (current.pointerId !== null && typeof element.releasePointerCapture === 'function') {
      try {
        element.releasePointerCapture(current.pointerId);
      } catch {
        // Захват не критичен.
      }
    }
    if (isBlocked && isBlocked()) {
      return;
    }
    triggered = true;
    suppressClickUntil = Date.now() + 1000;
    element.classList.add('is-long-press');
    onLongPress();
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (press) {
      // Второй палец отменяет удержание.
      cancel();
      return;
    }
    if (isBlocked && isBlocked()) {
      return;
    }
    if (event.target !== element && !element.contains(event.target)) {
      return;
    }
    if (isInteractiveTarget(event.target)) {
      return;
    }

    triggered = false;
    press = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      timer: null,
    };
    const pointerId = event.pointerId;
    press.timer = window.setTimeout(() => {
      if (press && press.pointerId === pointerId) {
        trigger();
      }
    }, LONG_PRESS_MS);
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // Захват не критичен.
    }
  }

  function onPointerMove(event) {
    if (!press || event.pointerId !== press.pointerId) {
      return;
    }
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    if (Math.hypot(dx, dy) > LONG_PRESS_TOLERANCE_PX) {
      cancel();
    }
  }

  function cancel() {
    clearPress();
    element.classList.remove('is-long-press');
  }

  function onPointerUp(event) {
    if (!press || event.pointerId !== press.pointerId) {
      return;
    }
    cancel();
  }

  function onPointerCancel() {
    cancel();
  }

  function onPointerLeave() {
    if (press) {
      cancel();
    }
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onTouchStart(event) {
    if (event.touches && event.touches.length > 1) {
      cancel();
    }
  }

  function onTouchMove() {
    // Движение обрабатывается pointermove; здесь только страховка для браузеров без pointer events.
    if (press) {
      cancel();
    }
  }

  function onClick(event) {
    if (triggered || Date.now() < suppressClickUntil) {
      triggered = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function onScrollOrVisibility() {
    if (press) {
      cancel();
    }
  }

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerCancel);
  element.addEventListener('pointerleave', onPointerLeave);
  element.addEventListener('contextmenu', onContextMenu);
  element.addEventListener('touchstart', onTouchStart, { passive: true });
  element.addEventListener('touchmove', onTouchMove, { passive: true });
  element.addEventListener('click', onClick, true);
  window.addEventListener('scroll', onScrollOrVisibility, true);
  window.addEventListener('blur', onScrollOrVisibility);
  document.addEventListener('visibilitychange', onScrollOrVisibility);

  return {
    cancel,
    destroy() {
      clearPress();
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointercancel', onPointerCancel);
      element.removeEventListener('pointerleave', onPointerLeave);
      element.removeEventListener('contextmenu', onContextMenu);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('click', onClick, true);
      window.removeEventListener('scroll', onScrollOrVisibility, true);
      window.removeEventListener('blur', onScrollOrVisibility);
      document.removeEventListener('visibilitychange', onScrollOrVisibility);
    },
  };
}

function trapFocus(dialog, event) {
  const focusable = [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')]
    .filter((node) => !node.disabled && node.getClientRects().length > 0);
  if (focusable.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!dialog.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
    return;
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function createElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/*
 * Модальный диалог «Завершить день?».
 * onConfirm вызывается не более одного раза. Возвращает функцию принудительного закрытия.
 */
export function openFinishDayDialog({ opener, onConfirm, onClose }) {
  const root = document.getElementById('dialog-root');
  if (!root || root.querySelector('dialog[open]')) {
    return null;
  }

  const dialog = createElement('dialog', 'modal finish-dialog');
  dialog.setAttribute('aria-modal', 'true');

  const panel = createElement('div', 'modal__panel');
  const titleId = 'finish-day-title';
  const title = createElement('h2', 'modal__title', TEXT.finishDialogTitle);
  title.id = titleId;
  dialog.setAttribute('aria-labelledby', titleId);
  panel.append(title);
  panel.append(createElement('p', 'modal__text', TEXT.finishDialogText));

  const actions = createElement('div', 'modal__actions');
  const cancelButton = createElement('button', 'button button--ghost', TEXT.cancelAction);
  cancelButton.type = 'button';
  const confirmButton = createElement('button', 'button button--primary', TEXT.finishDialogConfirm);
  confirmButton.type = 'button';
  actions.append(cancelButton, confirmButton);
  panel.append(actions);
  dialog.append(panel);
  root.append(dialog);

  let closed = false;
  let confirmed = false;
  let pushedHistory = false;
  let backdropPressed = false;
  const openedAt = Date.now();

  const onPopState = () => {
    if (!closed) {
      close(false);
    }
  };

  function restoreFocus() {
    if (opener && opener.isConnected && typeof opener.focus === 'function') {
      opener.focus({ preventScroll: true });
    }
  }

  function close(viaHistoryBack) {
    if (closed) {
      return;
    }
    closed = true;
    window.removeEventListener('popstate', onPopState);
    try {
      if (dialog.open) {
        dialog.close();
      }
    } catch {
      // Диалог уже мог быть удалён.
    }
    dialog.remove();
    if (pushedHistory && !viaHistoryBack && history.state && history.state.workoutFinishDialog === true) {
      pushedHistory = false;
      history.back();
    }
    restoreFocus();
    if (typeof onClose === 'function') {
      onClose();
    }
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close(false);
  });
  dialog.addEventListener('pointerdown', (event) => {
    backdropPressed = event.target === dialog;
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) {
      backdropPressed = false;
      return;
    }
    // Отпускание пальца после долгого нажатия не должно закрывать только что открытый диалог.
    const fromBackdrop = backdropPressed || Date.now() - openedAt > 500;
    backdropPressed = false;
    if (fromBackdrop) {
      close(false);
    }
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(false);
    } else if (event.key === 'Tab') {
      trapFocus(dialog, event);
    }
  });
  cancelButton.addEventListener('click', () => close(false));
  confirmButton.addEventListener('click', () => {
    if (confirmed || closed) {
      return;
    }
    confirmed = true;
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    close(false);
    if (typeof onConfirm === 'function') {
      onConfirm();
    }
  });

  try {
    history.pushState({ workoutFinishDialog: true }, '', window.location.href);
    pushedHistory = true;
  } catch {
    pushedHistory = false;
  }
  window.addEventListener('popstate', onPopState);

  dialog.showModal();
  cancelButton.focus();

  return {
    close() {
      close(false);
    },
    isOpen() {
      return !closed;
    },
  };
}
