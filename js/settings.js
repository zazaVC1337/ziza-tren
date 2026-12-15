/* Настройки: чистые правила форм ТМ и добавления упражнения, экран настроек. */

import {
  EXERCISE_TYPES,
  LIMITS,
  NEW_EXERCISE_SETS,
  DEFAULT_EXERCISE_STEP_KG,
  TEXT,
} from './constants.js';
import { validateState } from './state.js';
import { parseBackup } from './backup.js';

const DECIMAL_PATTERN = /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
const DAY_PATTERN = /^[1-4]$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/;
const TM_KEYS = ['deadlift', 'bench', 'squat', 'press'];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function toThreeDecimals(value) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function parseDecimal(raw) {
  const text = String(raw ?? '').trim();
  if (!DECIMAL_PATTERN.test(text)) {
    return { ok: false };
  }
  const value = Number(text.replace(',', '.'));
  if (!Number.isFinite(value)) {
    return { ok: false };
  }
  return { ok: true, value: toThreeDecimals(value) };
}

// Ключ сравнения названий: без учёта регистра и лишних пробелов (как в state.js).
export function normalizeExerciseName(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/*
 * Проверяет четыре поля ТМ. Ошибки возвращаются по именам полей:
 * корректные значения других полей не сбрасываются.
 */
export function parseTmValues({ deadliftRaw, benchRaw, squatRaw, pressRaw }) {
  const rawByKey = { deadlift: deadliftRaw, bench: benchRaw, squat: squatRaw, press: pressRaw };
  const errors = {};
  const values = {};
  for (const key of TM_KEYS) {
    const parsed = parseDecimal(rawByKey[key]);
    if (!parsed.ok || parsed.value <= LIMITS.tmMinExclusive) {
      errors[key] = TEXT.tmError;
    } else {
      values[key] = parsed.value;
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, values };
}

// Новое состояние с заменёнными ТМ; добивка (веса, цели, факты) не изменяется.
export function applyTmUpdate(state, values) {
  const next = clone(state);
  next.tm = {
    deadlift: values.deadlift,
    bench: values.bench,
    squat: values.squat,
    press: values.press,
  };
  return next;
}

/*
 * Проверяет форму «Добавить упражнение» без обращения к состоянию.
 * Уникальность названия в дне проверяется в appendExercise.
 */
export function parseNewExerciseValues({ nameRaw, dayRaw, typeRaw, weightRaw }) {
  const errors = {};
  const values = {};

  const name = String(nameRaw ?? '').trim();
  if (
    name.length < 1
    || name.length > LIMITS.nameMaxLength
    || CONTROL_CHARS_PATTERN.test(name)
  ) {
    errors.name = TEXT.newExerciseNameError;
  } else {
    values.name = name;
  }

  const dayText = String(dayRaw ?? '').trim();
  if (!DAY_PATTERN.test(dayText)) {
    errors.day = TEXT.newExerciseDayError;
  } else {
    values.day = Number(dayText);
  }

  const typeKey = String(typeRaw ?? '').trim();
  if (!Object.prototype.hasOwnProperty.call(EXERCISE_TYPES, typeKey)) {
    errors.type = TEXT.newExerciseTypeError;
  } else {
    values.type = typeKey;
    values.range = { ...EXERCISE_TYPES[typeKey].range };
  }

  let weight = null;
  const weightText = String(weightRaw ?? '').trim();
  if (weightText !== '') {
    const parsed = parseDecimal(weightText);
    if (!parsed.ok || parsed.value < LIMITS.weightMin) {
      errors.weight = TEXT.newExerciseWeightError;
    } else {
      weight = parsed.value;
    }
  }
  values.weight = weight;

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, values };
}

/*
 * Добавляет упражнение в конец выбранного дня как обычную карточку.
 * Возвращает { ok: true, state } или { ok: false, errors } без изменения исходного состояния.
 */
export function appendExercise(state, values) {
  const nameKey = normalizeExerciseName(values.name);
  const duplicate = state.exercises.some(
    (exercise) => exercise.day === values.day && normalizeExerciseName(exercise.name) === nameKey,
  );
  if (duplicate) {
    return { ok: false, errors: { name: TEXT.duplicateExerciseError } };
  }

  const next = clone(state);
  // После добавления выбранным днём становится день упражнения, чтобы пользователь сразу увидел результат (ТЗ 2.11.4).
  next.day = values.day;
  const maxOrder = next.exercises
    .filter((exercise) => exercise.day === values.day)
    .reduce((max, exercise) => Math.max(max, exercise.order), 0);

  next.exercises.push({
    day: values.day,
    order: maxOrder + 1,
    group: null,
    name: values.name,
    sets: NEW_EXERCISE_SETS,
    range: { ...values.range },
    weight: values.weight,
    step: DEFAULT_EXERCISE_STEP_KG,
    target: values.range.min,
    actual: Array.from({ length: NEW_EXERCISE_SETS }, () => null),
  });

  const validation = validateState(next);
  if (!validation.ok) {
    return { ok: false, errors: { name: validation.error } };
  }
  return { ok: true, state: next };
}

// ---------- Экран настроек ----------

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

function formatValue(value) {
  return Object.is(value, -0) ? '0' : String(value);
}

function buildField(id, labelText, inputMode, value, placeholder) {
  const wrapper = createElement('div', 'field');
  const label = createElement('label', 'field__label', labelText);
  label.htmlFor = id;
  const input = createElement('input', 'field__input');
  input.id = id;
  input.type = 'text';
  input.inputMode = inputMode;
  input.autocomplete = 'off';
  input.value = value;
  if (placeholder !== undefined) {
    input.placeholder = placeholder;
  }
  wrapper.append(label, input);
  return { wrapper, input };
}

function buildSelect(id, labelText, options) {
  const wrapper = createElement('div', 'field');
  const label = createElement('label', 'field__label', labelText);
  label.htmlFor = id;
  const select = createElement('select', 'field__select');
  select.id = id;
  select.autocomplete = 'off';
  options.forEach(({ value, text }) => {
    const option = createElement('option', '', text);
    option.value = value;
    select.append(option);
  });
  wrapper.append(label, select);
  return { wrapper, select };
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

/*
 * Открывает экран настроек в модальном диалоге.
 * onSaveTm(values), onAddExercise(values) и onImport(state) возвращают { ok: true }
 * или { ok: false, errors?, formError? }; onExport() возвращает текст бэкапа.
 * Закрытие без сохранения состояние не меняет. При повреждённой записи хранилища
 * state равен null: секции ТМ и добавления скрыты, доступен только раздел «Бэкап».
 */
export function openSettings({ getState, onSaveTm, onAddExercise, onExport, onImport, opener, onClose }) {
  const root = document.getElementById('settings-root');
  if (!root || root.querySelector('dialog[open]') || document.querySelector('dialog[open]')) {
    return null;
  }
  const state = getState();
  const hasState = Boolean(state);

  const dialog = createElement('dialog', 'modal settings-modal');
  dialog.setAttribute('aria-modal', 'true');

  const panel = createElement('div', 'settings-panel');
  const titleId = 'settings-title';
  dialog.setAttribute('aria-labelledby', titleId);

  // Шапка: «Назад» и крестик — оба способа закрытия с областью не меньше 44×44.
  const header = createElement('header', 'settings-header');
  const backButton = createElement('button', 'button button--ghost settings-back', TEXT.settingsBack);
  backButton.type = 'button';
  const title = createElement('h2', 'settings-title', TEXT.settingsTitle);
  title.id = titleId;
  const closeButton = createElement('button', 'icon-button settings-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', TEXT.settingsClose);
  header.append(backButton, title, closeButton);
  panel.append(header);

  // ----- Секция «Изменить ТМ» -----
  const tmSection = createElement('section', 'settings-section');
  const tmHeadingId = 'settings-tm-title';
  const tmHeading = createElement('h3', 'settings-section__title', TEXT.tmSectionTitle);
  tmHeading.id = tmHeadingId;
  tmSection.setAttribute('aria-labelledby', tmHeadingId);
  const tmForm = createElement('form', 'settings-form');
  tmForm.id = 'tm-form';
  tmForm.noValidate = true;
  tmForm.setAttribute('novalidate', '');

  const tmFields = TM_KEYS.map((key) => {
    const id = `tm-${key}`;
    const field = buildField(
      id,
      `${TEXT.tmFieldLabels[key]}, кг`,
      'decimal',
      state ? formatValue(state.tm[key]) : '',
    );
    field.input.dataset.tmKey = key;
    tmForm.append(field.wrapper);
    return { key, input: field.input };
  });

  const tmErrorId = 'tm-form-error';
  const tmError = createElement('p', 'form-error');
  tmError.id = tmErrorId;
  tmError.setAttribute('role', 'alert');
  tmError.hidden = true;
  const tmStatus = createElement('p', 'form-status');
  tmStatus.id = 'tm-form-status';
  tmStatus.setAttribute('role', 'status');
  tmStatus.hidden = true;
  tmForm.append(tmError, tmStatus);

  const tmActions = createElement('div', 'modal__actions');
  const tmReset = createElement('button', 'button button--ghost', TEXT.cancelAction);
  tmReset.type = 'button';
  tmReset.id = 'tm-reset-button';
  const tmSubmit = createElement('button', 'button button--primary', TEXT.saveTmAction);
  tmSubmit.type = 'submit';
  tmSubmit.id = 'tm-submit-button';
  tmActions.append(tmReset, tmSubmit);
  tmForm.append(tmActions);
  tmSection.append(tmHeading, tmForm);
  panel.append(tmSection);

  // ----- Секция «Добавить упражнение» -----
  const addSection = createElement('section', 'settings-section');
  const addHeadingId = 'settings-add-title';
  const addHeading = createElement('h3', 'settings-section__title', TEXT.newExerciseSectionTitle);
  addHeading.id = addHeadingId;
  addSection.setAttribute('aria-labelledby', addHeadingId);
  const addForm = createElement('form', 'settings-form');
  addForm.id = 'add-exercise-form';
  addForm.noValidate = true;
  addForm.setAttribute('novalidate', '');

  const nameField = buildField(
    'new-exercise-name',
    TEXT.newExerciseNameLabel,
    'text',
    '',
  );
  nameField.input.autocomplete = 'off';
  const dayField = buildSelect(
    'new-exercise-day',
    TEXT.newExerciseDayLabel,
    [1, 2, 3, 4].map((day) => ({ value: String(day), text: `${TEXT.newExerciseDayOptionPrefix} ${day}` })),
  );
  dayField.select.value = String(state ? state.day : 1);
  const typeField = buildSelect(
    'new-exercise-type',
    TEXT.newExerciseTypeLabel,
    Object.entries(EXERCISE_TYPES).map(([key, type]) => ({
      value: key,
      text: `${type.label} (${type.range.min}–${type.range.max})`,
    })),
  );
  typeField.select.value = 'base';
  const weightField = buildField(
    'new-exercise-weight',
    TEXT.newExerciseWeightLabel,
    'decimal',
    '',
    TEXT.newExerciseWeightPlaceholder,
  );
  addForm.append(nameField.wrapper, dayField.wrapper, typeField.wrapper, weightField.wrapper);

  const addErrorId = 'add-form-error';
  const addError = createElement('p', 'form-error');
  addError.id = addErrorId;
  addError.setAttribute('role', 'alert');
  addError.hidden = true;
  const addStatus = createElement('p', 'form-status');
  addStatus.id = 'add-form-status';
  addStatus.setAttribute('role', 'status');
  addStatus.hidden = true;
  addForm.append(addError, addStatus);

  const addActions = createElement('div', 'modal__actions');
  const addReset = createElement('button', 'button button--ghost', TEXT.cancelAction);
  addReset.type = 'button';
  addReset.id = 'add-reset-button';
  const addSubmit = createElement('button', 'button button--primary', TEXT.addAction);
  addSubmit.type = 'submit';
  addSubmit.id = 'add-submit-button';
  addActions.append(addReset, addSubmit);
  addForm.append(addActions);
  addSection.append(addHeading, addForm);
  panel.append(addSection);

  // При повреждённой записи хранилища формы ТМ и добавления недоступны до восстановления.
  if (!hasState) {
    tmSection.hidden = true;
    addSection.hidden = true;
  }
  const corruptNote = createElement('p', 'settings-note', TEXT.backupCorruptNote);
  corruptNote.id = 'settings-corrupt-note';
  corruptNote.hidden = hasState;
  panel.append(corruptNote);

  // ----- Секция «Бэкап» -----
  const backupSection = createElement('section', 'settings-section');
  const backupHeadingId = 'settings-backup-title';
  const backupHeading = createElement('h3', 'settings-section__title', TEXT.backupSectionTitle);
  backupHeading.id = backupHeadingId;
  backupSection.setAttribute('aria-labelledby', backupHeadingId);

  const backupActions = createElement('div', 'backup-actions');
  const exportButton = createElement('button', 'button button--primary backup-actions__button', TEXT.backupExportAction);
  exportButton.type = 'button';
  exportButton.id = 'backup-export-button';
  exportButton.disabled = !hasState || typeof onExport !== 'function';
  const importToggle = createElement('button', 'button button--ghost backup-actions__button', TEXT.backupImportAction);
  importToggle.type = 'button';
  importToggle.id = 'backup-import-toggle';
  backupActions.append(exportButton, importToggle);
  backupSection.append(backupHeading, backupActions);

  // Подтверждение копирования или резервное поле для ручного копирования.
  const exportStatus = createElement('p', 'form-status');
  exportStatus.id = 'backup-export-status';
  exportStatus.setAttribute('role', 'status');
  exportStatus.hidden = true;
  const exportFallback = createElement('div', 'field backup-fallback');
  exportFallback.id = 'backup-export-fallback';
  exportFallback.hidden = true;
  const exportFallbackLabel = createElement('label', 'field__label', TEXT.backupTextLabel);
  exportFallbackLabel.htmlFor = 'backup-export-text';
  const exportText = createElement('textarea', 'field__textarea backup-textarea');
  exportText.id = 'backup-export-text';
  exportText.readOnly = true;
  exportText.rows = 8;
  exportText.spellcheck = false;
  exportText.autocomplete = 'off';
  exportFallback.append(exportFallbackLabel, exportText);
  backupSection.append(exportStatus, exportFallback);

  // Панель импорта скрыта до явного нажатия «Импортировать»; буфер сам не читается.
  const importForm = createElement('form', 'settings-form backup-import');
  importForm.id = 'backup-import-form';
  importForm.hidden = true;
  importForm.noValidate = true;
  importForm.setAttribute('novalidate', '');
  const importTextWrap = createElement('div', 'field');
  const importTextLabel = createElement('label', 'field__label', TEXT.backupImportTextLabel);
  importTextLabel.htmlFor = 'backup-import-text';
  const importText = createElement('textarea', 'field__textarea backup-textarea');
  importText.id = 'backup-import-text';
  importText.rows = 8;
  importText.placeholder = TEXT.backupImportPlaceholder;
  importText.spellcheck = false;
  importText.autocomplete = 'off';
  importTextWrap.append(importTextLabel, importText);
  const importError = createElement('p', 'form-error');
  importError.id = 'backup-import-error';
  importError.setAttribute('role', 'alert');
  importError.hidden = true;
  const importActions = createElement('div', 'modal__actions');
  const pasteButton = createElement('button', 'button button--ghost', TEXT.backupPasteAction);
  pasteButton.type = 'button';
  pasteButton.id = 'backup-paste-button';
  const importSubmit = createElement('button', 'button button--primary', TEXT.backupCheckAction);
  importSubmit.type = 'submit';
  importSubmit.id = 'backup-import-submit';
  importActions.append(pasteButton, importSubmit);
  importForm.append(importTextWrap, importError, importActions);

  // Подтверждение замены текущих данных после успешной проверки текста.
  const confirmBox = createElement('div', 'backup-confirm');
  confirmBox.id = 'backup-confirm';
  confirmBox.hidden = true;
  const confirmTextBox = createElement('p', 'backup-confirm__text', TEXT.backupConfirmText);
  confirmTextBox.id = 'backup-confirm-text';
  const confirmActions = createElement('div', 'modal__actions backup-confirm__actions');
  const confirmCancel = createElement('button', 'button button--ghost', TEXT.cancelAction);
  confirmCancel.type = 'button';
  confirmCancel.id = 'backup-confirm-cancel';
  const confirmApply = createElement('button', 'button button--primary', TEXT.backupConfirmAction);
  confirmApply.type = 'button';
  confirmApply.id = 'backup-confirm-apply';
  confirmActions.append(confirmCancel, confirmApply);
  confirmBox.append(confirmTextBox, confirmActions);

  backupSection.append(importForm, confirmBox);
  panel.append(backupSection);

  dialog.append(panel);
  root.append(dialog);

  let closed = false;
  let pushedHistory = false;
  let backdropPressed = false;

  function clearFieldError(input) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }

  // ----- ТМ -----
  function allTmValid() {
    return tmFields.every(({ input }) => input.getAttribute('aria-invalid') !== 'true');
  }

  function setTmValuesFromState() {
    const current = getState();
    if (!current) {
      return;
    }
    tmFields.forEach(({ key, input }) => {
      input.value = formatValue(current.tm[key]);
      clearFieldError(input);
    });
    tmError.textContent = '';
    tmError.hidden = true;
  }

  function clearTmError() {
    tmError.textContent = '';
    tmError.hidden = true;
  }

  function showTmErrors(errors) {
    const parts = [];
    tmFields.forEach(({ key, input }) => {
      if (errors[key]) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', tmErrorId);
        parts.push(`${TEXT.tmFieldLabels[key]}: ${errors[key]}`);
      } else {
        clearFieldError(input);
      }
    });
    tmError.textContent = parts.join(' ');
    tmError.hidden = false;
    tmStatus.hidden = true;
    tmStatus.textContent = '';
  }

  tmFields.forEach(({ input }) => {
    input.addEventListener('input', () => {
      clearFieldError(input);
      if (allTmValid()) {
        clearTmError();
      }
      tmStatus.hidden = true;
      tmStatus.textContent = '';
    });
  });

  tmForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const raw = {};
    tmFields.forEach(({ key, input }) => {
      raw[`${key}Raw`] = input.value;
    });
    const parsed = parseTmValues(raw);
    if (!parsed.ok) {
      showTmErrors(parsed.errors);
      const firstInvalid = tmFields.find(({ key }) => parsed.errors[key]);
      if (firstInvalid) {
        firstInvalid.input.focus();
      }
      return;
    }
    clearTmError();
    tmFields.forEach(({ input }) => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
    const result = onSaveTm(parsed.values);
    if (!result || !result.ok) {
      tmStatus.hidden = true;
      tmError.textContent = (result && result.formError) || TEXT.settingsSaveError;
      tmError.hidden = false;
      return;
    }
    tmStatus.textContent = TEXT.tmSavedMessage;
    tmStatus.hidden = false;
  });

  tmReset.addEventListener('click', () => {
    if (closed) {
      return;
    }
    setTmValuesFromState();
    tmStatus.hidden = true;
    tmStatus.textContent = '';
  });

  // ----- Добавить упражнение -----
  const addFields = [
    ['name', nameField.input],
    ['day', dayField.select],
    ['type', typeField.select],
    ['weight', weightField.input],
  ];

  function clearAddError() {
    addError.textContent = '';
    addError.hidden = true;
  }

  function showAddErrors(errors) {
    const parts = [];
    addFields.forEach(([key, input]) => {
      if (errors[key]) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', addErrorId);
        parts.push(errors[key]);
      } else {
        clearFieldError(input);
      }
    });
    addError.textContent = parts.join(' ');
    addError.hidden = false;
    addStatus.hidden = true;
    addStatus.textContent = '';
  }

  function clearAddFieldError(input) {
    clearFieldError(input);
    if (addFields.every(([, field]) => field.getAttribute('aria-invalid') !== 'true')) {
      clearAddError();
    }
    addStatus.hidden = true;
    addStatus.textContent = '';
  }

  addFields.forEach(([, input]) => {
    input.addEventListener('input', () => clearAddFieldError(input));
    input.addEventListener('change', () => clearAddFieldError(input));
  });

  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseNewExerciseValues({
      nameRaw: nameField.input.value,
      dayRaw: dayField.select.value,
      typeRaw: typeField.select.value,
      weightRaw: weightField.input.value,
    });
    if (!parsed.ok) {
      showAddErrors(parsed.errors);
      const firstInvalid = addFields.find(([key]) => parsed.errors[key]);
      if (firstInvalid) {
        firstInvalid[1].focus();
      }
      return;
    }
    addFields.forEach(([, input]) => clearFieldError(input));
    clearAddError();
    const result = onAddExercise(parsed.values);
    if (!result || !result.ok) {
      if (result && result.errors && Object.keys(result.errors).length > 0) {
        showAddErrors(result.errors);
        const firstInvalid = addFields.find(([key]) => result.errors[key]);
        if (firstInvalid) {
          firstInvalid[1].focus();
        }
      } else {
        addError.textContent = (result && result.formError) || TEXT.settingsSaveError;
        addError.hidden = false;
      }
      addStatus.hidden = true;
      addStatus.textContent = '';
      return;
    }
    nameField.input.value = '';
    weightField.input.value = '';
    addStatus.textContent = TEXT.exerciseAddedMessage;
    addStatus.hidden = false;
    nameField.input.focus();
  });

  addReset.addEventListener('click', () => {
    if (closed) {
      return;
    }
    nameField.input.value = '';
    weightField.input.value = '';
    dayField.select.value = String(getState().day);
    typeField.select.value = 'base';
    addFields.forEach(([, input]) => clearFieldError(input));
    clearAddError();
    addStatus.hidden = true;
    addStatus.textContent = '';
  });

  // ----- Бэкап: экспорт -----
  function showExportFallback(text) {
    exportText.value = text;
    exportFallback.hidden = false;
    exportStatus.textContent = TEXT.backupCopyFallbackMessage;
    exportStatus.hidden = false;
    // Резервное поле получает фокус и выделяется, чтобы текст можно было скопировать вручную.
    exportText.focus();
    try {
      exportText.select();
    } catch {
      // Выделение недоступно — поле всё равно можно выделить вручную.
    }
  }

  exportButton.addEventListener('click', async () => {
    if (closed) {
      return;
    }
    let text = null;
    try {
      text = typeof onExport === 'function' ? onExport() : null;
    } catch {
      text = null;
    }
    if (typeof text !== 'string' || text.length === 0) {
      exportFallback.hidden = true;
      exportText.value = '';
      exportStatus.textContent = TEXT.backupCopyFallbackMessage;
      exportStatus.hidden = false;
      return;
    }
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== 'function') {
      showExportFallback(text);
      return;
    }
    try {
      await clipboard.writeText(text);
      if (closed) {
        return;
      }
      exportFallback.hidden = true;
      exportText.value = '';
      exportStatus.textContent = TEXT.backupCopiedMessage;
      exportStatus.hidden = false;
    } catch {
      if (closed) {
        return;
      }
      showExportFallback(text);
    }
  });

  // ----- Бэкап: импорт -----
  let pendingImportState = null;

  function clearImportConfirmation() {
    confirmBox.hidden = true;
    pendingImportState = null;
  }

  function showImportError(message) {
    importError.textContent = message;
    importError.hidden = false;
    clearImportConfirmation();
  }

  function clearImportError() {
    importError.textContent = '';
    importError.hidden = true;
  }

  importToggle.addEventListener('click', () => {
    if (closed) {
      return;
    }
    importForm.hidden = false;
    importText.focus();
  });

  importText.addEventListener('input', () => {
    clearImportError();
    clearImportConfirmation();
  });

  pasteButton.addEventListener('click', async () => {
    if (closed) {
      return;
    }
    try {
      const clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.readText !== 'function') {
        throw new Error('Clipboard API недоступен');
      }
      // Чтение буфера выполняется только по явному нажатию «Вставить из буфера».
      const text = await clipboard.readText();
      if (closed) {
        return;
      }
      importText.value = typeof text === 'string' ? text : '';
      clearImportError();
      clearImportConfirmation();
      importText.focus();
    } catch {
      if (closed) {
        return;
      }
      importError.textContent = TEXT.backupPasteError;
      importError.hidden = false;
    }
  });

  importForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (closed) {
      return;
    }
    clearImportConfirmation();
    const raw = importText.value;
    if (raw.trim() === '') {
      showImportError(TEXT.backupEmptyError);
      importText.focus();
      return;
    }
    const parsed = parseBackup(raw);
    if (!parsed.ok) {
      showImportError(parsed.error);
      importText.focus();
      return;
    }
    clearImportError();
    pendingImportState = parsed.state;
    confirmBox.hidden = false;
    confirmCancel.focus();
  });

  confirmCancel.addEventListener('click', () => {
    if (closed) {
      return;
    }
    clearImportConfirmation();
    importText.focus();
  });

  confirmApply.addEventListener('click', () => {
    if (closed || !pendingImportState) {
      return;
    }
    const nextState = pendingImportState;
    const result = typeof onImport === 'function' ? onImport(nextState) : null;
    if (!result || !result.ok) {
      showImportError((result && result.formError) || TEXT.settingsSaveError);
      return;
    }
    // После успешного импорта закрываем настройки: главный экран уже показывает импортированное состояние.
    close(false);
  });

  // ----- Закрытие и фокус -----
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
    if (pushedHistory && !viaHistoryBack && history.state && history.state.workoutSettings === true) {
      pushedHistory = false;
      history.back();
    }
    restoreFocus();
    if (typeof onClose === 'function') {
      onClose();
    }
  }

  function onPopState() {
    if (!closed) {
      close(true);
    }
  }

  backButton.addEventListener('click', () => close(false));
  closeButton.addEventListener('click', () => close(false));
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
    // Закрываем только по нажатию, начатому на подложке, а не по отпусканию с поля/кнопки.
    if (backdropPressed) {
      backdropPressed = false;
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

  try {
    history.pushState({ workoutSettings: true }, '', window.location.href);
    pushedHistory = true;
  } catch {
    pushedHistory = false;
  }
  window.addEventListener('popstate', onPopState);

  dialog.showModal();
  if (hasState) {
    tmFields[0].input.focus();
  } else {
    importToggle.focus();
  }

  return {
    close() {
      close(false);
    },
    isOpen() {
      return !closed;
    },
  };
}
