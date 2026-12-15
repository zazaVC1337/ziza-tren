/*
 * Текстовый бэкап WORKOUT v2: сериализация рабочего состояния и полный разбор текста.
 * Модуль не обращается к DOM и localStorage: только чистые функции (ТЗ 2.12).
 */

import {
  BACKUP_VERSION,
  STATE_SCHEMA_VERSION,
  LIMITS,
  DAYS_COUNT,
  TEXT,
} from './constants.js';
import { validateState } from './state.js';

const TM_KEYS = ['deadlift', 'bench', 'squat', 'press'];
const EXERCISE_FIELD_KEYS = [
  'DAY',
  'ORDER',
  'GROUP',
  'NAME',
  'SETS',
  'RANGE',
  'WEIGHT',
  'STEP',
  'TARGET',
  'ACTUAL',
];

const FIELD_SEPARATOR = ' | ';
const MISSING_VALUE = '-';
const LINE_BREAK = '\n';
const WEEK_MIN = 1;
const WEEK_MAX = 4;
const CYCLE_MIN = 1;
const ORDER_MIN = 1;

const DECIMAL_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const INTEGER_PATTERN = /^\d+$/;
const GROUP_PATTERN = /^S[1-9]\d*$/;
const RANGE_PATTERN = /^(\d+)-(\d+)$/;
const ACTUAL_TOKEN_PATTERN = /^(?:-|\d{1,2})$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/;
const TM_LINE_PATTERN = /^TM: deadlift=([^,\s]+), bench=([^,\s]+), squat=([^,\s]+), press=([^,\s]+)$/;
const CYCLE_LINE_PATTERN = /^CYCLE: (.+)$/;
const WEEK_LINE_PATTERN = /^WEEK: (.+)$/;
const DAY_LINE_PATTERN = /^DAY: (.+)$/;
const KEY_VALUE_PATTERN = /^([A-Z]+)=(.*)$/;

function fail(error) {
  return { ok: false, error };
}

function lineError(lineNumber, field, message) {
  if (field) {
    return fail(`Строка ${lineNumber}, поле ${field}: ${message}`);
  }
  return fail(`Строка ${lineNumber}: ${message}`);
}

function formatNumber(value) {
  return Object.is(value, -0) ? '0' : String(value);
}

// Ключ сравнения названий: без учёта регистра и лишних пробелов (как в state.js).
function normalizeName(name) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Обратное экранирование для экспорта: сначала \ → \\, затем | → \|.
function escapeName(name) {
  return name.split('\\').join('\\\\').split('|').join('\\|');
}

/*
 * Проверяет десятичное число формата бэкапа: только цифры и точка,
 * без экспоненты, запятой, знака и нечисловых значений.
 */
function parseBackupDecimal(raw) {
  if (typeof raw !== 'string' || !DECIMAL_PATTERN.test(raw)) {
    return { ok: false };
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return { ok: false };
  }
  // Числа, которые при записи превратились бы в экспоненту (1e-7, 1e+21), не допускаем.
  if (/[eE]/.test(String(value))) {
    return { ok: false };
  }
  return { ok: true, value };
}

function parseBackupInteger(raw) {
  if (typeof raw !== 'string' || !INTEGER_PATTERN.test(raw)) {
    return { ok: false };
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    return { ok: false };
  }
  return { ok: true, value };
}

/*
 * Сериализует состояние в текст WORKOUT v2 по ТЗ 2.12.3–2.12.6.
 * Упражнения сортируются по DAY, затем по ORDER; порядок внутри пары суперсета сохраняется.
 */
export function serializeBackup(state) {
  const lines = [
    BACKUP_VERSION,
    `TM: deadlift=${formatNumber(state.tm.deadlift)}, bench=${formatNumber(state.tm.bench)}, squat=${formatNumber(state.tm.squat)}, press=${formatNumber(state.tm.press)}`,
    `CYCLE: ${formatNumber(state.cycle)}`,
    `WEEK: ${formatNumber(state.week)}`,
    `DAY: ${formatNumber(state.day)}`,
    'EXERCISES:',
  ];

  const sorted = state.exercises
    .map((exercise, index) => ({ exercise, index }))
    .sort((a, b) => a.exercise.day - b.exercise.day
      || a.exercise.order - b.exercise.order
      || a.index - b.index);

  for (const { exercise } of sorted) {
    const group = exercise.group === null ? MISSING_VALUE : exercise.group;
    const weight = exercise.weight === null ? MISSING_VALUE : formatNumber(exercise.weight);
    const actual = exercise.actual
      .map((value) => (value === null ? MISSING_VALUE : formatNumber(value)))
      .join(',');
    lines.push([
      `- DAY=${exercise.day}`,
      `ORDER=${exercise.order}`,
      `GROUP=${group}`,
      `NAME=${escapeName(exercise.name)}`,
      `SETS=${exercise.sets}`,
      `RANGE=${exercise.range.min}-${exercise.range.max}`,
      `WEIGHT=${weight}`,
      `STEP=${formatNumber(exercise.step)}`,
      `TARGET=${exercise.target}`,
      `ACTUAL=${actual}`,
    ].join(FIELD_SEPARATOR));
  }

  return lines.join(LINE_BREAK);
}

