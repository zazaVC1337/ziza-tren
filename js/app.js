/* Точка входа приложения: загрузка состояния, отрисовка, переключение дней, жесты и завершение дня. */

import { TEXT, FINISH_LOCK_MS } from './constants.js';
import { loadState, saveState, createInitialState } from './state.js';
import {
  renderScreen,
  setRenderActions,
  showLoadError,
  showWriteError,
  clearMessage,
} from './render.js';
import { advanceDay, shiftDay } from './progression.js';
import { initSwipe, initLongPress, openFinishDayDialog } from './gestures.js';
import { openSettings, applyTmUpdate, appendExercise } from './settings.js';
import { serializeBackup } from './backup.js';

const SERVICE_WORKER_URL = './sw.js';
const SERVICE_WORKER_SCOPE = './';

let currentState = null;
let finishLocked = false;
let finishUnlockTimer = null;
let dialogController = null;
let settingsController = null;
// Признак повреждённой записи localStorage: состояние не загружено, но импорт бэкапа из настроек доступен.
let hasCorruptRecord = false;

function isDialogOpen() {
  return Boolean(document.querySelector('dialog[open]')) || Boolean(dialogController);
}

function isSettingsOpen() {
  const root = document.getElementById('settings-root');
  if (!root) {
    return false;
  }
  return Boolean(settingsController) || Boolean(root.querySelector('dialog[open]'));
}

// Переключение дней и завершение недоступны при открытом диалоге/настройках и во время перехода.
function isInteractionBlocked() {
  return finishLocked || isDialogOpen() || isSettingsOpen();
}

/*
 * Схема изменения состояния: вычислить новое → сохранить → при успехе применить и отрисовать,
 * при ошибке показать сообщение и оставить прежнее состояние.
 */
function commitState(nextState, errorTitle = TEXT.saveErrorTitle, options = {}) {
  const saved = saveState(nextState);
  if (!saved.ok) {
    showWriteError(errorTitle, saved.error);
    return false;
  }

  currentState = nextState;
  clearMessage();
  if (options.render !== false) {
    renderScreen(currentState);
  }
  return true;
}

function initializeApp() {
  const loaded = loadState();

  if (loaded.status === 'ok') {
    currentState = loaded.state;
    clearMessage();
    renderScreen(currentState);
    return;
  }

  if (loaded.status === 'empty') {
    const initial = createInitialState();
    if (!commitState(initial, TEXT.initialSaveErrorTitle)) {
      // Записать начальное состояние не удалось, но показать его можно: оно ещё не сохранено.
      currentState = initial;
      renderScreen(initial);
    }
    return;
  }

  // Повреждённая запись не перезаписывается, фиктивное состояние не отрисовывается.
  hasCorruptRecord = true;
  showLoadError(TEXT.loadErrorTitle, `${loaded.error} ${TEXT.corruptDataSuffix}`);
}

// Ручное переключение дня по кольцу: меняет только day, без прогрессии и смены недели/цикла/ТМ.
function navigateDay(delta) {
  if (!currentState || isInteractionBlocked()) {
    return false;
  }
  const next = JSON.parse(JSON.stringify(currentState));
  next.day = shiftDay(currentState.day, delta);
  return commitState(next, TEXT.saveErrorTitle);
}

function setFinishDisabled(disabled) {
  const button = document.getElementById('finish-day-button');
  if (button) {
    button.disabled = disabled;
  }
}

function finishDay() {
  if (!currentState || isInteractionBlocked()) {
    return false;
  }
  finishLocked = true;
  setFinishDisabled(true);
  let committed = false;
  try {
    const next = advanceDay(currentState);
    committed = commitState(next, TEXT.saveErrorTitle);
  } finally {
    if (finishUnlockTimer !== null) {
      window.clearTimeout(finishUnlockTimer);
    }
    finishUnlockTimer = window.setTimeout(() => {
      finishUnlockTimer = null;
      finishLocked = false;
      setFinishDisabled(false);
    }, FINISH_LOCK_MS);
  }
  return committed;
}

