import React, { useEffect, useState } from 'react';
import { ScrollView, Pressable, Text, View } from 'react-native';
import { useCatalog } from '../../hooks/useCatalog';
import { availableFor } from '../../services/availabilityRepository';
import { getTitleContent, getTopicNames, TitleContent } from '../../services/contentRepository';

const COVERAGE_TEXT: Record<'catalog' | 'summary', string> = {
  catalog: 'Catalog details only. The summary and chapter list have not been imported for this book yet.',
  summary: 'Contents list not yet imported.'
};

export interface TitleInfoProps {
  id: string;
  /** Called with a shelf/section id so the host can open the 3D map on it. */
  onShowOnMap?: (section: string) => void;
}

export const TitleInfoScreen: React.FC<TitleInfoProps> = ({ id, onShowOnMap }) => {
  const { catalog } = useCatalog();
  const title = catalog?.getTitle(id);
  const [live, setLive] = useState<{ available: number; backOn?: string } | null>(null);
  const [content, setContent] = useState<TitleContent | null>(null);
  const [topicNames, setTopicNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let on = true;
    getTitleContent(id)
      .then((c) => on && setContent(c))
      .catch(() => on && setContent({ chapters: [], coverage: 'catalog' }));
    getTopicNames().then((n) => on && setTopicNames(n)).catch(() => undefined);
    return () => { on = false; };
  }, [id]);

  useEffect(() => {
    if (!catalog || !title) return;
    let on = true;
    availableFor(title.id, catalog.availDeptOf(title))
      .then((a) => on && setLive(a))
      .catch(() => on && setLive(null));
    return () => { on = false; };
  }, [catalog, title]);

  if (!title) return <Text className="p-4 text-slate-500">Loading...</Text>;
  const available = live ? live.available : title.issuable;

  return (
    <ScrollView className="flex-1 bg-white" contentContainerStyle={{ padding: 16 }}>
      <Text className="text-xl font-black text-slate-900">{title.title}</Text>
      <Text className="text-sm text-slate-600 mt-1">{title.authors.join(', ')}</Text>
      <Text className="text-xs text-slate-500 mt-1">
        {[title.year, title.departments.join(', '), title.callNo && `Call no ${title.callNo}`].filter(Boolean).join(' · ')}
      </Text>
      <View className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
        <Text testID="availability" className="text-sm font-semibold text-slate-900">
          {available > 0 ? `${available} of ${title.copies} copies on the shelf` : 'No copy on the shelf right now'}
        </Text>
        {available === 0 && live?.backOn ? <Text className="text-xs text-slate-500 mt-1">Back on {live.backOn}</Text> : null}
        <Text className="text-xs text-slate-500 mt-1">Section {title.section}</Text>
      </View>
      {title.topics.length > 0 ? (
        <View className="flex-row flex-wrap mt-4">
          {title.topics.map((s) => (
            <View key={s} className="px-2 py-0.5 mr-2 mb-2 rounded-full bg-sky-50 border border-sky-200">
              <Text className="text-xs text-sky-700">{topicNames[s] ?? s.replace(/-/g, ' ')}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {content?.hook ? <Text className="text-sm italic text-slate-700 mt-2">{content.hook}</Text> : null}
      {content?.summary ? <Text className="text-sm text-slate-800 mt-3">{content.summary}</Text> : null}
      {content?.bestFor || content?.difficulty ? (
        <Text className="text-xs text-slate-500 mt-2">
          {[content.difficulty, content.bestFor && `Best for: ${content.bestFor}`].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      {content?.keyTopics && content.keyTopics.length > 0 ? (
        <View className="flex-row flex-wrap mt-3">
          {content.keyTopics.map((k) => (
            <View key={k} className="px-2 py-0.5 mr-2 mb-2 rounded-full bg-slate-50 border border-slate-200">
              <Text className="text-xs text-slate-700">{k}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {content && content.chapters.length > 0 ? (
        <View className="mt-3">
          <Text className="text-sm font-bold text-slate-900">Chapters</Text>
          {content.chapters.map((c, i) => (
            <Text key={`${i}-${c}`} className="text-sm text-slate-700 mt-1">{c}</Text>
          ))}
        </View>
      ) : null}
      {onShowOnMap ? (
        <Pressable testID="show-on-map" onPress={() => onShowOnMap(title.section)} className="mt-4 py-3 rounded-xl bg-sky-600 items-center">
          <Text className="text-white font-bold">Show on map</Text>
        </Pressable>
      ) : null}
      {content && content.coverage !== 'full' ? (
        <Text testID="coverage" className="text-xs text-slate-400 mt-4">{COVERAGE_TEXT[content.coverage]}</Text>
      ) : null}
    </ScrollView>
  );
};
