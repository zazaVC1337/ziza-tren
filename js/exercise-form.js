/* Форма редактирования параметров упражнения и чистые правила ввода. */

import { LIMITS, TEXT } from './constants.js';

const DECIMAL_PATTERN = /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
const INTEGER_PATTERN = /^\d+$/;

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

export function parseFactInput(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') {
    return { ok: true, value: null };
  }
  if (!INTEGER_PATTERN.test(text)) {
    return { ok: false, error: TEXT.factError };
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < LIMITS.actualMin || value > LIMITS.actualMax) {
    return { ok: false, error: TEXT.factError };
  }
  return { ok: true, value };
}

export function parseExerciseFormValues({ weightRaw, stepRaw, setsRaw }) {
  const errors = {};

  let weight = null;
  const weightText = String(weightRaw ?? '').trim();
  if (weightText !== '') {
    const parsed = parseDecimal(weightText);
    if (!parsed.ok || parsed.value < LIMITS.weightMin) {
      errors.weight = TEXT.weightError;
    } else {
      weight = parsed.value;
    }
  }

  let step = null;
  const parsedStep = parseDecimal(stepRaw);
  if (!parsedStep.ok || parsedStep.value <= LIMITS.stepMinExclusive) {
    errors.step = TEXT.stepError;
  } else {
    step = parsedStep.value;
  }

  let sets = null;
  const setsText = String(setsRaw ?? '').trim();
  if (!INTEGER_PATTERN.test(setsText)) {
    errors.sets = TEXT.setsError;
  } else {
    const value = Number(setsText);
    if (
      !Number.isSafeInteger(value)
      || value < LIMITS.setsMin
      || value > LIMITS.setsMax
    ) {
      errors.sets = TEXT.setsError;
    } else {
      sets = value;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, values: { weight, step, sets } };
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function resizeActual(actual, sets) {
  const next = actual.slice(0, sets);
  while (next.length < sets) {
    next.push(null);
  }
  return next;
}

/*
 * Применяет подтверждённые параметры к упражнению и возвращает новое состояние.
 * В суперсете количество подходов общее, остальные параметры меняются только у выбранного упражнения.
 */
export function applyExerciseParams(state, index, values) {
  const next = cloneState(state);
  const target = next.exercises[index];
  if (!target) {
    throw new RangeError('Упражнение не найдено.');
  }

  const group = target.group;
  const affected = [];
  if (group === null) {
    affected.push(index);
  } else {
    next.exercises.forEach((exercise, exerciseIndex) => {
      if (exercise.day === target.day && exercise.group === group) {
        affected.push(exerciseIndex);
      }
    });
  }

  affected.forEach((exerciseIndex) => {
    const exercise = next.exercises[exerciseIndex];
    const isTarget = exerciseIndex === index;
    const oldWeight = exercise.weight;
    const newWeight = isTarget ? values.weight : oldWeight;
    const weightChangedToOrFromNull = isTarget
      && ((oldWeight === null) !== (newWeight === null));

    exercise.sets = values.sets;
    exercise.weight = newWeight;
    if (isTarget) {
      exercise.step = values.step;
    }
    if (weightChangedToOrFromNull) {
      exercise.target = exercise.range.min;
      exercise.actual = Array.from({ length: values.sets }, () => null);
    } else {
      exercise.actual = resizeActual(exercise.actual, values.sets);
    }
  });

  return next;
}

// ---------- Диалог «Изменить» ----------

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

/*
 * Открывает модальный диалог редактирования параметров упражнения.
 * onSubmit получает проверенные значения { weight, step, sets } и возвращает true при успехе.
 */
export function openExerciseForm({ exercise, opener, onSubmit }) {
  const root = document.getElementById('dialog-root');
  if (!root || root.querySelector('dialog[open]')) {
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  dialog.setAttribute('aria-modal', 'true');

  const form = document.createElement('form');
  form.className = 'modal__panel';
  form.noValidate = true;
  form.setAttribute('novalidate', '');

  const titleId = 'exercise-form-title';
  const title = createElement('h2', 'modal__title', `${TEXT.editAriaPrefix} ${exercise.name}`);
  title.id = titleId;
  dialog.setAttribute('aria-labelledby', titleId);
  form.append(title);

  const weightField = buildField(
    'exercise-form-weight',
    TEXT.weightLabel,
    'decimal',
    exercise.weight === null ? '' : formatValue(exercise.weight),
    TEXT.weightPlaceholder,
  );
  const stepField = buildField(
    'exercise-form-step',
    TEXT.stepLabel,
    'decimal',
    formatValue(exercise.step),
  );
  const setsField = buildField(
    'exercise-form-sets',
    TEXT.setsLabel,
    'numeric',
    formatValue(exercise.sets),
  );
  form.append(weightField.wrapper, stepField.wrapper, setsField.wrapper);

  const errorId = 'exercise-form-error';
  const error = createElement('p', 'form-error');
  error.id = errorId;
  error.setAttribute('role', 'alert');
  error.hidden = true;
  form.append(error);

  const actions = createElement('div', 'modal__actions');
  const cancelButton = createElement('button', 'button button--ghost', TEXT.cancelAction);
  cancelButton.type = 'button';
  const saveButton = createElement('button', 'button button--primary', TEXT.saveAction);
  saveButton.type = 'submit';
  actions.append(cancelButton, saveButton);
  form.append(actions);

  dialog.append(form);
  root.append(dialog);

  const fields = [
    ['weight', weightField.input],
    ['step', stepField.input],
    ['sets', setsField.input],
  ];

  function clearFieldError(input) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }

  function clearErrors() {
    fields.forEach(([, input]) => clearFieldError(input));
    error.textContent = '';
    error.hidden = true;
  }

  function showErrors(errors) {
    fields.forEach(([key, input]) => {
      if (errors[key]) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errorId);
      } else {
        clearFieldError(input);
      }
    });
    error.textContent = Object.values(errors).join(' ');
    error.hidden = false;
  }

  fields.forEach(([, input]) => {
    input.addEventListener('input', () => {
      clearFieldError(input);
      const hasInvalid = fields.some(([, other]) => other.getAttribute('aria-invalid') === 'true');
      if (!hasInvalid) {
        error.textContent = '';
        error.hidden = true;
      }
    });
  });

  let closed = false;

  function resolveOpener() {
    if (opener && opener.isConnected) {
      return opener;
    }
    const editIndex = opener && opener.dataset ? opener.dataset.editIndex : undefined;
    if (editIndex !== undefined) {
      return document.querySelector(`#accessory-slot [data-edit-index="${editIndex}"]`);
    }
    return null;
  }

  function closeDialog() {
    if (closed) {
      return;
    }
    closed = true;
    try {
      if (dialog.open) {
        dialog.close();
      }
    } catch {
      // Диалог уже мог быть удалён из документа.
    }
    dialog.remove();
    const target = resolveOpener();
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function trapFocus(event) {
    const focusable = [...dialog.querySelectorAll('input, button, select, textarea, [href], [tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.disabled && element.getClientRects().length > 0);
    if (focusable.length === 0) {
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

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = parseExerciseFormValues({
      weightRaw: weightField.input.value,
      stepRaw: stepField.input.value,
      setsRaw: setsField.input.value,
    });
    if (!result.ok) {
      showErrors(result.errors);
      const firstInvalidKey = Object.keys(result.errors)[0];
      const firstInvalid = fields.find(([key]) => key === firstInvalidKey);
      if (firstInvalid) {
        firstInvalid[1].focus();
      }
      return;
    }
    clearErrors();
    onSubmit(result.values);
    closeDialog();
  });

  cancelButton.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDialog();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeDialog();
    }
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeDialog();
    } else if (event.key === 'Tab') {
      trapFocus(event);
    }
  });

  dialog.showModal();
  weightField.input.focus();
}
