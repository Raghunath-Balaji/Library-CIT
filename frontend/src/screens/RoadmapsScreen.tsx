import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Platform,
  Modal,
  TextInput,
  Linking
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { Book, CareerRoadmap, UserPreferences, UserProfile } from '../types';
import { LibraryApiService } from '../services/api';
import { AuthService } from '../services/authService';
import { RecommendationService } from '../services/recommendationService';
import { RoadmapService } from '../services/roadmapService';
import { BookDetailModal } from '../components/BookDetailModal';
import { getReadableShelfName } from '../utils/shelfUtils';

const BRONZE = '#9A5B25';
const PALE_BRONZE_TRACK = '#F3E8DD';
const ACTIVE_GREEN = '#22c55e';

const CheckIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#ffffff',
  size = 13
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 13l4 4L19 7"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const PlusIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#71717a',
  size = 14
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 5v14M5 12h14"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

const ChevronRightIcon: React.FC<{ color?: string }> = ({ color = '#71717a' }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 18l6-6-6-6"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const ChevronLeftIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 18l-6-6 6-6"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CloseXIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 6L6 18M6 6l12 12"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const RoadmapsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() =>
    AuthService.getCurrentUser()
  );
  const [roadmapTick, setRoadmapTick] = useState(0);
  const roadmaps = useMemo(
    () => RoadmapService.getRoadmaps(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.customRoadmaps, roadmapTick]
  );
  const [books, setBooks] = useState<Book[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences>(() => RecommendationService.getPreferences());
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string | null>(null);
  const [detailBook, setDetailBook] = useState<Book | null>(null);

  // Long-press Edit / Delete Modal State
  const [actionTarget, setActionTarget] = useState<CareerRoadmap | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  useEffect(() => {
    LibraryApiService.getBooks().then(setBooks).catch(() => {});
    const unsubBooks = LibraryApiService.subscribeToBooks(setBooks);
    const unsubAuth = AuthService.subscribe(setCurrentUser);
    const unsubPrefs = RecommendationService.subscribe((next) => {
      setPrefs(next);
    });
    const unsubRoadmaps = RoadmapService.subscribe(() => setRoadmapTick((t) => t + 1));
    return () => {
      unsubBooks();
      unsubAuth();
      unsubPrefs();
      unsubRoadmaps();
    };
  }, []);

  const titleOverrides = currentUser?.roadmapTitleOverrides || {};
  const getDisplayTitle = (rm: CareerRoadmap) => titleOverrides[rm.title] || rm.title;

  const completedSet = useMemo(
    () => new Set(prefs.completedRoadmapNodes || []),
    [prefs.completedRoadmapNodes]
  );

  const { activeRoadmaps, completedRoadmaps } = useMemo(() => {
    const activeList: CareerRoadmap[] = [];
    const doneList: CareerRoadmap[] = [];
    for (const rm of roadmaps) {
      const total = rm.milestones.length;
      const done = rm.milestones.filter((m) => completedSet.has(m.id)).length;
      if (total > 0 && done === total) {
        doneList.push(rm);
      } else {
        activeList.push(rm);
      }
    }
    return { activeRoadmaps: activeList, completedRoadmaps: doneList };
  }, [roadmaps, completedSet]);

  const currentRoadmap = selectedRoadmapId
    ? roadmaps.find((r) => r.id === selectedRoadmapId) || null
    : null;
  const isFollowing = currentRoadmap ? prefs.activeRoadmapId === currentRoadmap.id : false;
  const completedCount = currentRoadmap
    ? currentRoadmap.milestones.filter((m) => completedSet.has(m.id)).length
    : 0;
  const totalCount = currentRoadmap?.milestones.length || 0;

  const handleOpenLongPress = (rm: CareerRoadmap) => {
    setActionTarget(rm);
    setEditingTitle(getDisplayTitle(rm));
  };

  const handleSaveTitle = async () => {
    if (!actionTarget) return;
    const clean = editingTitle.trim();
    if (!clean) return;
    if (actionTarget.id.startsWith('custom-')) {
      await AuthService.saveCustomRoadmap?.({ ...actionTarget, title: clean });
    } else {
      await AuthService.setRoadmapTitleOverride?.(actionTarget.title, clean);
    }
    setActionTarget(null);
  };

  const handleDeleteCustom = async () => {
    if (!actionTarget || !actionTarget.id.startsWith('custom-')) return;
    await AuthService.deleteCustomRoadmap?.(actionTarget.id);
    if (selectedRoadmapId === actionTarget.id) {
      setSelectedRoadmapId(null);
    }
    setActionTarget(null);
  };

  const renderRoadmapBox = (rm: CareerRoadmap, isCompletedSection = false) => {
    const rmTotal = rm.milestones.length;
    const rmDone = rm.milestones.filter((m) => completedSet.has(m.id)).length;
    const rmPct = rmTotal > 0 ? Math.round((rmDone / rmTotal) * 100) : 0;
    const isRmFollowing = prefs.activeRoadmapId === rm.id;
    const isCustom = rm.id.startsWith('custom-');

    const cardStyle = isCompletedSection
      ? { width: '48.5%' as const, backgroundColor: '#ecfdf5' }
      : isCustom
      ? {
          width: '48.5%' as const,
          backgroundColor: BRONZE,
          borderTopWidth: 1,
          borderLeftWidth: 1,
          borderBottomWidth: 1,
          borderRightWidth: 1,
          borderTopColor: '#F3CFA0',
          borderLeftColor: '#E8B87E',
          borderBottomColor: '#693B14',
          borderRightColor: '#754218',
          shadowColor: '#451a03',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.16,
          shadowRadius: 6,
          elevation: 4
        }
      : { width: '48.5%' as const, backgroundColor: '#ffffff' };

    const isDarkSurface = isCustom && !isCompletedSection;

    return (
      <Pressable
        key={rm.id}
        onPress={() => setSelectedRoadmapId(rm.id)}
        onLongPress={() => handleOpenLongPress(rm)}
        style={cardStyle}
        className="rounded-xl mb-3 overflow-hidden justify-between relative"
      >
        {isDarkSurface && (
          <View pointerEvents="none" className="absolute inset-0">
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={`bronzeSheen-${rm.id}`} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#BA753A" stopOpacity="0.65" />
                  <Stop offset="0.45" stopColor="#9A5B25" stopOpacity="0.15" />
                  <Stop offset="1" stopColor="#6E3D14" stopOpacity="0.55" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill={`url(#bronzeSheen-${rm.id})`} />
            </Svg>
          </View>
        )}
        <View className="p-4 pb-3.5">
          <View className="flex-row items-center justify-between mb-2.5">
            <Text
              className={`text-[10px] font-bold uppercase tracking-wider flex-1 pr-1 ${
                isDarkSurface
                  ? 'text-white/80'
                  : isCompletedSection
                  ? 'text-emerald-800/70'
                  : 'text-zinc-500'
              }`}
              numberOfLines={1}
            >
              {isCustom ? 'Custom' : rm.department}
            </Text>

            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                RecommendationService.setActiveRoadmap(rm.id);
              }}
              hitSlop={8}
              className={`w-6 h-6 rounded-full items-center justify-center ${
                isDarkSurface ? 'bg-white' : 'bg-zinc-100'
              }`}
            >
              {isRmFollowing ? (
                <CheckIcon color={ACTIVE_GREEN} size={12} />
              ) : (
                <PlusIcon color="#71717a" size={12} />
              )}
            </Pressable>
          </View>

          <Text
            className={`text-sm font-extrabold leading-snug mb-1 ${
              isDarkSurface
                ? 'text-white'
                : isCompletedSection
                ? 'text-emerald-950/80'
                : 'text-zinc-950'
            }`}
          >
            {getDisplayTitle(rm)}
          </Text>
          <Text
            className={`text-[11px] leading-4 mb-2 ${
              isDarkSurface
                ? 'text-white/80'
                : isCompletedSection
                ? 'text-emerald-900/60'
                : 'text-zinc-500'
            }`}
            numberOfLines={3}
          >
            {rm.subtitle}
          </Text>

          <View className="flex-row items-center justify-between mt-1">
            <Text
              className={`text-[10px] font-semibold ${
                isDarkSurface
                  ? 'text-white/75'
                  : isCompletedSection
                  ? 'text-emerald-800/60'
                  : 'text-zinc-400'
              }`}
            >
              {rmTotal} milestones
            </Text>
            <Text
              className={`text-[10px] font-bold ${
                isDarkSurface
                  ? 'text-white'
                  : isCompletedSection
                  ? 'text-emerald-800'
                  : 'text-zinc-700'
              }`}
            >
              {rmPct}%
            </Text>
          </View>
        </View>

        {/* Flush Bottom Progress Bar clipped cleanly to rounded bottom corners */}
        <View
          style={{
            backgroundColor: isDarkSurface
              ? 'rgba(0, 0, 0, 0.22)'
              : isCompletedSection
              ? 'rgba(34, 197, 94, 0.22)'
              : PALE_BRONZE_TRACK
          }}
          className="h-2 w-full"
        >
          <View
            style={{
              width: `${rmPct}%`,
              backgroundColor: isDarkSurface ? '#ffffff' : ACTIVE_GREEN
            }}
            className="h-full"
          />
        </View>
      </Pressable>
    );
  };

  return (
    <View className="flex-1 bg-appBg">
      <ScrollView
        className="flex-1 bg-appBg"
        contentContainerStyle={{
          paddingTop: safeTopPadding + 18,
          paddingHorizontal: 20,
          paddingBottom: 165
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="pl-16 mb-5">
          <Text className="text-xl font-extrabold text-zinc-950 tracking-tight">Roadmaps</Text>
          <Text className="text-xs text-zinc-500 mt-0.5">
            Curated study paths & library books • Hold a card to edit
          </Text>
        </View>

        {/* Grid of Roadmap Boxes */}
        {!currentRoadmap && (
          <>
            <View className="flex-row flex-wrap justify-between">
              {activeRoadmaps.map((rm) => renderRoadmapBox(rm, false))}
            </View>

            {completedRoadmaps.length > 0 && (
              <View className="mt-4">
                <Text className="text-xs font-extrabold uppercase tracking-wider text-emerald-800/70 mb-2.5">
                  Completed Roadmaps
                </Text>
                <View className="flex-row flex-wrap justify-between">
                  {completedRoadmaps.map((rm) => renderRoadmapBox(rm, true))}
                </View>
              </View>
            )}
          </>
        )}

        {currentRoadmap && (
          <>
            <Pressable
              onPress={() => setSelectedRoadmapId(null)}
              className="flex-row items-center self-start bg-white px-3.5 py-2 rounded-full mb-3 border border-zinc-200"
            >
              <ChevronLeftIcon color="#09090b" />
              <Text className="text-xs font-bold text-zinc-950 ml-1">All Roadmaps</Text>
            </Pressable>

            {/* Selected Roadmap Summary Card with Flush Bottom Progress Bar */}
            <View
              style={
                currentRoadmap.id.startsWith('custom-')
                  ? {
                      backgroundColor: BRONZE,
                      borderTopWidth: 1,
                      borderLeftWidth: 1,
                      borderBottomWidth: 1,
                      borderRightWidth: 1,
                      borderTopColor: '#F3CFA0',
                      borderLeftColor: '#E8B87E',
                      borderBottomColor: '#693B14',
                      borderRightColor: '#754218',
                      shadowColor: '#451a03',
                      shadowOffset: { width: 0, height: 3 },
                      shadowOpacity: 0.16,
                      shadowRadius: 6,
                      elevation: 4
                    }
                  : { backgroundColor: '#ffffff' }
              }
              className="rounded-xl mb-6 overflow-hidden relative"
            >
              {currentRoadmap.id.startsWith('custom-') && (
                <View pointerEvents="none" className="absolute inset-0">
                  <Svg width="100%" height="100%" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="bronzeSheenSummary" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#BA753A" stopOpacity="0.65" />
                        <Stop offset="0.45" stopColor="#9A5B25" stopOpacity="0.15" />
                        <Stop offset="1" stopColor="#6E3D14" stopOpacity="0.55" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#bronzeSheenSummary)" />
                  </Svg>
                </View>
              )}
              <View className="p-4">
                <View className="flex-row items-start justify-between">
                  <View className="flex-1 pr-3">
                    <Text
                      className={`text-base font-extrabold ${
                        currentRoadmap.id.startsWith('custom-') ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {getDisplayTitle(currentRoadmap)}
                    </Text>
                    <Text
                      className={`text-xs mt-1 leading-4 ${
                        currentRoadmap.id.startsWith('custom-') ? 'text-white/80' : 'text-zinc-500'
                      }`}
                    >
                      {currentRoadmap.subtitle}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => RecommendationService.setActiveRoadmap(currentRoadmap.id)}
                    className={`w-8 h-8 rounded-full items-center justify-center ${
                      currentRoadmap.id.startsWith('custom-') ? 'bg-white' : 'bg-zinc-100'
                    }`}
                  >
                    {isFollowing ? (
                      <CheckIcon color={ACTIVE_GREEN} size={14} />
                    ) : (
                      <PlusIcon color="#71717a" size={14} />
                    )}
                  </Pressable>
                </View>

                <View className="flex-row justify-between mt-3.5">
                  <Text
                    className={`text-[11px] font-bold ${
                      currentRoadmap.id.startsWith('custom-') ? 'text-white/80' : 'text-zinc-500'
                    }`}
                  >
                    Progress
                  </Text>
                  <Text
                    className={`text-[11px] font-bold ${
                      currentRoadmap.id.startsWith('custom-') ? 'text-white' : 'text-zinc-800'
                    }`}
                  >
                    {completedCount} / {totalCount} milestones
                  </Text>
                </View>
              </View>

              <View
                style={{
                  backgroundColor: currentRoadmap.id.startsWith('custom-')
                    ? 'rgba(0, 0, 0, 0.22)'
                    : PALE_BRONZE_TRACK
                }}
                className="h-2 w-full"
              >
                <View
                  style={{
                    width: `${totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0}%`,
                    backgroundColor: currentRoadmap.id.startsWith('custom-') ? '#ffffff' : ACTIVE_GREEN
                  }}
                  className="h-full"
                />
              </View>
            </View>

            {/* Vertical roadmap.sh-Style Milestone Graph */}
            {currentRoadmap.milestones.map((milestone, idx) => {
              const isLast = idx === currentRoadmap.milestones.length - 1;
              const isDone = completedSet.has(milestone.id);
              const matchedBooks = RoadmapService.getBooksForMilestone(milestone, books);

              return (
                <View key={milestone.id} className="flex-row">
                  <View className="w-8 items-center">
                    <Pressable
                      onPress={() => RecommendationService.toggleRoadmapNode(milestone.id)}
                      style={isDone ? { backgroundColor: ACTIVE_GREEN } : undefined}
                      className={`w-6 h-6 rounded-full items-center justify-center ${
                        isDone ? '' : 'bg-white'
                      }`}
                    >
                      {isDone ? (
                        <CheckIcon color="#ffffff" />
                      ) : (
                        <Text className="text-xs font-black text-zinc-700">{idx + 1}</Text>
                      )}
                    </Pressable>
                    {!isLast && <View className="w-0.5 flex-1 bg-zinc-300 my-1 min-h-[28px]" />}
                  </View>

                  <View className={`flex-1 ml-3 ${isLast ? 'pb-2' : 'pb-5'}`}>
                    <View className="bg-white rounded-xl p-4">
                      <View className="flex-row items-center justify-between mb-1">
                        <Text className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">
                          {milestone.level}
                        </Text>
                        <Pressable
                          onPress={() => RecommendationService.toggleRoadmapNode(milestone.id)}
                        >
                          <Text
                            className={`text-[11px] font-bold ${
                              isDone ? 'text-emerald-700' : 'text-zinc-400'
                            }`}
                          >
                            {isDone ? 'Completed' : 'Mark Done'}
                          </Text>
                        </Pressable>
                      </View>

                      <Text className="text-sm font-extrabold text-zinc-950">
                        {milestone.title}
                      </Text>
                      <Text className="text-xs text-zinc-500 mt-1 leading-4">
                        {milestone.description}
                      </Text>

                      {matchedBooks.length > 0 && (
                        <View className="mt-3 pt-2.5 border-t border-zinc-100">
                          <Text className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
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
                                  <Text className="text-xs font-bold text-zinc-900" numberOfLines={1}>
                                    {b.title}
                                  </Text>
                                  <Text className="text-[10px] text-zinc-500">
                                    {getReadableShelfName(b.shelfId)} • {avail}/
                                    {b.totalQuantity || 1} available
                                  </Text>
                                </View>
                                <ChevronRightIcon color="#71717a" />
                              </Pressable>
                            );
                          })}
                        </View>
                      )}

                      {milestone.resources.length > 0 && (
                        <View className="mt-2.5 flex-row flex-wrap">
                          {milestone.resources.map((res) => (
                            <Pressable
                              key={res.label}
                              onPress={() => {
                                if (res.url) Linking.openURL(res.url).catch(() => {});
                              }}
                              className="bg-zinc-100 px-2.5 py-1 rounded-full mr-1.5 mt-1"
                            >
                              <Text className="text-[10px] font-semibold text-zinc-700">
                                {res.kind}: {res.label}
                                {res.url ? ' ↗' : ''}
                              </Text>
                            </Pressable>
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

      {/* Long-Press Edit Title / Delete Custom Roadmap Modal */}
      <Modal
        visible={!!actionTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTarget(null)}
      >
        <Pressable
          onPress={() => setActionTarget(null)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-sm">
            <Pressable
              onPress={() => setActionTarget(null)}
              className="w-10 h-10 rounded-full bg-white items-center justify-center mb-3"
            >
              <CloseXIcon color="#09090b" />
            </Pressable>

            <View className="bg-white rounded-xl p-5">
              <Text className="text-base font-extrabold text-zinc-950 mb-1">
                {actionTarget?.id.startsWith('custom-') ? 'Edit Roadmap' : 'Edit Title'}
              </Text>
              <Text className="text-xs text-zinc-500 mb-3">
                {actionTarget?.id.startsWith('custom-')
                  ? 'Rename or remove this custom roadmap'
                  : `Original: ${actionTarget?.title}`}
              </Text>

              <TextInput
                value={editingTitle}
                onChangeText={setEditingTitle}
                placeholder="Roadmap title"
                placeholderTextColor="#a1a1aa"
                className="bg-zinc-100 rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 mb-4"
              />

              <Pressable
                onPress={handleSaveTitle}
                className="bg-zinc-950 py-3 rounded-xl items-center mb-2"
              >
                <Text className="text-xs font-bold text-white uppercase tracking-wider">
                  Save Title
                </Text>
              </Pressable>

              {actionTarget?.id.startsWith('custom-') && (
                <Pressable
                  onPress={handleDeleteCustom}
                  className="bg-red-50 py-3 rounded-xl items-center"
                >
                  <Text className="text-xs font-bold text-red-600 uppercase tracking-wider">
                    Delete Roadmap
                  </Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <BookDetailModal
        visible={!!detailBook}
        book={detailBook ? books.find((b) => b.id === detailBook.id) || detailBook : null}
        onClose={() => setDetailBook(null)}
      />
    </View>
  );
};
