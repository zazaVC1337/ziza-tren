/* Отрисовка главного экрана из состояния. Только DOM API и textContent, без вставки HTML-разметки. */

import { DAY_NAMES, DAY_TO_LIFT, BBB_PERCENT, TEXT } from './constants.js';
import { getMainSets, getBbb } from './calc.js';
import {
  applyExerciseParams,
  openExerciseForm,
  parseFactInput,
} from './exercise-form.js';

let renderActions = { getState: null, commitState: null };

export function setRenderActions(actions) {
  renderActions = {
    getState: actions.getState || null,
    commitState: actions.commitState || null,
  };
}

function byId(id) {
  return document.getElementById(id);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function formatNumber(value) {
  return Object.is(value, -0) ? '0' : String(value);
}

function formatKg(value) {
  return `${formatNumber(value)} ${TEXT.kg}`;
}

function planText(exercise) {
  const load = exercise.weight === null
    ? TEXT.enterWeight
    : formatKg(exercise.weight);
  return `${TEXT.planPrefix}${exercise.sets} × ${exercise.target} · ${load}`;
}

function pauseTag() {
  return el('span', 'tag tag--pause', TEXT.pauseMark);
}

function clearFactError(input, facts) {
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  if (!facts) {
    return;
  }
  const error = facts.querySelector('.facts__error');
  if (!error) {
    return;
  }
  const stillInvalid = facts.querySelector('.fact__input[aria-invalid="true"]');
  if (!stillInvalid) {
    error.textContent = '';
    error.hidden = true;
  }
}

function handleFactChange(event) {
  const input = event.currentTarget;
  const exerciseIndex = Number(input.dataset.exerciseIndex);
  const factIndex = Number(input.dataset.factIndex);
  const facts = input.closest('.facts');
  const error = facts ? facts.querySelector('.facts__error') : null;

  const parsed = parseFactInput(input.value);
  if (!parsed.ok) {
    input.setAttribute('aria-invalid', 'true');
    if (error) {
      error.id = `facts-error-${exerciseIndex}`;
      input.setAttribute('aria-describedby', error.id);
      error.textContent = parsed.error;
      error.hidden = false;
    }
    return;
  }

  const state = renderActions.getState ? renderActions.getState() : null;
  const exercise = state ? state.exercises[exerciseIndex] : null;
  if (!exercise || !Array.isArray(exercise.actual) || factIndex < 0 || factIndex >= exercise.actual.length) {
    return;
  }

  // Пока открыт модальный диалог (настройки или форма), ввод фактов заблокирован.
  if (document.querySelector('dialog[open]')) {
    const current = exercise.actual[factIndex];
    input.value = current === null ? '' : String(current);
    clearFactError(input, facts);
    return;
  }

  const previousValue = exercise.actual[factIndex];
  if (previousValue !== parsed.value) {
    const next = JSON.parse(JSON.stringify(state));
    next.exercises[exerciseIndex].actual[factIndex] = parsed.value;
    const saved = typeof renderActions.commitState === 'function'
      ? renderActions.commitState(next, TEXT.saveErrorTitle, { render: false })
      : false;
    if (!saved) {
      input.value = previousValue === null ? '' : String(previousValue);
      clearFactError(input, facts);
      return;
    }
  }

  input.value = parsed.value === null ? '' : String(parsed.value);
  clearFactError(input, facts);
}

function buildFacts(exercise, exerciseIndex) {
  const block = el('div', 'facts');
  const caption = el('span', 'facts__title', TEXT.factLegend);
  caption.setAttribute('aria-hidden', 'true');
  const row = el('div', 'facts__row');

  exercise.actual.forEach((value, index) => {
    const number = index + 1;
    const label = el('label', 'fact');
    const numberNode = el('span', 'fact__number', String(number));
    numberNode.setAttribute('aria-hidden', 'true');
    label.append(numberNode);

    const input = document.createElement('input');
    input.className = 'fact__input';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.placeholder = '—';
    input.value = value === null ? '' : String(value);
    input.dataset.exerciseIndex = String(exerciseIndex);
    input.dataset.factIndex = String(index);
    input.dataset.focusKey = `fact:${exerciseIndex}:${index}`;
    input.setAttribute('aria-label', `${TEXT.factAriaLabel} ${number}`);
    input.addEventListener('change', handleFactChange);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });

    label.append(input);
    row.append(label);
  });

  const error = el('p', 'facts__error');
  error.id = `facts-error-${exerciseIndex}`;
  error.setAttribute('role', 'alert');
  error.hidden = true;

  block.append(caption, row, error);
  return block;
}

