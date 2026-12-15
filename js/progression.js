/* Чистые функции прогрессии добивки и переходов между днями, неделями и циклами. */

import { DAYS_COUNT } from './constants.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function roundKg(value) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function emptyActual(sets) {
  return Array.from({ length: sets }, () => null);
}

// Переключение дня по кольцу: 1→2→3→4→1 (delta = +1) или в обратную сторону (delta = -1).
export function shiftDay(day, delta) {
  return ((day - 1 + delta) % DAYS_COUNT + DAYS_COUNT) % DAYS_COUNT + 1;
}

/*
 * Шаг прогрессии одного упражнения добивки.
 * Возвращает новое упражнение: исходное не изменяется.
 */
export function applyExerciseStep(exercise) {
  const next = clone(exercise);
  next.actual = emptyActual(next.sets);

  if (exercise.weight === null) {
    return next;
  }

  const allFilled = exercise.actual.length === exercise.sets
    && exercise.actual.every((value) => value !== null);
  const allReachedTarget = allFilled
    && exercise.actual.every((value) => value >= exercise.target);

  if (allReachedTarget) {
    if (exercise.target < exercise.range.max) {
      next.target = exercise.target + 1;
    } else {
      next.weight = roundKg(exercise.weight + exercise.step);
      next.target = exercise.range.min;
    }
  }

  return next;
}

/*
 * Завершение дня по таблице п. 2.7.2 ТЗ.
 * Возвращает новое состояние, исходное не изменяется.
 */
export function advanceDay(state) {
  const next = clone(state);

  if (next.day < DAYS_COUNT) {
    next.day += 1;
    return next;
  }

  next.day = 1;

  if (next.week === 1) {
    next.week = 2;
    next.exercises = next.exercises.map(applyExerciseStep);
  } else if (next.week === 2) {
    next.week = 3;
    next.exercises = next.exercises.map(applyExerciseStep);
  } else if (next.week === 3) {
    // Пауза перед разгрузкой: цели, веса и факты недели 3 ждут оценки в конце недели 4.
    next.week = 4;
  } else if (next.week === 4) {
    next.cycle += 1;
    next.week = 1;
    next.tm = {
      ...next.tm,
      deadlift: roundKg(next.tm.deadlift + 5),
      squat: roundKg(next.tm.squat + 5),
      bench: roundKg(next.tm.bench + 2.5),
      press: roundKg(next.tm.press + 2.5),
    };
    next.exercises = next.exercises.map(applyExerciseStep);
  }

  return next;
}
