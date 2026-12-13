import { ContentSpec, FieldSpec } from '../types';
import { isFull } from '../../config/edition';

const num = (key: string, label: string, min: number, max: number): FieldSpec => ({ key, label, kind: 'number', required: true, min, max });

/** Paid-assistant fields: models, per-user deep answers, monthly budget. Only the full edition has them (mirrored in backend/app/cms/specs.py). */
export const PARKED_SETTINGS = ['opusPerUserPerDay', 'assistantMonthlyBudgetUsd', 'modelCheap', 'modelDeep'];

const base: ContentSpec = {
  type: 'settings', label: 'Settings', collection: 'config', titleKey: 'quietStart', naturalKey: 'app',
  fields: [
    { key: 'quietStart', label: 'Quiet hours start (HH:MM)', kind: 'text', required: true, pattern: 'hhmm' },
    { key: 'quietEnd', label: 'Quiet hours end (HH:MM)', kind: 'text', required: true, pattern: 'hhmm' },
    num('reelSessionSize', 'Reels per session', 3, 20),
    num('reelSessionsPerDay', 'Reel sessions per day', 1, 10),
    num('assistantDailyLimit', 'Assistant questions per day', 1, 100),
    num('opusPerUserPerDay', 'Deep-model answers per user per day', 0, 20),
    num('assistantMonthlyBudgetUsd', 'Assistant monthly budget (USD)', 0, 500),
    // audit:allow model names are option labels in the settings form; no model is called in the free edition
    { key: 'modelCheap', label: 'Cheap model', kind: 'select', required: true, options: ['claude-haiku-5-5'] },
    // audit:allow model names are option labels in the settings form; no model is called in the free edition
    { key: 'modelDeep', label: 'Deep model', kind: 'select', required: true, options: ['claude-opus-5-5'] },
    num('xpWeeklyCap', 'XP weekly cap', 0, 2000),
    { key: 'ambientDefault', label: 'Default ambient sound', kind: 'select', required: true, options: ['soft-pad', 'rain-hush', 'warm-drone', 'night-bells'] }
  ]
};
export const settingsSpec: ContentSpec = isFull() ? base : { ...base, fields: base.fields.filter((f) => !PARKED_SETTINGS.includes(f.key)) };
