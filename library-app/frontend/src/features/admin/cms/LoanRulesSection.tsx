import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ContentForm } from '../../../cms/ContentForm';
import { SPECS } from '../../../cms/specs';
import { DEFAULT_LOAN_RULES } from '../../../cms/specs/loanRules';
import { validate } from '../../../cms/validate';
import { Issue } from '../../../cms/types';
import { cmsRepository } from '../../../services/cms/cmsRepository';
import { cmsApi } from '../../../services/cms/cmsApi';
import { errText } from './session';

/** Second form on the Settings screen: config/rules, saved on its own so the app settings form is untouched. */
export const LoanRulesSection: React.FC = () => {
  const [value, setValue] = useState<Record<string, unknown>>(DEFAULT_LOAN_RULES);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    cmsRepository
      .loadLoanRules()
      .then((r) => live && r && setValue({ ...DEFAULT_LOAN_RULES, ...r }))
      .catch((e) => live && setMessage(errText(e)));
    return () => {
      live = false;
    };
  }, []);

  const issues = useMemo(() => [...validate(SPECS.loanRules, value, { now: new Date().toISOString() }), ...serverIssues], [value, serverIssues]);

  const save = async () => {
    if (busy) return;
    if (issues.length > 0) {
      setMessage('Fix the highlighted fields first.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await cmsApi.saveLoanRules(value);
      setServerIssues([]);
      setMessage('Saved. New rules apply to the next renewal and the next morning job.');
    } catch (e) {
      const pairs = (e as { issues?: [string, string][] }).issues ?? [];
      setServerIssues(pairs.map(([field, code]) => ({ field, code: code as Issue['code'] })));
      setMessage(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="mt-8">
      <Text className="text-lg font-black text-slate-900 mb-1">Loan rules</Text>
      <Text className="text-xs text-slate-500 mb-4">How long books are lent, renewals and reminder timing.</Text>
      <ContentForm spec={SPECS.loanRules} value={value} onChange={(v) => { setServerIssues([]); setValue(v); }} errors={issues} />
      {message ? <Text testID="loanrules-message" className="text-sm text-slate-800 mb-3">{message}</Text> : null}
      <Pressable testID="loanrules-save" disabled={busy} onPress={() => void save()} className={`py-3 rounded-full items-center ${busy ? 'bg-slate-300' : 'bg-sky-600'}`}>
        <Text className="text-sm font-bold text-white">Save loan rules</Text>
      </Pressable>
    </View>
  );
};