function openFinishDialog() {
  if (isInteractionBlocked() || !currentState) {
    return;
  }
  const opener = document.getElementById('day-name');
  dialogController = openFinishDayDialog({
    opener,
    onConfirm: () => {
      finishDay();
    },
    onClose: () => {
      dialogController = null;
    },
  });
}

// Экран настроек: изменения ТМ, добавление упражнения и импорт сохраняются через commitState.
function openSettingsScreen() {
  if (isInteractionBlocked()) {
    return;
  }
  if (!currentState && !hasCorruptRecord) {
    return;
  }
  const opener = document.getElementById('settings-button');
  settingsController = openSettings({
    getState: () => currentState,
    opener,
    onClose: () => {
      settingsController = null;
    },
    onSaveTm: (values) => {
      const next = applyTmUpdate(currentState, values);
      if (!commitState(next, TEXT.saveErrorTitle)) {
        return { ok: false, formError: TEXT.settingsSaveError };
      }
      return { ok: true };
    },
    onAddExercise: (values) => {
      const result = appendExercise(currentState, values);
      if (!result.ok) {
        return result;
      }
      if (!commitState(result.state, TEXT.saveErrorTitle)) {
        return { ok: false, formError: TEXT.settingsSaveError };
      }
      return { ok: true };
    },
    onExport: () => (currentState ? serializeBackup(currentState) : null),
    onImport: (importedState) => {
      // Импорт заменяет состояние целиком и атомарно; при ошибке записи прежние данные не меняются.
      if (!commitState(importedState, TEXT.saveErrorTitle)) {
        return { ok: false, formError: TEXT.settingsSaveError };
      }
      hasCorruptRecord = false;
      return { ok: true };
    },
  });
}

function bindDayControls() {
  const prevButton = document.getElementById('prev-day-button');
  const nextButton = document.getElementById('next-day-button');
  const finishButton = document.getElementById('finish-day-button');
  const settingsButton = document.getElementById('settings-button');

  if (settingsButton) {
    settingsButton.addEventListener('click', () => {
      openSettingsScreen();
    });
  }

  if (prevButton) {
    prevButton.addEventListener('click', () => {
      navigateDay(-1);
    });
  }
  if (nextButton) {
    nextButton.addEventListener('click', () => {
      navigateDay(1);
    });
  }
  if (finishButton) {
    // Только click: касание синтезирует один click, поэтому двойного срабатывания touch/click нет.
    finishButton.addEventListener('click', () => {
      finishDay();
    });
  }
}

function bindGestures() {
  const surface = document.getElementById('day-view');
  const dayName = document.getElementById('day-name');

  initSwipe({
    surface,
    isBlocked: isInteractionBlocked,
    onNavigate: (direction) => navigateDay(direction === 'next' ? 1 : -1),
  });

  initLongPress({
    element: dayName,
    isBlocked: isInteractionBlocked,
    onLongPress: openFinishDialog,
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker) {
    return;
  }

  if (typeof navigator.serviceWorker.register !== 'function') {
    return;
  }

  // Ошибка регистрации не должна ломать основной сценарий: приложение продолжает работать онлайн.
  navigator.serviceWorker
    .register(SERVICE_WORKER_URL, { scope: SERVICE_WORKER_SCOPE })
    .catch((error) => {
      console.error('Не удалось зарегистрировать Service Worker:', error);
    });
}

setRenderActions({
  getState: () => currentState,
  commitState: (nextState, errorTitle, options) => commitState(nextState, errorTitle, options),
});

bindDayControls();
bindGestures();
initializeApp();

if (document.readyState === 'complete') {
  registerServiceWorker();
} else {
  window.addEventListener('load', registerServiceWorker, { once: true });
}

export { currentState, commitState };
