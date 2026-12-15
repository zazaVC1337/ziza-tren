/* Чистые расчёты 5/3/1 и BBB. Функции не изменяют переданные объекты. */

import {
  ROUNDING_STEP_KG,
  MAIN_SCHEME,
  BBB_PERCENT,
  BBB_SETS,
  BBB_REPS,
  BBB_WEEKS,
  DAY_TO_LIFT,
  BBB_BY_DAY,
} from './constants.js';

const HUNDREDTHS_PER_KG = 100;
const STEP_HUNDREDTHS = Math.round(ROUNDING_STEP_KG * HUNDREDTHS_PER_KG); // 250 сотых кг
const HALF_STEP_HUNDREDTHS = STEP_HUNDREDTHS / 2; // 125 сотых кг

// Внутренние единицы для процентов: 1/10000 кг, чтобы деление на 100 не давало дробных сотых.
const PRECISION_SCALE = HUNDREDTHS_PER_KG * HUNDREDTHS_PER_KG;
const STEP_SCALED = STEP_HUNDREDTHS * HUNDREDTHS_PER_KG;
const HALF_STEP_SCALED = STEP_SCALED / 2;

// Переводит килограммы в целые сотые доли кг, чтобы 71,25 не стало 7124,999… из-за двоичной арифметики.
function toHundredths(valueKg) {
  return Math.round((valueKg + Number.EPSILON) * HUNDREDTHS_PER_KG);
}

// Округляет целое число сотых долей кг к ближайшему кратному 2,5 кг; ровно половина шага (1,25 кг) — вверх.
function roundHundredths(hundredths) {
  return Math.floor((hundredths + HALF_STEP_HUNDREDTHS) / STEP_HUNDREDTHS) * STEP_HUNDREDTHS;
}

// Процент от ТМ в целочисленной арифметике: результат кратен 2,5 кг, середина шага округляется вверх.
function weightAtPercent(tmKg, percent) {
  const tmHundredths = toHundredths(tmKg);
  const scaled = tmHundredths * percent; // значение в 1/10000 кг
  const roundedScaled = Math.floor((scaled + HALF_STEP_SCALED) / STEP_SCALED) * STEP_SCALED;
  return roundedScaled / PRECISION_SCALE;
}

export function roundWeight(valueKg) {
  return roundHundredths(toHundredths(valueKg)) / HUNDREDTHS_PER_KG;
}

export function getMainSets(state, day, week) {
  const lift = DAY_TO_LIFT[day];
  const tm = state.tm[lift];
  const scheme = MAIN_SCHEME[week];

  return scheme.map(({ percent, reps, amrap }) => ({
    weightKg: weightAtPercent(tm, percent),
    reps,
    amrap,
  }));
}

export function getBbb(state, day, week) {
  const config = BBB_BY_DAY[day];
  if (!config || !BBB_WEEKS.includes(week)) {
    return null;
  }

  return {
    name: config.name,
    weightKg: weightAtPercent(state.tm[config.lift], BBB_PERCENT),
    sets: BBB_SETS,
    reps: BBB_REPS,
  };
}