// Разбор поля NAME: снять экранирование \\ и \|, не допуская «голых» \ и |.
function unescapeName(raw, lineNumber) {
  let result = '';
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '\\') {
      const next = raw[index + 1];
      if (next !== '\\' && next !== '|') {
        return { ok: false, error: lineError(lineNumber, 'NAME', 'неверное экранирование: обратная косая черта должна быть записана как \\\\ или \\|.').error };
      }
      result += next;
      index += 1;
    } else if (char === '|') {
      return { ok: false, error: lineError(lineNumber, 'NAME', 'неэкранированный символ | (в названии он записывается как \\|).').error };
    } else {
      result += char;
    }
  }
  return { ok: true, value: result };
}

function parseExerciseLine(line, lineNumber) {
  if (!line.startsWith('- ')) {
    return lineError(lineNumber, null, 'строка упражнения должна начинаться с «- DAY=...».');
  }
  const parts = line.slice(2).split(FIELD_SEPARATOR);
  if (parts.length !== EXERCISE_FIELD_KEYS.length) {
    return lineError(
      lineNumber,
      null,
      `неверное количество полей в строке упражнения: ожидается ${EXERCISE_FIELD_KEYS.length} полей, разделённых « | ».`,
    );
  }

  const values = {};
  for (let index = 0; index < EXERCISE_FIELD_KEYS.length; index += 1) {
    const expectedKey = EXERCISE_FIELD_KEYS[index];
    const match = KEY_VALUE_PATTERN.exec(parts[index]);
    if (!match || match[1] !== expectedKey) {
      return lineError(
        lineNumber,
        expectedKey,
        `ожидается поле ${expectedKey}=... на месте ${index + 1} (порядок полей: ${EXERCISE_FIELD_KEYS.join(', ')}).`,
      );
    }
    values[expectedKey] = match[2];
  }

  const dayParsed = parseBackupInteger(values.DAY);
  if (!dayParsed.ok || dayParsed.value < 1 || dayParsed.value > DAYS_COUNT) {
    return lineError(lineNumber, 'DAY', `день должен быть целым числом от 1 до ${DAYS_COUNT}.`);
  }
  const day = dayParsed.value;

  const orderParsed = parseBackupInteger(values.ORDER);
  if (!orderParsed.ok || orderParsed.value < ORDER_MIN) {
    return lineError(lineNumber, 'ORDER', `порядковый номер должен быть целым числом не меньше ${ORDER_MIN}.`);
  }
  const order = orderParsed.value;

  let group = null;
  if (values.GROUP !== MISSING_VALUE) {
    if (!GROUP_PATTERN.test(values.GROUP)) {
      return lineError(lineNumber, 'GROUP', 'группа должна быть «-» для обычной карточки или идентификатором суперсета S1, S2, ….');
    }
    group = values.GROUP;
  }

  const unescaped = unescapeName(values.NAME, lineNumber);
  if (!unescaped.ok) {
    return fail(unescaped.error);
  }
  const name = unescaped.value;
  if (name.length < 1 || name.length > LIMITS.nameMaxLength) {
    return lineError(lineNumber, 'NAME', `название должно быть строкой длиной от 1 до ${LIMITS.nameMaxLength} символов.`);
  }
  if (name.trim() !== name) {
    return lineError(lineNumber, 'NAME', 'название не должно содержать пробелы по краям.');
  }
  if (CONTROL_CHARS_PATTERN.test(name)) {
    return lineError(lineNumber, 'NAME', 'название не должно содержать управляющие символы и переводы строк.');
  }

  const setsParsed = parseBackupInteger(values.SETS);
  if (!setsParsed.ok || setsParsed.value < LIMITS.setsMin || setsParsed.value > LIMITS.setsMax) {
    return lineError(lineNumber, 'SETS', `количество подходов должно быть целым числом от ${LIMITS.setsMin} до ${LIMITS.setsMax}.`);
  }
  const sets = setsParsed.value;

  const rangeMatch = RANGE_PATTERN.exec(values.RANGE);
  let rangeMin = 0;
  let rangeMax = 0;
  if (rangeMatch) {
    rangeMin = Number(rangeMatch[1]);
    rangeMax = Number(rangeMatch[2]);
  }
  if (
    !rangeMatch
    || !Number.isSafeInteger(rangeMin)
    || !Number.isSafeInteger(rangeMax)
    || rangeMin < LIMITS.rangeMin
    || rangeMax > LIMITS.rangeMax
    || rangeMin >= rangeMax
  ) {
    return lineError(lineNumber, 'RANGE', `диапазон должен быть вида min-max с целыми ${LIMITS.rangeMin} ≤ min < max ≤ ${LIMITS.rangeMax}.`);
  }

  let weight = null;
  if (values.WEIGHT !== MISSING_VALUE) {
    const weightParsed = parseBackupDecimal(values.WEIGHT);
    if (!weightParsed.ok || weightParsed.value < LIMITS.weightMin) {
      return lineError(lineNumber, 'WEIGHT', `вес должен быть числом не меньше ${LIMITS.weightMin} с точкой или «-».`);
    }
    weight = weightParsed.value;
  }

  const stepParsed = parseBackupDecimal(values.STEP);
  if (!stepParsed.ok || stepParsed.value <= LIMITS.stepMinExclusive) {
    return lineError(lineNumber, 'STEP', 'шаг должен быть положительным числом с точкой в качестве разделителя.');
  }
  const step = stepParsed.value;

  const targetParsed = parseBackupInteger(values.TARGET);
  if (!targetParsed.ok || targetParsed.value < rangeMin || targetParsed.value > rangeMax) {
    return lineError(lineNumber, 'TARGET', `цель должна быть целым числом в пределах диапазона ${rangeMin}…${rangeMax}.`);
  }
  const target = targetParsed.value;

  const actualTokens = values.ACTUAL.split(',');
  if (actualTokens.length !== sets) {
    return lineError(lineNumber, 'ACTUAL', `должно быть ровно ${sets} значений через запятую без пробелов (получено ${actualTokens.length}).`);
  }
  const actual = [];
  for (const token of actualTokens) {
    if (!ACTUAL_TOKEN_PATTERN.test(token)) {
      return lineError(lineNumber, 'ACTUAL', 'каждый факт должен быть целым числом от 0 до 99 или «-»; значения разделяются запятой без пробелов.');
    }
    if (token === MISSING_VALUE) {
      actual.push(null);
    } else {
      const value = Number(token);
      if (value < LIMITS.actualMin || value > LIMITS.actualMax) {
        return lineError(lineNumber, 'ACTUAL', `каждый факт должен быть целым числом от ${LIMITS.actualMin} до ${LIMITS.actualMax} или «-».`);
      }
      actual.push(value);
    }
  }

  return {
    ok: true,
    exercise: {
      day,
      order,
      group,
      name,
      sets,
      range: { min: rangeMin, max: rangeMax },
      weight,
      step,
      target,
      actual,
    },
  };
}

