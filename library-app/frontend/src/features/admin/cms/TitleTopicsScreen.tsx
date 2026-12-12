import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { cmsRepository } from '../../../services/cms/cmsRepository';
import { cmsApi } from '../../../services/cms/cmsApi';
import { CatalogIndex, CatalogTitle, loadCatalog } from '../../../services/catalogRepository';
import { useStack } from '../../nav/SimpleStack';
import { errText } from './session';

const SOURCE: Record<string, string> = { ddc: 'from call number', summary: 'from summary', admin: 'added by you', llm: 'from model' };
type Entry = { slug: string; source: string };

export const TitleTopicsScreen: React.FC = () => {
  const stack = useStack();
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null);
  const [q, setQ] = useState('');
  const [title, setTitle] = useState<CatalogTitle | null>(null);
  const [topics, setTopics] = useState<Entry[]>([]);
  const [vocab, setVocab] = useState<string[]>([]);
  const [contentStatus, setContentStatus] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadCatalog().then((c) => live && setCatalog(c)).catch((e) => live && setMessage(errText(e)));
    cmsRepository.allIds('topics').then((v) => live && setVocab(v)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const results = useMemo(() => (catalog && q.trim().length >= 2 && !title ? catalog.search(q, { limit: 8 }) : []), [catalog, q, title]);

  const pick = async (t: CatalogTitle) => {
    setTitle(t);
    setMessage(null);
    setTerm('');
    try {
      const [doc, content] = await Promise.all([cmsRepository.getTitle(t.id), cmsRepository.getDoc('titleContent', t.id)]);
      setTopics(doc?.topics ?? []);
      setContentStatus(content ? content.status : null);
    } catch (e) {
      setMessage(errText(e));
    }
  };

  const apply = async (add: string[], remove: string[]) => {
    if (busy || !title) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await cmsApi.setTitleTopics(title.id, add, remove);
      setTopics(r.topics);
      setTerm('');
      setMessage(remove.length ? 'Removed. It will stay removed when topics are re-assigned automatically.' : 'Added.');
    } catch (e) {
      setMessage(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const have = new Set(topics.map((t) => t.slug));
  const t = term.trim().toLowerCase();
  const suggestions = t ? vocab.filter((s) => s.includes(t) && !have.has(s)).slice(0, 8) : [];
  const canAdd = !!t && vocab.includes(t) && !have.has(t);

  return (
    <ScrollView className="flex-1 bg-appBg" contentContainerStyle={{ padding: 16, paddingBottom: 100 }} keyboardShouldPersistTaps="handled">
      <Text className="text-lg font-black text-slate-900 mb-1">Topics of a book</Text>
      <Text className="text-xs text-slate-500 mb-3">Your changes always win over automatic ones.</Text>

      {!title ? (
        <View>
          <TextInput testID="topics-search" value={q} onChangeText={setQ} placeholder="Search a title or author" placeholderTextColor="#94a3b8" autoCapitalize="none" className="bg-white text-slate-900 px-3 py-2 rounded-lg text-sm mb-2" />
          {!catalog ? <Text className="text-xs text-slate-500">Loading the catalog...</Text> : null}
          {results.map((r) => (
            <Pressable key={r.id} testID={`pick-${r.id}`} onPress={() => void pick(r)} className="bg-white rounded-xl p-3 mb-2">
              <Text className="text-sm font-bold text-slate-900">{r.title}</Text>
              <Text className="text-xs text-slate-500">{`${r.authors.join(', ')} ${r.callNo ? `| ${r.callNo}` : ''}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View>
          <View className="bg-white rounded-xl p-3 mb-3">
            <Text className="text-sm font-bold text-slate-900">{title.title}</Text>
            <Text className="text-xs text-slate-500">{title.id}</Text>
            <Text testID="content-status" className="text-xs text-slate-600 mt-1">{contentStatus ? `Summary: ${contentStatus.replace('_', ' ')}` : 'No summary yet'}</Text>
            <View className="flex-row mt-2">
              <Pressable testID="open-content" onPress={() => stack.push('editor', contentStatus ? { type: 'titleContent', id: title.id } : { type: 'titleContent' })} className="px-3 py-1.5 mr-2 rounded-full bg-slate-100">
                <Text className="text-xs font-bold text-slate-700">{contentStatus ? 'Open summary' : 'Write summary'}</Text>
              </Pressable>
              <Pressable testID="change-title" onPress={() => { setTitle(null); setTopics([]); setContentStatus(null); }} className="px-3 py-1.5 rounded-full bg-slate-100">
                <Text className="text-xs font-bold text-slate-700">Choose another</Text>
              </Pressable>
            </View>
          </View>

          {topics.length === 0 ? <Text className="text-xs text-slate-500 mb-2">No topics yet.</Text> : null}
          {topics.map((e) => (
            <View key={e.slug} className="flex-row items-center bg-white rounded-xl px-3 py-2 mb-2">
              <View className="flex-1">
                <Text className="text-sm font-bold text-slate-900">{e.slug}</Text>
                <Text className="text-[11px] text-slate-500">{SOURCE[e.source] ?? e.source}</Text>
              </View>
              <Pressable testID={`remove-${e.slug}`} disabled={busy} onPress={() => void apply([], [e.slug])} className="px-3 py-1.5 rounded-full bg-slate-200">
                <Text className="text-xs font-bold text-slate-700">Remove</Text>
              </Pressable>
            </View>
          ))}

          <Text className="text-xs font-bold text-slate-700 mt-3 mb-1">Add a topic</Text>
          <TextInput testID="topics-term" value={term} onChangeText={setTerm} autoCapitalize="none" placeholder="Start typing a topic" placeholderTextColor="#94a3b8" className="bg-white text-slate-900 px-3 py-2 rounded-lg text-sm mb-2" />
          <View className="flex-row flex-wrap">
            {suggestions.map((s) => (
              <Pressable key={s} testID={`suggest-${s}`} onPress={() => setTerm(s)} className="px-3 py-1 mr-2 mb-2 rounded-full bg-slate-200">
                <Text className="text-xs text-slate-700">{s}</Text>
              </Pressable>
            ))}
          </View>
          {t && !canAdd && !have.has(t) && !suggestions.length ? <Text testID="unknown-topic" className="text-xs text-red-600 mb-2">That topic is not in the topic list. Add it under Topics first.</Text> : null}
          <Pressable testID="topics-add" disabled={!canAdd || busy} onPress={() => void apply([t], [])} className={`py-2.5 rounded-full items-center ${canAdd && !busy ? 'bg-sky-600' : 'bg-slate-300'}`}>
            <Text className="text-sm font-bold text-white">Add topic</Text>
          </Pressable>
        </View>
      )}
      {message ? <Text testID="topics-message" className="text-sm text-slate-800 mt-3">{message}</Text> : null}
    </ScrollView>
  );
};