function buildEditButton(exercise, exerciseIndex) {
  const button = el('button', 'button button--edit', TEXT.editButton);
  button.type = 'button';
  button.dataset.editIndex = String(exerciseIndex);
  button.dataset.focusKey = `edit:${exerciseIndex}`;
  button.setAttribute('aria-label', `${TEXT.editAriaPrefix} ${exercise.name}`);

  button.addEventListener('click', () => {
    const state = renderActions.getState ? renderActions.getState() : null;
    const currentExercise = state ? state.exercises[exerciseIndex] : null;
    if (currentExercise) {
      openExerciseForm({
        exercise: currentExercise,
        opener: button,
        onSubmit: (values) => {
          const latest = renderActions.getState ? renderActions.getState() : null;
          if (!latest || !latest.exercises[exerciseIndex]) {
            return false;
          }
          let next;
          try {
            next = applyExerciseParams(latest, exerciseIndex, values);
          } catch {
            return false;
          }
          return renderActions.commitState(next, TEXT.saveErrorTitle) === true;
        },
      });
    }
  });

  return button;
}

function buildMainCard(state, week, cardIndex) {
  const card = el('article', 'card card--main');
  card.dataset.card = 'main-lift';
  card.style.setProperty('--card-index', String(cardIndex));

  const header = el('div', 'card__header');
  header.append(el('h2', 'card__title card__title--accent', TEXT.mainLiftTitle));
  const tm = state.tm[DAY_TO_LIFT[state.day]];
  header.append(el('span', 'tag', `ТМ ${formatKg(tm)}`));
  card.append(header);

  // Inset Grouped List: строки разделены линиями-сепараторами из CSS.
  const list = el('ol', 'lift-list');
  for (const set of getMainSets(state, state.day, week)) {
    const row = el('li', 'lift-row');
    row.append(el('span', 'lift-row__weight', formatKg(set.weightKg)));
    row.append(document.createTextNode(' '));
    row.append(el('span', 'lift-row__reps', `× ${set.reps}`));
    if (set.amrap) {
      row.append(el('span', 'lift-row__amrap', '+'));
    }
    list.append(row);
  }
  card.append(list);
  return card;
}

function buildBbbCard(state, week, cardIndex) {
  const bbb = getBbb(state, state.day, week);
  if (!bbb) {
    return null;
  }

  const card = el('article', 'card card--bbb');
  card.dataset.card = 'bbb';
  card.style.setProperty('--card-index', String(cardIndex));

  const header = el('div', 'card__header');
  header.append(el('h2', 'card__title', TEXT.bbbTitle));
  header.append(el('span', 'tag', `${BBB_PERCENT}%`));
  card.append(header);

  card.append(el('p', 'bbb-name', bbb.name));
  card.append(el(
    'p',
    'bbb-scheme',
    `${formatKg(bbb.weightKg)} × ${bbb.sets} × ${bbb.reps}`,
  ));
  return card;
}

function buildAccessoryBlock(exercise, exerciseIndex, week, group, blockIndex) {
  const block = el('section', 'accessory-block');

  const header = el('div', 'accessory-block__header');
  const heading = el('h3', 'accessory-block__name', exercise.name);
  heading.id = `superset-${group}-${blockIndex}-title`;
  header.append(heading);

  const actions = el('div', 'card__actions');
  const position = el('span', 'tag', `A${blockIndex + 1}`);
  position.setAttribute('aria-hidden', 'true');
  actions.append(position);
  if (week === 4) {
    actions.append(pauseTag());
  }
  actions.append(buildEditButton(exercise, exerciseIndex));
  header.append(actions);
  block.append(header);
  block.setAttribute('aria-labelledby', heading.id);

  const plan = el(
    'p',
    exercise.weight === null ? 'plan plan--missing' : 'plan',
    planText(exercise),
  );
  block.append(plan);

  if (week !== 4) {
    block.append(buildFacts(exercise, exerciseIndex));
  }
  return block;
}

