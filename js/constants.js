/* Константы программы, лимиты, тексты и ключи хранилища. */

export const STATE_SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'workout531.state.v1';
export const BACKUP_VERSION = 'WORKOUT v2';

export const INITIAL_CYCLE = 1;
export const INITIAL_WEEK = 1;
export const INITIAL_DAY = 1;

// Округление весов 5/3/1 и BBB: ближайшее кратное 2,5 кг, середина шага — вверх.
export const ROUNDING_STEP_KG = 2.5;

// Схема 5/3/1 по неделям: проценты от ТМ, целевые повторы и признак AMRAP верхнего подхода.
export const MAIN_SCHEME = {
  1: [
    { percent: 65, reps: 5, amrap: false },
    { percent: 75, reps: 5, amrap: false },
    { percent: 85, reps: 5, amrap: true },
  ],
  2: [
    { percent: 70, reps: 3, amrap: false },
    { percent: 80, reps: 3, amrap: false },
    { percent: 90, reps: 3, amrap: true },
  ],
  3: [
    { percent: 75, reps: 5, amrap: false },
    { percent: 85, reps: 3, amrap: false },
    { percent: 95, reps: 1, amrap: true },
  ],
  4: [
    { percent: 40, reps: 5, amrap: false },
    { percent: 50, reps: 5, amrap: false },
    { percent: 60, reps: 5, amrap: false },
  ],
};

export const BBB_PERCENT = 50;
export const BBB_SETS = 5;
export const BBB_REPS = 10;
export const BBB_WEEKS = [1, 2, 3];

// Базовое движение 5/3/1 и BBB для каждого дня.
export const DAY_TO_LIFT = {
  1: 'deadlift',
  2: 'bench',
  3: 'squat',
  4: 'press',
};

export const DAY_NAMES = {
  1: 'Становая',
  2: 'Жим лёжа',
  3: 'Присед',
  4: 'Жим стоя',
};

export const BBB_BY_DAY = {
  1: null,
  2: { name: 'Жим лёжа на наклонной', lift: 'bench' },
  3: { name: 'Присед', lift: 'squat' },
  4: { name: 'Жим стоя', lift: 'press' },
};

// Шаг добивки по умолчанию (в том числе для гантелей, штанг и подтягиваний).
export const DEFAULT_EXERCISE_STEP_KG = 2.5;

// Жесты и завершение дня (этап 4).
export const SWIPE_THRESHOLD_PX = 60;
export const SWIPE_WIDTH_RATIO = 0.25;
export const SWIPE_ANIMATION_MS = 220;
export const LONG_PRESS_MS = 600;
export const LONG_PRESS_TOLERANCE_PX = 10;
export const FINISH_LOCK_MS = 400;
export const DAYS_COUNT = 4;

// Типы упражнений при добавлении: задают только диапазон повторов (ТЗ 2.10.9).
export const EXERCISE_TYPES = {
  base: { label: 'База', range: { min: 5, max: 8 } },
  heavy: { label: 'Тяжёлое', range: { min: 8, max: 12 } },
  isolation: { label: 'Изоляция', range: { min: 12, max: 15 } },
};
export const NEW_EXERCISE_SETS = 3;

export const LIMITS = {
  setsMin: 1,
  setsMax: 10,
  actualMin: 0,
  actualMax: 99,
  rangeMin: 1,
  rangeMax: 30,
  nameMaxLength: 60,
  weightMin: 0,
  tmMinExclusive: 0,
  stepMinExclusive: 0,
};

