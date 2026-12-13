import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Book, UserPreferences } from '../types';
import { LibraryApiService } from '../services/api';
import { RecommendationService } from '../services/recommendationService';
import { RoadmapService } from '../services/roadmapService';
import { BookDetailModal } from '../components/BookDetailModal';
import { getReadableShelfName } from '../utils/shelfUtils';

const CheckIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
  <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 13l4 4L19 7"
      stroke={color}
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const ChevronRightIcon: React.FC<{ color?: string }> = ({ color = '#94a3b8' }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 18l6-6-6-6"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const RoadmapsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const roadmaps = useMemo(() => RoadmapService.getRoadmaps(), []);
  const [books, setBooks] = useState<Book[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences>(() => RecommendationService.getPreferences());
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string>(
    () => prefs.activeRoadmapId || roadmaps[0]?.id || ''
  );
  const [detailBook, setDetailBook] = useState<Book | null>(null);

  useEffect(() => {
    LibraryApiService.getBooks().then(setBooks).catch(() => {});
    const unsubBooks = LibraryApiService.subscribeToBooks(setBooks);
    const unsubPrefs = RecommendationService.subscribe((next) => {
      setPrefs(next);
      if (next.activeRoadmapId) setSelectedRoadmapId(next.activeRoadmapId);
    });
    return () => {
      unsubBooks();
      unsubPrefs();
    };
  }, []);

  const currentRoadmap =
    roadmaps.find((r) => r.id === selectedRoadmapId) || roadmaps[0] || null;
  const completedSet = new Set(prefs.completedRoadmapNodes || []);
  const isFollowing = currentRoadmap ? prefs.activeRoadmapId === currentRoadmap.id : false;

  const completedCount = currentRoadmap
    ? currentRoadmap.milestones.filter((m) => completedSet.has(m.id)).length
    : 0;
  const totalCount = currentRoadmap?.milestones.length || 0;

  return (
    <View className="flex-1 bg-appBg">
      <ScrollView
        className="flex-1 bg-appBg"
        contentContainerStyle={{
          paddingTop: safeTopPadding + 8,
          paddingHorizontal: 20,
          paddingBottom: 130
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header (leaves room on top-right for Profile avatar) */}
        <View className="pr-14 mb-4">
          <Text className="text-2xl font-black text-slate-900 tracking-tight">Roadmaps</Text>
          <Text className="text-xs text-slate-500 mt-0.5">
            Curated study paths & library books for your target role
          </Text>
        </View>

        {/* Horizontal Roadmap Picker */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-row mb-5"
        >
          {roadmaps.map((rm) => {
            const active = rm.id === currentRoadmap?.id;
            return (
              <Pressable
                key={rm.id}
                onPress={() => setSelectedRoadmapId(rm.id)}
                className={`px-4 py-2 rounded-full mr-2 ${
                  active ? 'bg-slate-900' : 'bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    active ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  {rm.title}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {currentRoadmap && (
          <>
            {/* Selected Roadmap Summary Card */}
            <View className="bg-white rounded-xl p-4 mb-6 shadow-xs">
              <View className="flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-base font-black text-slate-900">
                    {currentRoadmap.title}
                  </Text>
                  <Text className="text-xs text-slate-500 mt-1 leading-4">
                    {currentRoadmap.subtitle}
                  </Text>
                </View>
                <Pressable
                  onPress={() => RecommendationService.setActiveRoadmap(currentRoadmap.id)}
                  className={`px-3.5 py-1.5 rounded-full ${
                    isFollowing ? 'bg-emerald-100' : 'bg-sky-600'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      isFollowing ? 'text-emerald-800' : 'text-white'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </Text>
                </Pressable>
              </View>

              <View className="mt-3.5">
                <View className="flex-row justify-between mb-1">
                  <Text className="text-[11px] font-bold text-slate-500">
                    Progress
                  </Text>
                  <Text className="text-[11px] font-bold text-slate-700">
                    {completedCount} / {totalCount} milestones
                  </Text>
                </View>
                <View className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <View
                    style={{
                      width: `${totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0}%`,
                      backgroundColor: currentRoadmap.accentColor
                    }}
                    className="h-full rounded-full"
                  />
                </View>
              </View>
            </View>

            {/* Vertical roadmap.sh-Style Milestone Graph */}
            {currentRoadmap.milestones.map((milestone, idx) => {
              const isLast = idx === currentRoadmap.milestones.length - 1;
              const isDone = completedSet.has(milestone.id);
              const matchedBooks = RoadmapService.getBooksForMilestone(milestone, books);

              return (
                <View key={milestone.id} className="flex-row">
                  {/* Left Node & Connector Line */}
                  <View className="w-8 items-center">
                    <Pressable
                      onPress={() => RecommendationService.toggleRoadmapNode(milestone.id)}
                      className={`w-6 h-6 rounded-full items-center justify-center ${
                        isDone ? 'bg-emerald-500' : 'bg-white'
                      }`}
                    >
                      {isDone ? (
                        <CheckIcon color="#ffffff" />
                      ) : (
                        <Text className="text-xs font-black text-slate-700">{idx + 1}</Text>
                      )}
                    </Pressable>
                    {!isLast && <View className="w-0.5 flex-1 bg-slate-300 my-1 min-h-[28px]" />}
                  </View>

                  {/* Right Milestone Card */}
                  <View className={`flex-1 ml-3 ${isLast ? 'pb-2' : 'pb-5'}`}>
                    <View className="bg-white rounded-xl p-4 shadow-xs">
                      <View className="flex-row items-center justify-between mb-1">
                        <Text className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                          {milestone.level}
                        </Text>
                        <Pressable
                          onPress={() => RecommendationService.toggleRoadmapNode(milestone.id)}
                        >
                          <Text
                            className={`text-[11px] font-bold ${
                              isDone ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {isDone ? 'Completed' : 'Mark Done'}
                          </Text>
                        </Pressable>
                      </View>

                      <Text className="text-sm font-black text-slate-900">
                        {milestone.title}
                      </Text>
                      <Text className="text-xs text-slate-500 mt-1 leading-4">
                        {milestone.description}
                      </Text>

                      {/* Matched Library Books to Study */}
                      {matchedBooks.length > 0 && (
                        <View className="mt-3 pt-2.5 border-t border-slate-100">
                          <Text className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                            Books in Library
                          </Text>
                          {matchedBooks.map((b) => {
                            const avail =
                              typeof b.availableCount === 'number'
                                ? b.availableCount
                                : b.status === 'on_shelf'
                                ? 1
                                : 0;
                            return (
                              <Pressable
                                key={b.id}
                                onPress={() => setDetailBook(b)}
                                className="flex-row items-center justify-between py-1.5"
                              >
                                <View className="flex-1 pr-2">
                                  <Text
                                    className="text-xs font-bold text-slate-800"
                                    numberOfLines={1}
                                  >
                                    {b.title}
                                  </Text>
                                  <Text className="text-[10px] text-slate-500">
                                    {getReadableShelfName(b.shelfId)} • {avail}/
                                    {b.totalQuantity || 1} available
                                  </Text>
                                </View>
                                <ChevronRightIcon color="#94a3b8" />
                              </Pressable>
                            );
                          })}
                        </View>
                      )}

                      {/* External Study Resources */}
                      {milestone.resources.length > 0 && (
                        <View className="flex-row flex-wrap mt-2.5">
                          {milestone.resources.map((res) => (
                            <View
                              key={res.label}
                              className="bg-slate-100 px-2.5 py-1 rounded-full mr-1.5 mt-1"
                            >
                              <Text className="text-[10px] font-semibold text-slate-600">
                                {res.kind}: {res.label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>

      <BookDetailModal
        visible={!!detailBook}
        book={detailBook ? books.find((b) => b.id === detailBook.id) || detailBook : null}
        onClose={() => setDetailBook(null)}
      />
    </View>
  );
};
