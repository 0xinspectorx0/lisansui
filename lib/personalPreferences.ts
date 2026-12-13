import { isValidExamDate } from './examDate';

export const MIN_DAILY_GOAL = 1;
export const MAX_DAILY_GOAL = 9999;
export const MAX_EXAM_NAME_LENGTH = 60;

export type ExamPreferenceMode = 'preset' | 'custom';

export interface ExamPreset {
  id: string;
  label: string;
  dateIso: string;
}

export const EXAM_PRESETS: ExamPreset[] = [
  { id: 'lisans_2027', label: 'KPSS Lisans (GY-GK)', dateIso: '2027-07-18' },
  { id: 'ags_2027', label: 'MEB-AGS / ÖABT', dateIso: '2027-07-25' },
  { id: 'onlisans_2028', label: 'KPSS Ön Lisans', dateIso: '2028-09-03' },
  { id: 'ortaogretim_2028', label: 'KPSS Ortaöğretim', dateIso: '2028-09-17' },
];

/** Stored as the authenticated user's user_data row with kind = 'settings'. */
export interface UserSettings {
  dailyGoal: number;
  examPresetId: string;
  examMode: ExamPreferenceMode;
  customExamName: string;
  customExamDate: string | null;
  autoClearMistakes: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  dailyGoal: 60,
  examPresetId: 'lisans_2027',
  examMode: 'preset',
  customExamName: '',
  customExamDate: null,
  autoClearMistakes: true,
};

export interface PersonalPreferenceDraft {
  dailyGoal: string;
  examPresetId: string;
  examMode: ExamPreferenceMode;
  customExamName: string;
  customExamDate: string;
}

/** Tolerates legacy v2 settings and damaged cache/cloud values. */
export function normalizeUserSettings(input: unknown): UserSettings {
  const raw = input && typeof input === 'object' && !Array.isArray(input)
    ? input as Record<string, unknown>
    : {};
  const numericGoal = Number(raw.dailyGoal);
  const dailyGoal = Number.isFinite(numericGoal) && numericGoal >= MIN_DAILY_GOAL
    ? Math.min(MAX_DAILY_GOAL, Math.trunc(numericGoal))
    : DEFAULT_USER_SETTINGS.dailyGoal;
  const candidatePreset = typeof raw.examPresetId === 'string' ? raw.examPresetId.trim() : '';
  const examPresetId = EXAM_PRESETS.some(preset => preset.id === candidatePreset)
    ? candidatePreset
    : DEFAULT_USER_SETTINGS.examPresetId;
  const customExamName = typeof raw.customExamName === 'string'
    ? raw.customExamName.trim().slice(0, MAX_EXAM_NAME_LENGTH)
    : '';
  const candidateDate = typeof raw.customExamDate === 'string' ? raw.customExamDate.trim() : '';
  const customValid = !!customExamName && isValidExamDate(candidateDate);
  const custom = raw.examMode === 'custom' && customValid;

  return {
    dailyGoal,
    examPresetId,
    examMode: custom ? 'custom' : 'preset',
    customExamName: custom ? customExamName : '',
    customExamDate: custom ? candidateDate : null,
    autoClearMistakes: typeof raw.autoClearMistakes === 'boolean'
      ? raw.autoClearMistakes
      : DEFAULT_USER_SETTINGS.autoClearMistakes,
  };
}

export function settingsFromDraft(
  current: UserSettings,
  draft: PersonalPreferenceDraft
): { ok: true; settings: UserSettings } | { ok: false; error: string } {
  const rawGoal = draft.dailyGoal.trim();
  if (!/^\d+$/.test(rawGoal)) {
    return { ok: false, error: 'Günlük soru hedefini tam sayı olarak girin.' };
  }
  const dailyGoal = Number(rawGoal);
  if (!Number.isSafeInteger(dailyGoal) || dailyGoal < MIN_DAILY_GOAL || dailyGoal > MAX_DAILY_GOAL) {
    return { ok: false, error: `Günlük hedef ${MIN_DAILY_GOAL}–${MAX_DAILY_GOAL} arasında olmalı.` };
  }

  if (draft.examMode === 'preset') {
    return {
      ok: true,
      settings: normalizeUserSettings({
        ...current,
        dailyGoal,
        examPresetId: draft.examPresetId,
        examMode: 'preset',
        customExamName: '',
        customExamDate: null,
      }),
    };
  }

  const customExamName = draft.customExamName.trim();
  const customExamDate = draft.customExamDate.trim();
  if (!customExamName) return { ok: false, error: 'Sınav adını yazın.' };
  if (customExamName.length > MAX_EXAM_NAME_LENGTH) {
    return { ok: false, error: `Sınav adı en fazla ${MAX_EXAM_NAME_LENGTH} karakter olabilir.` };
  }
  if (!isValidExamDate(customExamDate)) {
    return { ok: false, error: 'Geçerli bir sınav tarihi girin (ör. 2027-07-18).' };
  }

  return {
    ok: true,
    settings: normalizeUserSettings({
      ...current,
      dailyGoal,
      examPresetId: draft.examPresetId,
      examMode: 'custom',
      customExamName,
      customExamDate,
    }),
  };
}

export interface ResolvedExamPreference {
  dateIso: string;
  label: string;
  source: 'personal' | 'admin' | 'preset';
}

/** Personal customization wins; the admin calendar is the shared fallback. */
export function resolveExamPreference(
  settings: UserSettings,
  preset: { label: string; dateIso: string },
  adminExamDate?: string | null
): ResolvedExamPreference {
  if (
    settings.examMode === 'custom' &&
    settings.customExamName.trim() &&
    settings.customExamDate &&
    isValidExamDate(settings.customExamDate)
  ) {
    return {
      dateIso: settings.customExamDate,
      label: settings.customExamName.trim(),
      source: 'personal',
    };
  }
  if (adminExamDate && isValidExamDate(adminExamDate)) {
    return {
      dateIso: adminExamDate,
      label: `${preset.label} • yönetici takvimi`,
      source: 'admin',
    };
  }
  return { dateIso: preset.dateIso, label: preset.label, source: 'preset' };
}
