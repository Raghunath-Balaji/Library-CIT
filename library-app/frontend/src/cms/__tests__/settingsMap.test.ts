import { formToSettings, settingsToForm } from '../settingsMap';

const form = { quietStart: '22:00', quietEnd: '07:00', reelSessionSize: 10, reelSessionsPerDay: 3, assistantDailyLimit: 20, opusPerUserPerDay: 3, assistantMonthlyBudgetUsd: 25, modelCheap: 'c', modelDeep: 'd', xpWeeklyCap: 300, ambientDefault: 'soft-pad' };

describe('settingsMap', () => {
  it('maps the flat form to the nested document and back without loss', () => {
    const doc = formToSettings(form);
    expect(doc.quietHours).toEqual({ start: '22:00', end: '07:00' });
    expect(doc.models).toEqual({ cheap: 'c', deep: 'd' });
    expect(doc.reelSessionSize).toBe(10);
    expect(settingsToForm(doc)).toEqual(form);
  });
  it('a missing or partial document gives an empty or partial form', () => {
    expect(settingsToForm(null)).toEqual({});
    expect(settingsToForm({ quietHours: { start: '21:00' }, xpWeeklyCap: 100, junk: 1 })).toEqual({ quietStart: '21:00', xpWeeklyCap: 100 });
  });
  it('does not invent nested groups from nothing', () => {
    expect(formToSettings({})).toEqual({});
    expect(formToSettings({ xpWeeklyCap: 1 })).toEqual({ xpWeeklyCap: 1 });
  });
});