// Проверяет уникальность названий в дне, непрерывность ORDER и согласованность суперсетов.
function validateExerciseStructure(entries) {
  const byDay = new Map();
  for (let day = 1; day <= DAYS_COUNT; day += 1) {
    byDay.set(day, []);
  }
  for (const entry of entries) {
    byDay.get(entry.exercise.day).push(entry);
  }

  for (let day = 1; day <= DAYS_COUNT; day += 1) {
    const dayEntries = byDay.get(day);
    if (dayEntries.length === 0) {
      return fail(`В дне ${day} нет упражнений добивки.`);
    }

    // Названия уникальны в дне без учёта регистра и лишних пробелов.
    const names = new Map();
    for (const entry of dayEntries) {
      const key = normalizeName(entry.exercise.name);
      if (names.has(key)) {
        return lineError(
          entry.lineNumber,
          'NAME',
          `название «${entry.exercise.name}» повторяется в дне ${day} (названия должны быть уникальны без учёта регистра и лишних пробелов).`,
        );
      }
      names.set(key, entry.lineNumber);
    }

    // Номера карточек идут без пропусков от 1 до числа карточек.
    const orders = [...new Set(dayEntries.map((entry) => entry.exercise.order))].sort((a, b) => a - b);
    const maxOrder = orders[orders.length - 1];
    for (let index = 0; index < orders.length; index += 1) {
      if (orders[index] !== index + 1 || maxOrder !== orders.length) {
        return fail(`В дне ${day} номера карточек (ORDER) должны идти без пропусков от 1 до числа карточек.`);
      }
    }

    // Каждая группа суперсета в дне — ровно два упражнения с общими order, sets и range.
    const groups = new Map();
    for (const entry of dayEntries) {
      if (entry.exercise.group === null) {
        continue;
      }
      if (!groups.has(entry.exercise.group)) {
        groups.set(entry.exercise.group, []);
      }
      groups.get(entry.exercise.group).push(entry);
    }
    for (const [group, members] of groups) {
      if (members.length !== 2) {
        return lineError(members[0].lineNumber, 'GROUP', `суперсет ${group} в дне ${day} должен состоять ровно из двух упражнений.`);
      }
      const [first, second] = members;
      if (
        first.exercise.order !== second.exercise.order
        || first.exercise.sets !== second.exercise.sets
        || first.exercise.range.min !== second.exercise.range.min
        || first.exercise.range.max !== second.exercise.range.max
      ) {
        return lineError(second.lineNumber, 'GROUP', `у упражнений суперсета ${group} в дне ${day} должны совпадать ORDER, SETS и RANGE.`);
      }
    }

    // Один ORDER — одна карточка: либо одно обычное упражнение, либо ровно два упражнения одной группы.
    const byOrder = new Map();
    for (const entry of dayEntries) {
      if (!byOrder.has(entry.exercise.order)) {
        byOrder.set(entry.exercise.order, []);
      }
      byOrder.get(entry.exercise.order).push(entry);
    }
    for (const [order, cards] of byOrder) {
      const first = cards[0];
      if (first.exercise.group === null) {
        if (cards.length !== 1) {
          return fail(`В дне ${day} карточка №${order} не может содержать несколько обычных упражнений или смешивать их с суперсетом (GROUP).`);
        }
      } else if (cards.length !== 2 || cards.some((entry) => entry.exercise.group !== first.exercise.group)) {
        return lineError(first.lineNumber, 'GROUP', `карточка №${order} в дне ${day} должна быть суперсетом ровно из двух упражнений одной группы.`);
      }
    }
  }

  return { ok: true };
}

