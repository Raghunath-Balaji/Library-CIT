import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ContentForm } from '../../../cms/ContentForm';
import { SPECS } from '../../../cms/specs';
import { validate } from '../../../cms/validate';
import { Issue } from '../../../cms/types';
import { settingsToForm } from '../../../cms/settingsMap';
import { cmsRepository } from '../../../services/cms/cmsRepository';
import { cmsApi } from '../../../services/cms/cmsApi';
import { errText } from './session';
import { LoanRulesSection } from './LoanRulesSection';

export const SettingsScreen: React.FC = () => {
  const [value, setValue] = useState<Record<string, unknown>>({});
  const [loaded, setLoaded] = useState(false);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    cmsRepository
      .loadConfig()
      .then((c) => live && setValue(settingsToForm(c)))
      .catch((e) => live && setMessage(errText(e)))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);

  const issues = useMemo(() => [...validate(SPECS.settings, value, { now: new Date().toISOString() }), ...serverIssues], [value, serverIssues]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await cmsApi.saveSettings(value);
      setServerIssues([]);
      setMessage(`Saved. Students pick this up on their next sync (version ${r.configV}).`);
    } catch (e) {
      const pairs = (e as { issues?: [string, string][] }).issues ?? [];
      setServerIssues(pairs.map(([field, code]) => ({ field, code: code as Issue['code'] })));
      setMessage(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return <Text className="p-4 text-sm text-slate-500">Loading...</Text>;
  return (
    <ScrollView className="flex-1 bg-appBg" contentContainerStyle={{ padding: 16, paddingBottom: 100 }} keyboardShouldPersistTaps="handled">
      <Text className="text-lg font-black text-slate-900 mb-1">Settings</Text>
      <Text className="text-xs text-slate-500 mb-4">App-wide limits and defaults. Only admins can change them.</Text>
      <ContentForm spec={SPECS.settings} value={value} onChange={(v) => { setServerIssues([]); setValue(v); }} errors={issues} />
      {message ? <Text testID="settings-message" className="text-sm text-slate-800 mb-3">{message}</Text> : null}
      <View>
        <Pressable testID="settings-save" disabled={busy} onPress={() => void save()} className={`py-3 rounded-full items-center ${busy ? 'bg-slate-300' : 'bg-sky-600'}`}>
          <Text className="text-sm font-bold text-white">Save settings</Text>
        </Pressable>
      </View>
      <LoanRulesSection />
    </ScrollView>
  );
};
