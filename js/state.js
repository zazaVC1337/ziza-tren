/* Начальное состояние, полная проверка структуры и работа с localStorage. */

import {
  STATE_SCHEMA_VERSION,
  STORAGE_KEY,
  INITIAL_CYCLE,
  INITIAL_WEEK,
  INITIAL_DAY,
  LIMITS,
  TEXT,
} from './constants.js';
import { INITIAL_TMS, DEFAULT_EXERCISES } from './program.js';

const STATE_KEYS = ['schemaVersion', 'cycle', 'week', 'day', 'tm', 'exercises'];
const TM_KEYS = ['deadlift', 'bench', 'squat', 'press'];
const EXERCISE_KEYS = [
  'day',
  'order',
  'group',
  'name',
  'sets',
  'range',
  'weight',
  'step',
  'target',
  'actual',
];
const RANGE_KEYS = ['min', 'max'];
const DAYS = [1, 2, 3, 4];
const GROUP_PATTERN = /^S[1-9]\d*$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/;

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value, expectedKeys) {
  const keys = Object.keys(value);
  if (keys.length !== expectedKeys.length) {
    return false;
  }
  return expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isIntegerInRange(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function isValidNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function invalid(error) {
  return { ok: false, error };
}

// Ключ сравнения названий: без учёта регистра и лишних пробелов (ТЗ 2.10.9).
function normalizeName(name) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function validateExercise(exercise, index, dayState) {
  const prefix = `Упражнение №${index + 1}`;

  if (!isRecord(exercise)) {
    return invalid(`${prefix}: должно быть объектом.`);
  }
  if (!hasExactKeys(exercise, EXERCISE_KEYS)) {
    return invalid(`${prefix}: неполный или неожиданный набор полей.`);
  }
  if (!DAYS.includes(exercise.day)) {
    return invalid(`${prefix}: поле day должно быть целым числом от 1 до 4.`);
  }
  if (!Number.isSafeInteger(exercise.order) || exercise.order < 1) {
    return invalid(`${prefix}: поле order должно быть целым числом не меньше 1.`);
  }

  const group = exercise.group;
  if (group !== null && !(typeof group === 'string' && GROUP_PATTERN.test(group))) {
    return invalid(`${prefix}: поле group должно быть null или идентификатором суперсета вида S1, S2, ….`);
  }

  const name = exercise.name;
  if (typeof name !== 'string' || name.length < 1 || name.length > LIMITS.nameMaxLength) {
    return invalid(`${prefix}: название должно быть строкой длиной от 1 до ${LIMITS.nameMaxLength} символов.`);
  }
  if (name.trim().length === 0 || name !== name.trim()) {
    return invalid(`${prefix}: название не должно быть пустым или содержать пробелы по краям.`);
  }
  if (CONTROL_CHARS_PATTERN.test(name)) {
    return invalid(`${prefix}: название не должно содержать управляющие символы и переводы строк.`);
  }

  if (!isIntegerInRange(exercise.sets, LIMITS.setsMin, LIMITS.setsMax)) {
    return invalid(`${prefix}: количество подходов (sets) должно быть целым числом от ${LIMITS.setsMin} до ${LIMITS.setsMax}.`);
  }

  const range = exercise.range;
  if (!isRecord(range) || !hasExactKeys(range, RANGE_KEYS)) {
    return invalid(`${prefix}: диапазон повторов (range) должен содержать только поля min и max.`);
  }
  if (
    !isIntegerInRange(range.min, LIMITS.rangeMin, LIMITS.rangeMax)
    || !isIntegerInRange(range.max, LIMITS.rangeMin, LIMITS.rangeMax)
    || range.min >= range.max
  ) {
    return invalid(`${prefix}: диапазон повторов должен удовлетворять ${LIMITS.rangeMin} ≤ min < max ≤ ${LIMITS.rangeMax}.`);
  }

  const weight = exercise.weight;
  if (weight !== null && !(isValidNumber(weight) && weight >= LIMITS.weightMin)) {
    return invalid(`${prefix}: рабочий вес должен быть числом не меньше ${LIMITS.weightMin} или null.`);
  }

  if (!(isValidNumber(exercise.step) && exercise.step > LIMITS.stepMinExclusive)) {
    return invalid(`${prefix}: шаг (step) должен быть положительным числом.`);
  }

  if (!isIntegerInRange(exercise.target, range.min, range.max)) {
    return invalid(`${prefix}: цель (target) должна быть целым числом в пределах диапазона ${range.min}…${range.max}.`);
  }

  const actual = exercise.actual;
  if (!Array.isArray(actual) || actual.length !== exercise.sets) {
    return invalid(`${prefix}: количество фактов (actual) должно совпадать с количеством подходов (${exercise.sets}).`);
  }
  for (const value of actual) {
    if (value !== null && !isIntegerInRange(value, LIMITS.actualMin, LIMITS.actualMax)) {
      return invalid(`${prefix}: каждый факт должен быть целым числом от ${LIMITS.actualMin} до ${LIMITS.actualMax} или null.`);
    }
  }

  const nameKey = normalizeName(name);
  const dayInfo = dayState[exercise.day];
  if (dayInfo.names.has(nameKey)) {
    return invalid(`${prefix}: название «${name}» повторяется в дне ${exercise.day}.`);
  }
  dayInfo.names.add(nameKey);

  const entry = {
    order: exercise.order,
    group,
    sets: exercise.sets,
    rangeMin: range.min,
    rangeMax: range.max,
  };
  dayInfo.entries.push(entry);
  return { ok: true, entry };
}

function validateDay(day, entries) {
  if (entries.length === 0) {
    return invalid(`В дне ${day} нет упражнений добивки.`);
  }

  // Номера карточек в дне должны идти без пропусков от 1 до числа карточек.
  const orders = [...new Set(entries.map((entry) => entry.order))].sort((a, b) => a - b);
  const maxOrder = entries.reduce((max, entry) => Math.max(max, entry.order), 0);
  for (let index = 0; index < orders.length; index += 1) {
    if (orders[index] !== index + 1) {
      return invalid(`В дне ${day} номера карточек (order) должны идти без пропусков от 1.`);
    }
  }
  if (orders.length !== maxOrder) {
    return invalid(`В дне ${day} номера карточек (order) должны идти без пропусков от 1.`);
  }

  // Один order — это одна карточка: либо одно обычное упражнение, либо ровно два упражнения одной группы.
  const byOrder = new Map();
  for (const entry of entries) {
    if (!byOrder.has(entry.order)) {
      byOrder.set(entry.order, []);
    }
    byOrder.get(entry.order).push(entry);
  }
  for (const [order, cards] of byOrder) {
    const first = cards[0];
    if (first.group === null) {
      if (cards.length !== 1) {
        return invalid(`В дне ${day} карточка №${order} не может содержать несколько обычных упражнений или смешивать их с суперсетом.`);
      }
    } else if (cards.length !== 2 || cards.some((card) => card.group !== first.group)) {
      return invalid(`В дне ${day} карточка №${order} должна быть суперсетом ровно из двух упражнений одной группы.`);
    }
  }

  // Каждая группа суперсета в дне — ровно два упражнения с общими order, sets и range.
  const byGroup = new Map();
  for (const entry of entries) {
    if (entry.group === null) {
      continue;
    }
    if (!byGroup.has(entry.group)) {
      byGroup.set(entry.group, []);
    }
    byGroup.get(entry.group).push(entry);
  }
  for (const [group, members] of byGroup) {
    if (members.length !== 2) {
      return invalid(`В дне ${day} суперсет ${group} должен состоять ровно из двух упражнений.`);
    }
    const [a, b] = members;
    if (a.order !== b.order) {
      return invalid(`В дне ${day} упражнения суперсета ${group} должны иметь одинаковый order.`);
    }
    if (a.sets !== b.sets) {
      return invalid(`В дне ${day} упражнения суперсета ${group} должны иметь одинаковое количество подходов.`);
    }
    if (a.rangeMin !== b.rangeMin || a.rangeMax !== b.rangeMax) {
      return invalid(`В дне ${day} упражнения суперсета ${group} должны иметь одинаковый диапазон повторов.`);
    }
  }

  return { ok: true };
}

export function validateState(value) {
  if (!isRecord(value)) {
    return invalid('Состояние должно быть объектом.');
  }
  if (!hasExactKeys(value, STATE_KEYS)) {
    return invalid('Состояние содержит неполный или неожиданный набор полей.');
  }
  if (value.schemaVersion !== STATE_SCHEMA_VERSION) {
    return invalid(`Неподдерживаемая версия схемы состояния: ожидается ${STATE_SCHEMA_VERSION}.`);
  }
  if (!Number.isSafeInteger(value.cycle) || value.cycle < 1) {
    return invalid('Номер цикла (cycle) должен быть целым числом не меньше 1.');
  }
  if (!isIntegerInRange(value.week, 1, 4)) {
    return invalid('Неделя (week) должна быть целым числом от 1 до 4.');
  }
  if (!isIntegerInRange(value.day, 1, 4)) {
    return invalid('День (day) должен быть целым числом от 1 до 4.');
  }

  if (!isRecord(value.tm) || !hasExactKeys(value.tm, TM_KEYS)) {
    return invalid('Тренировочные максимумы (tm) должны содержать только deadlift, bench, squat и press.');
  }
  for (const lift of TM_KEYS) {
    const tm = value.tm[lift];
    if (!(isValidNumber(tm) && tm > LIMITS.tmMinExclusive)) {
      return invalid(`Тренировочный максимум «${lift}» должен быть положительным числом.`);
    }
  }

  if (!Array.isArray(value.exercises) || value.exercises.length === 0) {
    return invalid('Список упражнений (exercises) должен быть непустым массивом.');
  }

  const dayState = {};
  for (const day of DAYS) {
    dayState[day] = { names: new Set(), entries: [] };
  }

  for (let index = 0; index < value.exercises.length; index += 1) {
    const result = validateExercise(value.exercises[index], index, dayState);
    if (!result.ok) {
      return result;
    }
  }

  for (const day of DAYS) {
    const result = validateDay(day, dayState[day].entries);
    if (!result.ok) {
      return result;
    }
  }

  return { ok: true };
}

function copyExercise(exercise) {
  return {
    day: exercise.day,
    order: exercise.order,
    group: exercise.group,
    name: exercise.name,
    sets: exercise.sets,
    range: { min: exercise.range.min, max: exercise.range.max },
    weight: exercise.weight,
    step: exercise.step,
    target: exercise.target,
    actual: [...exercise.actual],
  };
}

export function createInitialState() {
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    cycle: INITIAL_CYCLE,
    week: INITIAL_WEEK,
    day: INITIAL_DAY,
    tm: {
      deadlift: INITIAL_TMS.deadlift,
      bench: INITIAL_TMS.bench,
      squat: INITIAL_TMS.squat,
      press: INITIAL_TMS.press,
    },
    exercises: DEFAULT_EXERCISES.map(copyExercise),
  };
}

// Ничего не записывает в хранилище: при повреждённых данных запись должна остаться нетронутой.
export function loadState() {
  let raw;
  try {
    raw = globalThis.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'corrupt', error: TEXT.storageReadError };
  }

  if (raw === null) {
    return { status: 'empty' };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'corrupt', error: TEXT.jsonParseError };
  }

  const validation = validateState(parsed);
  if (!validation.ok) {
    return { status: 'corrupt', error: `Сохранённые данные повреждены: ${validation.error}` };
  }

  return { status: 'ok', state: parsed };
}

export function saveState(state) {
  try {
    const serialized = JSON.stringify(state);
    if (typeof serialized !== 'string') {
      return { ok: false, error: TEXT.storageWriteError };
    }
    globalThis.localStorage.setItem(STORAGE_KEY, serialized);
    return { ok: true };
  } catch {
    return { ok: false, error: TEXT.storageWriteError };
  }
}