/*
 * Разбирает и полностью проверяет текст WORKOUT v2 (ТЗ 2.12.3–2.12.5, 2.12.8).
 * Возвращает { ok: true, state } или { ok: false, error } без побочных эффектов.
 */
export function parseBackup(text) {
  if (typeof text !== 'string') {
    return fail('Текст бэкапа должен быть строкой.');
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim());
  // Перевод строки в конце файла не обязателен; пустые строки в конце допустимы.
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  if (lines.length === 0) {
    return lineError(1, null, `файл пуст; ожидается бэкап формата ${BACKUP_VERSION}.`);
  }

  const header = lines[0];
  if (header !== BACKUP_VERSION) {
    if (/^WORKOUT\b/i.test(header)) {
      return lineError(1, null, `неподдерживаемая версия бэкапа. ${TEXT.backupOnlyV2}`);
    }
    return lineError(1, null, `первая строка должна быть «${BACKUP_VERSION}». ${TEXT.backupOnlyV2}`);
  }

  // Вторая строка — ТМ строго в порядке deadlift, bench, squat, press.
  if (lines.length < 2) {
    return lineError(2, 'TM', 'отсутствует обязательная строка TM.');
  }
  const tmMatch = TM_LINE_PATTERN.exec(lines[1]);
  if (!tmMatch) {
    return lineError(2, 'TM', 'ожидается строка «TM: deadlift=<число>, bench=<число>, squat=<число>, press=<число>» с ключами в указанном порядке.');
  }
  const tm = {};
  for (let index = 0; index < TM_KEYS.length; index += 1) {
    const key = TM_KEYS[index];
    const parsed = parseBackupDecimal(tmMatch[index + 1]);
    if (!parsed.ok || parsed.value <= LIMITS.tmMinExclusive) {
      return lineError(2, `TM (${key})`, `тренировочный максимум должен быть конечным положительным числом с точкой (например, 100 или 102.5).`);
    }
    tm[key] = parsed.value;
  }

  // Третья строка — CYCLE.
  if (lines.length < 3) {
    return lineError(3, 'CYCLE', 'отсутствует обязательная строка CYCLE.');
  }
  const cycleMatch = CYCLE_LINE_PATTERN.exec(lines[2]);
  if (!cycleMatch) {
    return lineError(3, 'CYCLE', 'ожидается строка «CYCLE: <целое ≥ 1>».');
  }
  const cycleParsed = parseBackupInteger(cycleMatch[1]);
  if (!cycleParsed.ok || cycleParsed.value < CYCLE_MIN) {
    return lineError(3, 'CYCLE', `номер цикла должен быть целым числом не меньше ${CYCLE_MIN}.`);
  }
  const cycle = cycleParsed.value;

  // Четвёртая строка — WEEK.
  if (lines.length < 4) {
    return lineError(4, 'WEEK', 'отсутствует обязательная строка WEEK.');
  }
  const weekMatch = WEEK_LINE_PATTERN.exec(lines[3]);
  if (!weekMatch) {
    return lineError(4, 'WEEK', `ожидается строка «WEEK: <${WEEK_MIN}–${WEEK_MAX}>».`);
  }
  const weekParsed = parseBackupInteger(weekMatch[1]);
  if (!weekParsed.ok || weekParsed.value < WEEK_MIN || weekParsed.value > WEEK_MAX) {
    return lineError(4, 'WEEK', `неделя должна быть целым числом от ${WEEK_MIN} до ${WEEK_MAX}.`);
  }
  const week = weekParsed.value;

  // Пятая строка — DAY.
  if (lines.length < 5) {
    return lineError(5, 'DAY', 'отсутствует обязательная строка DAY.');
  }
  const dayMatch = DAY_LINE_PATTERN.exec(lines[4]);
  if (!dayMatch) {
    return lineError(5, 'DAY', `ожидается строка «DAY: <1–${DAYS_COUNT}>».`);
  }
  const dayParsed = parseBackupInteger(dayMatch[1]);
  if (!dayParsed.ok || dayParsed.value < 1 || dayParsed.value > DAYS_COUNT) {
    return lineError(5, 'DAY', `день должен быть целым числом от 1 до ${DAYS_COUNT}.`);
  }
  const day = dayParsed.value;

  // Шестая строка — EXERCISES:.
  if (lines.length < 6) {
    return lineError(6, 'EXERCISES', 'отсутствует обязательная строка EXERCISES:.');
  }
  if (lines[5] !== 'EXERCISES:') {
    return lineError(6, 'EXERCISES', 'ожидается строка «EXERCISES:».');
  }

  const exerciseLines = lines.slice(6);
  if (exerciseLines.length === 0) {
    return lineError(7, 'EXERCISES', 'после EXERCISES: нет ни одной строки упражнения.');
  }

  const entries = [];
  let previousDay = null;
  let previousOrder = null;
  for (let index = 0; index < exerciseLines.length; index += 1) {
    const lineNumber = 7 + index;
    const line = exerciseLines[index];
    if (line === '') {
      return lineError(lineNumber, null, 'пустая строка недопустима внутри списка упражнений.');
    }
    const parsed = parseExerciseLine(line, lineNumber);
    if (!parsed.ok) {
      return parsed;
    }
    const exercise = parsed.exercise;
    // Строки идут по возрастанию DAY, затем ORDER; пара суперсета имеет одинаковый ORDER и стоит рядом.
    if (
      previousDay !== null
      && (exercise.day < previousDay || (exercise.day === previousDay && exercise.order < previousOrder))
    ) {
      return lineError(lineNumber, 'DAY/ORDER', 'упражнения должны идти в порядке возрастания DAY, затем ORDER.');
    }
    previousDay = exercise.day;
    previousOrder = exercise.order;
    entries.push({ lineNumber, exercise });
  }

  const structure = validateExerciseStructure(entries);
  if (!structure.ok) {
    return structure;
  }

  const state = {
    schemaVersion: STATE_SCHEMA_VERSION,
    cycle,
    week,
    day,
    tm,
    exercises: entries.map((entry) => entry.exercise),
  };

  const validation = validateState(state);
  if (!validation.ok) {
    return fail(`Бэкап не прошёл полную проверку: ${validation.error}`);
  }

  return { ok: true, state };
}