export const TEXT = {
  dayPrefix: 'ДЕНЬ',
  weekPrefix: 'Неделя',
  deloadWeek: 'Разгрузка · Deload',
  pauseMark: 'Пауза · Deload',
  planPrefix: 'План: ',
  enterWeight: 'Вписать вес',
  kg: 'кг',
  mainLiftTitle: '5/3/1',
  bbbTitle: 'BBB',
  supersetTitle: 'Суперсет',
  factLegend: 'Факт',
  factAriaLabel: 'Факт, подход',
  setLabelPrefix: 'Подход',
  loadErrorTitle: 'Не удалось загрузить тренировку',
  initialSaveErrorTitle: 'Не удалось сохранить данные',
  saveErrorTitle: 'Не удалось сохранить изменения',
  corruptDataSuffix: 'Сохранённые данные не изменены.',
  storageReadError:
    'Не удалось прочитать данные из локального хранилища браузера. Проверьте, разрешено ли хранилище для этого сайта.',
  storageWriteError:
    'Не удалось сохранить данные в локальном хранилище браузера. Проверьте, доступно ли хранилище и не переполнено ли оно. Изменения не применены.',
  jsonParseError: 'Сохранённые данные повреждены: не удалось разобрать JSON.',
  factError: 'Введите целое число от 0 до 99 или оставьте поле пустым.',
  editButton: 'Изменить',
  editAriaPrefix: 'Изменить:',
  weightLabel: 'Рабочий вес',
  stepLabel: 'Шаг',
  setsLabel: 'Количество подходов',
  weightError: 'Рабочий вес: введите число не меньше 0 или оставьте поле пустым.',
  stepError: 'Шаг: введите число больше 0.',
  setsError: 'Количество подходов: введите целое число от 1 до 10.',
  weightPlaceholder: 'Не задан',
  saveAction: 'Сохранить',
  cancelAction: 'Отменить',
  finishDialogTitle: 'Завершить день?',
  finishDialogConfirm: 'Завершить',
  finishDialogText: 'День, неделя и цикл перейдут к следующему шагу программы.',
  settingsTitle: 'Настройки',
  settingsBack: 'Назад',
  settingsClose: 'Закрыть настройки',
  tmSectionTitle: 'Изменить ТМ',
  tmFieldLabels: {
    deadlift: 'Становая',
    bench: 'Жим лёжа',
    squat: 'Присед',
    press: 'Жим стоя',
  },
  tmError: 'Введите конечное положительное число (например, 100 или 102,5).',
  tmSavedMessage: 'ТМ сохранены. Веса 5/3/1 и BBB пересчитаны.',
  newExerciseSectionTitle: 'Добавить упражнение',
  newExerciseNameLabel: 'Название',
  newExerciseDayLabel: 'День',
  newExerciseDayOptionPrefix: 'День',
  newExerciseTypeLabel: 'Тип',
  newExerciseWeightLabel: 'Стартовый вес',
  newExerciseWeightPlaceholder: 'Не задан',
  newExerciseNameError: 'Введите название длиной от 1 до 60 символов без переводов строк и управляющих символов.',
  newExerciseDayError: 'Выберите день от 1 до 4.',
  newExerciseTypeError: 'Выберите тип упражнения.',
  newExerciseWeightError: 'Стартовый вес: введите число не меньше 0 или оставьте поле пустым.',
  duplicateExerciseError: 'Упражнение с таким названием уже есть в выбранном дне.',
  addAction: 'Добавить',
  saveTmAction: 'Сохранить ТМ',
  exerciseAddedMessage: 'Упражнение добавлено.',
  settingsSaveError: 'Не удалось сохранить изменения. Проверьте доступность локального хранилища.',
  backupSectionTitle: 'Бэкап',
  backupExportAction: 'Экспортировать',
  backupImportAction: 'Импортировать',
  backupCopiedMessage: 'Скопировано. Вставьте текст в Заметки',
  backupCopyFallbackMessage: 'Не удалось скопировать автоматически. Выделите текст в поле и скопируйте вручную.',
  backupTextLabel: 'Текст бэкапа',
  backupImportTextLabel: 'Текст бэкапа для импорта',
  backupImportPlaceholder: 'Вставьте сюда текст WORKOUT v2',
  backupPasteAction: 'Вставить из буфера',
  backupPasteError: 'Не удалось вставить из буфера. Вставьте текст вручную.',
  backupCheckAction: 'Проверить и импортировать',
  backupEmptyError: 'Вставьте текст бэкапа.',
  backupConfirmText: 'Заменить текущие данные импортированным бэкапом? Текущее состояние будет полностью заменено.',
  backupConfirmAction: 'Заменить',
  backupCorruptNote: 'Сохранённые данные повреждены. Изменение ТМ и добавление упражнений недоступны. Восстановите состояние, импортировав бэкап WORKOUT v2.',
  backupOnlyV2: 'Поддерживается только WORKOUT v2.',
};
