type Dict = Record<string, any>;

/** config/app (nested, as the server stores it) to the flat form value of SPECS.settings. Missing parts stay missing. */
export function settingsToForm(doc: Dict | null | undefined): Dict {
  if (!doc) return {};
  const out: Dict = {};
  const put = (k: string, v: unknown) => {
    if (v !== undefined && v !== null) out[k] = v;
  };
  put('quietStart', doc.quietHours?.start);
  put('quietEnd', doc.quietHours?.end);
  for (const k of ['reelSessionSize', 'reelSessionsPerDay', 'assistantDailyLimit', 'opusPerUserPerDay', 'assistantMonthlyBudgetUsd', 'xpWeeklyCap', 'ambientDefault']) put(k, doc[k]);
  put('modelCheap', doc.models?.cheap);
  put('modelDeep', doc.models?.deep);
  return out;
}

/** Flat form value to the nested document (what the server writes). The screen sends the flat value; this is for display and tests. */
export function formToSettings(form: Dict): Dict {
  const out: Dict = {};
  if (form.quietStart !== undefined || form.quietEnd !== undefined) out.quietHours = { start: form.quietStart, end: form.quietEnd };
  for (const k of ['reelSessionSize', 'reelSessionsPerDay', 'assistantDailyLimit', 'opusPerUserPerDay', 'assistantMonthlyBudgetUsd', 'xpWeeklyCap', 'ambientDefault']) {
    if (form[k] !== undefined) out[k] = form[k];
  }
  if (form.modelCheap !== undefined || form.modelDeep !== undefined) out.models = { cheap: form.modelCheap, deep: form.modelDeep };
  return out;
}
