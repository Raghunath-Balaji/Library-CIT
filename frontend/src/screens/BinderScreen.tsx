import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, PanResponder, Platform, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle } from 'react-native-svg';
import { Book, UserPreferences, UserProfile } from '../types';
import { LibraryApiService } from '../services/api';
import { AuthService } from '../services/authService';
import { RecommendationService } from '../services/recommendationService';
import { RoadmapService } from '../services/roadmapService';
import { PastelBookCoverIcon, getPastelBookTheme } from '../components/CollectionBookCardModal';
import { BookDetailModal } from '../components/BookDetailModal';
import { getReadableShelfName } from '../utils/shelfUtils';

const SCREEN_WIDTH = Dimensions.get('window').width;
const SWIPE_THRESHOLD = 95;

const CloseXIcon: React.FC<{ color?: string }> = ({ color = '#e11d48' }) => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 6L6 18M6 6l12 12"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const BookmarkSaveIcon: React.FC<{ color?: string }> = ({ color = '#0284c7' }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill={color}>
    <Path
      d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const InfoCircleIcon: React.FC<{ color?: string }> = ({ color = '#475569' }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={2} />
    <Path d="M12 16v-4M12 8h.01" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

export const BinderScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const [books, setBooks] = useState<Book[]>([]);
  const [user, setUser] = useState<UserProfile | null>(() => AuthService.getCurrentUser());
  const [prefs, setPrefs] = useState<UserPreferences>(() => RecommendationService.getPreferences());
  const [detailBook, setDetailBook] = useState<Book | null>(null);

  const pan = useRef(new Animated.ValueXY()).current;

  useEffect(() => {
    LibraryApiService.getBooks().then(setBooks).catch(() => {});
    const unsubBooks = LibraryApiService.subscribeToBooks(setBooks);
    const unsubAuth = AuthService.subscribe(setUser);
    const unsubPrefs = RecommendationService.subscribe(setPrefs);
    return () => {
      unsubBooks();
      unsubAuth();
      unsubPrefs();
    };
  }, []);

  const activeRoadmap = useMemo(
    () => RoadmapService.getRoadmapById(prefs.activeRoadmapId),
    [prefs.activeRoadmapId]
  );

  const deck = useMemo(
    () => RecommendationService.getRecommendedBooks(books, user, prefs, activeRoadmap),
    [books, user, prefs, activeRoadmap]
  );

  const topBook = deck[0] || null;
  const nextBook = deck[1] || null;

  const topBookRef = useRef<Book | null>(null);
  topBookRef.current = topBook;

  const triggerSwipe = (direction: 'left' | 'right') => {
    const target = topBookRef.current;
    if (!target) return;
    const toX = direction === 'right' ? SCREEN_WIDTH + 120 : -SCREEN_WIDTH - 120;
    Animated.timing(pan, {
      toValue: { x: toX, y: 20 },
      duration: 210,
      useNativeDriver: false
    }).start(() => {
      pan.setValue({ x: 0, y: 0 });
      if (direction === 'right') {
        RecommendationService.recordSwipeRight(target);
      } else {
        RecommendationService.recordSwipeLeft(target);
      }
    });
  };

  const triggerSwipeRef = useRef(triggerSwipe);
  triggerSwipeRef.current = triggerSwipe;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false
      }),
      onPanResponderRelease: (_, g) => {
        if (g.dx > SWIPE_THRESHOLD || g.vx > 0.55) {
          triggerSwipeRef.current('right');
        } else if (g.dx < -SWIPE_THRESHOLD || g.vx < -0.55) {
          triggerSwipeRef.current('left');
        } else {
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            bounciness: 8,
            useNativeDriver: false
          }).start();
        }
      }
    })
  ).current;

  const rotate = pan.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-8deg', '0deg', '8deg'],
    extrapolate: 'clamp'
  });

  const saveOpacity = pan.x.interpolate({
    inputRange: [20, 100],
    outputRange: [0, 1],
    extrapolate: 'clamp'
  });

  const skipOpacity = pan.x.interpolate({
    inputRange: [-100, -20],
    outputRange: [1, 0],
    extrapolate: 'clamp'
  });

  return (
    <View
      style={{ paddingTop: safeTopPadding + 8, paddingBottom: 120 }}
      className="flex-1 bg-appBg px-5"
    >
      {/* Header (leaves room on top-right for Profile avatar) */}
      <View className="pr-14 mb-4">
        <Text className="text-2xl font-black text-slate-900 tracking-tight">Binder</Text>
        <Text className="text-xs text-slate-500 mt-0.5">
          Swipe right to save to Read Later • Left to skip
        </Text>
      </View>

      {/* Card Stack Area */}
      <View className="flex-1 justify-center items-center">
        {!topBook ? (
          <View className="w-full max-w-md bg-white rounded-xl p-6 items-center shadow-sm">
            <Text className="text-base font-black text-slate-900 mb-1">
              You are all caught up
            </Text>
            <Text className="text-xs text-slate-500 text-center mb-4">
              Reset skipped titles to explore more recommendations.
            </Text>
            <Pressable
              onPress={() => RecommendationService.resetSkipped()}
              className="px-5 py-2.5 bg-sky-600 rounded-full"
            >
              <Text className="text-xs font-bold text-white">Reset Deck</Text>
            </Pressable>
          </View>
        ) : (
          <View className="w-full max-w-md flex-1 max-h-[470px] relative justify-center">
            {/* Next Card Behind */}
            {nextBook && (
              <View
                style={{ transform: [{ scale: 0.95 }, { translateY: 12 }] }}
                className="absolute inset-0 bg-white/75 rounded-xl p-5 justify-between"
              />
            )}

            {/* Active Swipeable Card */}
            <Animated.View
              {...panResponder.panHandlers}
              style={{
                transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate }]
              }}
              className="flex-1 bg-white rounded-xl p-5 justify-between shadow-lg relative"
            >
              {/* SAVE / SKIP Swipe Stamps */}
              <Animated.View
                pointerEvents="none"
                style={{ opacity: saveOpacity }}
                className="absolute top-5 right-5 z-20 px-3 py-1 rounded-lg bg-emerald-500"
              >
                <Text className="text-xs font-black text-white tracking-wider">SAVE</Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={{ opacity: skipOpacity }}
                className="absolute top-5 left-5 z-20 px-3 py-1 rounded-lg bg-rose-500"
              >
                <Text className="text-xs font-black text-white tracking-wider">SKIP</Text>
              </Animated.View>

              {/* Card Top: Cover + Availability + Shelf */}
              <View>
                <View className="flex-row items-start">
                  <PastelBookCoverIcon
                    title={topBook.title}
                    theme={getPastelBookTheme(topBook.title.length % 3)}
                    size="lg"
                  />
                  <View className="flex-1 ml-4">
                    <Text className="text-[11px] font-bold text-sky-700 uppercase tracking-wider">
                      {topBook.category}
                    </Text>
                    <Text className="text-lg font-black text-slate-900 leading-6 mt-1" numberOfLines={3}>
                      {topBook.title}
                    </Text>
                    <Text className="text-xs font-semibold text-slate-500 mt-1" numberOfLines={1}>
                      by {topBook.author}
                    </Text>
                    <Text className="text-[11px] font-bold text-emerald-700 mt-1.5">
                      {getReadableShelfName(topBook.shelfId)} •{' '}
                      {typeof topBook.availableCount === 'number'
                        ? topBook.availableCount
                        : topBook.status === 'on_shelf'
                        ? 1
                        : 0}{' '}
                      / {topBook.totalQuantity || 1} available
                    </Text>
                  </View>
                </View>

                {/* Hook / Gist */}
                <View className="bg-slate-50 rounded-lg p-4 mt-5">
                  <Text className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                    Book Hook
                  </Text>
                  <Text className="text-sm font-medium text-slate-800 leading-5">
                    {topBook.hook ||
                      topBook.description ||
                      `Recommended ${topBook.category} read curated for your interests.`}
                  </Text>
                </View>

                {/* Tags */}
                {(topBook.keyTopics?.length || topBook.moodTags?.length) ? (
                  <View className="flex-row flex-wrap mt-3.5">
                    {[...(topBook.moodTags || []), ...(topBook.keyTopics || [])]
                      .slice(0, 4)
                      .map((tag) => (
                        <View key={tag} className="bg-sky-50 px-2.5 py-1 rounded-full mr-1.5 mb-1.5">
                          <Text className="text-[11px] font-semibold text-sky-800">{tag}</Text>
                        </View>
                      ))}
                  </View>
                ) : null}
              </View>

              {/* Card Bottom Hint */}
              <Text className="text-[11px] text-slate-400 text-center">
                Personalized for {user?.department || 'your track'}
              </Text>
            </Animated.View>
          </View>
        )}
      </View>

      {/* Action Buttons Row */}
      {topBook && (
        <View className="flex-row items-center justify-center mt-4">
          <Pressable
            onPress={() => triggerSwipe('left')}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
            className="w-14 h-14 rounded-full bg-white items-center justify-center shadow-sm mx-3"
          >
            <CloseXIcon color="#e11d48" />
          </Pressable>

          <Pressable
            onPress={() => setDetailBook(topBook)}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
            className="w-11 h-11 rounded-full bg-white items-center justify-center shadow-sm mx-2"
          >
            <InfoCircleIcon color="#475569" />
          </Pressable>

          <Pressable
            onPress={() => triggerSwipe('right')}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
            className="w-14 h-14 rounded-full bg-white items-center justify-center shadow-sm mx-3"
          >
            <BookmarkSaveIcon color="#0284c7" />
          </Pressable>
        </View>
      )}

      <BookDetailModal
        visible={!!detailBook}
        book={detailBook ? books.find((b) => b.id === detailBook.id) || detailBook : null}
        onClose={() => setDetailBook(null)}
      />
    </View>
  );
};