function buildAccessoryCard(exercise, exerciseIndex, week, cardIndex) {
  const card = el('article', 'card accessory-card');
  card.dataset.card = 'accessory';
  card.dataset.group = '';
  card.style.setProperty('--card-index', String(cardIndex));

  const header = el('div', 'card__header card__header--accessory');
  header.append(el('h2', 'accessory-card__name', exercise.name));
  const actions = el('div', 'card__actions');
  if (week === 4) {
    actions.append(pauseTag());
  }
  actions.append(buildEditButton(exercise, exerciseIndex));
  header.append(actions);
  card.append(header);

  card.append(el(
    'p',
    exercise.weight === null ? 'plan plan--missing' : 'plan',
    planText(exercise),
  ));
  if (week !== 4) {
    card.append(buildFacts(exercise, exerciseIndex));
  }
  return card;
}

function buildSupersetCard(group, items, week, cardIndex) {
  const card = el('article', 'card superset-card');
  card.dataset.card = 'superset';
  card.dataset.group = group;
  card.style.setProperty('--card-index', String(cardIndex));

  const header = el('div', 'card__header');
  header.append(el('h2', 'card__title', TEXT.supersetTitle));
  header.append(el('span', 'tag', group));
  card.append(header);

  const wrapper = el('div', 'superset');
  items.forEach((item, index) => {
    wrapper.append(buildAccessoryBlock(item.exercise, item.index, week, group, index));
  });
  card.append(wrapper);
  return card;
}

function groupByCards(exercises, day) {
  const dayExercises = [];
  exercises.forEach((exercise, index) => {
    if (exercise.day === day) {
      dayExercises.push({ exercise, index });
    }
  });
  dayExercises.sort((a, b) => a.exercise.order - b.exercise.order || a.index - b.index);

  const cards = [];
  for (const item of dayExercises) {
    const last = cards[cards.length - 1];
    if (last && last.order === item.exercise.order) {
      last.items.push(item);
    } else {
      cards.push({
        order: item.exercise.order,
        group: item.exercise.group,
        items: [item],
      });
    }
  }
  return cards;
}

export function renderScreen(state) {
  const activeElement = document.activeElement;
  const focusKey = activeElement && activeElement.dataset
    ? activeElement.dataset.focusKey
    : null;

  const { day, week } = state;

  document.body.dataset.day = String(day);

  byId('day-label').textContent = `${TEXT.dayPrefix} ${day}`;
  byId('day-name').textContent = DAY_NAMES[day];
  byId('week-label').textContent = `${TEXT.weekPrefix} ${week}`;
  const weekDeload = byId('week-deload');
  weekDeload.textContent = TEXT.deloadWeek;
  weekDeload.hidden = week !== 4;

  const mainSlot = byId('main-lift-slot');
  const bbbSlot = byId('bbb-slot');
  const accessorySlot = byId('accessory-slot');

  let cardIndex = 0;

  mainSlot.replaceChildren(buildMainCard(state, week, cardIndex));
  cardIndex += 1;

  const bbbCard = buildBbbCard(state, week, cardIndex);
  if (bbbCard) {
    bbbSlot.replaceChildren(bbbCard);
    bbbSlot.hidden = false;
    cardIndex += 1;
  } else {
    bbbSlot.replaceChildren();
    bbbSlot.hidden = true;
  }

  const cards = groupByCards(state.exercises, day);
  const nodes = cards.map((card) => {
    const node = card.group !== null && card.items.length > 1
      ? buildSupersetCard(card.group, card.items, week, cardIndex)
      : buildAccessoryCard(card.items[0].exercise, card.items[0].index, week, cardIndex);
    cardIndex += 1;
    return node;
  });
  accessorySlot.replaceChildren(...nodes);

  if (focusKey) {
    const target = [...document.querySelectorAll('[data-focus-key]')]
      .find((element) => element.dataset.focusKey === focusKey);
    if (target) {
      target.focus({ preventScroll: true });
    }
  }
}

// Сообщение об ошибке загрузки: экран дня скрывается, фиктивное состояние не показывается.
export function showLoadError(title, text) {
  const box = byId('app-message');
  box.replaceChildren(
    el('h1', 'app-message__title', title),
    el('p', 'app-message__text', text),
  );
  box.hidden = false;
  byId('day-view').hidden = true;
}

// Сообщение об ошибке записи: текущее состояние остаётся на экране, но не считается сохранённым.
export function showWriteError(title, text) {
  const box = byId('app-message');
  box.replaceChildren(
    el('h2', 'app-message__title', title),
    el('p', 'app-message__text', text),
  );
  box.hidden = false;
}

export function clearMessage() {
  const box = byId('app-message');
  box.replaceChildren();
  box.hidden = true;
  byId('day-view').hidden = false;
}
