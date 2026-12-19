import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Modal,
  Platform,
  Dimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Book, ExploreItem, UserPreferences, UserProfile } from '../types';
import { CollegeAdSlide, ExploreService } from '../services/exploreService';
import { LibraryApiService } from '../services/api';
import { AuthService } from '../services/authService';
import { RecommendationService } from '../services/recommendationService';
import { RoadmapService } from '../services/roadmapService';
import { PastelBookCoverIcon, getPastelBookTheme } from '../components/CollectionBookCardModal';
import { BookDetailModal } from '../components/BookDetailModal';
import { getReadableShelfName } from '../utils/shelfUtils';

const BRONZE = '#9A5B25';
const SCREEN_WIDTH = Dimensions.get('window').width;
const CAROUSEL_CARD_W = Math.min(SCREEN_WIDTH - 56, 390);
const CAROUSEL_GAP = 12;
const SNAP_INTERVAL = CAROUSEL_CARD_W + CAROUSEL_GAP;

type ContentTypeFilter = 'all' | 'podcast' | 'blog';

type CarouselSlide =
  | { key: string; kind: 'podcast'; item: ExploreItem }
  | { key: string; kind: 'blog'; item: ExploreItem }
  | { key: string; kind: 'book'; book: Book }
  | { key: string; kind: 'ad'; ad: CollegeAdSlide };

const SearchIcon: React.FC<{ color?: string }> = ({ color = '#71717a' }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={1.5} />
    <Path d="M20 20l-3.5-3.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const FilterSlidersIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path d="M4 6h16M7 12h10M10 18h4" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const HeadphonesIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#09090b',
  size = 18
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 18v-6a8 8 0 0 1 16 0v6" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    <Rect x="2" y="14" width="4" height="7" rx="1.5" stroke={color} strokeWidth={1.5} />
    <Rect x="18" y="14" width="4" height="7" rx="1.5" stroke={color} strokeWidth={1.5} />
  </Svg>
);

const ArticleIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#09090b',
  size = 18
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="4" y="3" width="16" height="18" rx="1.5" stroke={color} strokeWidth={1.5} />
    <Path d="M8 8h8M8 12h8M8 16h5" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const PlayIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#ffffff',
  size = 14
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M7 5l12 7-12 7V5z" fill={color} />
  </Svg>
);

const PauseIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#ffffff',
  size = 14
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="6" y="5" width="4" height="14" rx="1" fill={color} />
    <Rect x="14" y="5" width="4" height="14" rx="1" fill={color} />
  </Svg>
);

const BookmarkIcon: React.FC<{ filled: boolean; color?: string }> = ({
  filled,
  color = '#09090b'
}) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"
      stroke={filled ? '#09090b' : color}
      strokeWidth={1.5}
      strokeLinejoin="round"
      fill={filled ? '#09090b' : 'none'}
    />
  </Svg>
);

const CloseIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path d="M18 6L6 18M6 6l12 12" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>
);

const CheckIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 13l4 4L19 7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ExploreScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);
  const carouselRef = useRef<any>(null);

  const [exploreTick, setExploreTick] = useState(0);
  const items = useMemo(() => ExploreService.getItems(), [exploreTick]);
  const collegeAds = useMemo(() => ExploreService.getCollegeAds(), [exploreTick]);
  const [typeFilter, setTypeFilter] = useState<ContentTypeFilter>('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedClub, setSelectedClub] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [filterModalVisible, setFilterModalVisible] = useState(false);

  const [query, setQuery] = useState('');
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [selectedItem, setSelectedItem] = useState<ExploreItem | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  // Integrated Book Pick State
  const [books, setBooks] = useState<Book[]>([]);
  const [user, setUser] = useState<UserProfile | null>(() => AuthService.getCurrentUser());
  const [prefs, setPrefs] = useState<UserPreferences>(() => RecommendationService.getPreferences());
  const [detailBook, setDetailBook] = useState<Book | null>(null);

  // Podcast Playback Simulation State
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    ExploreService.loadSavedIds().then(setSavedIds);
    LibraryApiService.getBooks().then(setBooks).catch(() => {});
    const unsubBooks = LibraryApiService.subscribeToBooks(setBooks);
    const unsubAuth = AuthService.subscribe(setUser);
    const unsubPrefs = RecommendationService.subscribe(setPrefs);
    const unsubExplore = ExploreService.subscribe(() => setExploreTick((t) => t + 1));
    return () => {
      unsubBooks();
      unsubAuth();
      unsubPrefs();
      unsubExplore();
    };
  }, []);

  useEffect(() => {
    if (!playingId || isPaused) return;
    const timer = setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 1.5));
    }, 500);
    return () => clearInterval(timer);
  }, [playingId, isPaused]);

  const clubs = useMemo(
    () => ['All', ...Array.from(new Set(items.map((i) => i.clubName)))],
    [items]
  );
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(items.map((i) => i.category)))],
    [items]
  );

  const hasExtraFilter =
    savedOnly || selectedClub !== 'All' || selectedCategory !== 'All';

  const activeRoadmap = useMemo(
    () => RoadmapService.getRoadmapById(prefs.activeRoadmapId),
    [prefs.activeRoadmapId]
  );
  const bookDeck = useMemo(
    () => RecommendationService.getRecommendedBooks(books, user, prefs, activeRoadmap),
    [books, user, prefs, activeRoadmap]
  );
  const topBookPick = bookDeck[0] || null;

  const latestPodcast = useMemo(
    () => items.find((i) => i.type === 'podcast') || null,
    [items]
  );
  const latestArticle = useMemo(
    () => items.find((i) => i.type === 'blog') || null,
    [items]
  );

  // Randomized / varied Netflix-style carousel slides (Latest Podcast, Latest Article, Ad, Book Pick)
  const baseSlides: CarouselSlide[] = useMemo(() => {
    const pool: CarouselSlide[] = [];
    if (latestPodcast) {
      pool.push({ key: `pod-${latestPodcast.id}`, kind: 'podcast', item: latestPodcast });
    }
    if (latestArticle) {
      pool.push({ key: `blog-${latestArticle.id}`, kind: 'blog', item: latestArticle });
    }
    if (collegeAds[0]) {
      pool.push({ key: `ad-${collegeAds[0].id}`, kind: 'ad', ad: collegeAds[0] });
    }
    if (topBookPick) {
      pool.push({ key: `book-${topBookPick.id}`, kind: 'book', book: topBookPick });
    }
    if (collegeAds[1]) {
      pool.push({ key: `ad-${collegeAds[1].id}`, kind: 'ad', ad: collegeAds[1] });
    }
    return pool;
  }, [latestPodcast, latestArticle, collegeAds, topBookPick]);

  // Triple the slides for seamless infinite looping in both directions
  const loopedSlides = useMemo(() => {
    if (baseSlides.length <= 1) return baseSlides;
    return [
      ...baseSlides.map((s) => ({ ...s, loopKey: `pre-${s.key}` })),
      ...baseSlides.map((s) => ({ ...s, loopKey: `mid-${s.key}` })),
      ...baseSlides.map((s) => ({ ...s, loopKey: `post-${s.key}` }))
    ];
  }, [baseSlides]);

  useEffect(() => {
    if (baseSlides.length > 1 && carouselRef.current?.scrollTo) {
      setTimeout(() => {
        carouselRef.current?.scrollTo({
          x: baseSlides.length * SNAP_INTERVAL,
          animated: false
        });
      }, 60);
    }
  }, [baseSlides.length]);

  const handleCarouselScrollEnd = (e: any) => {
    if (baseSlides.length <= 1) return;
    const offsetX = e?.nativeEvent?.contentOffset?.x || 0;
    const rawIndex = Math.round(offsetX / SNAP_INTERVAL);
    const n = baseSlides.length;
    const modIndex = ((rawIndex % n) + n) % n;
    setActiveSlideIdx(modIndex);

    // Silently snap back to the middle copy when reaching outer copies
    if (rawIndex < n || rawIndex >= n * 2) {
      carouselRef.current?.scrollTo({
        x: (n + modIndex) * SNAP_INTERVAL,
        animated: false
      });
    }
  };

  const handleTogglePlay = (item: ExploreItem) => {
    if (playingId === item.id) {
      setIsPaused((p) => !p);
    } else {
      setPlayingId(item.id);
      setIsPaused(false);
      setProgress(12);
    }
  };

  const handleToggleSave = async (id: string) => {
    const next = await ExploreService.toggleSaved(id);
    setSavedIds(next);
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter === 'podcast' && item.type !== 'podcast') return false;
      if (typeFilter === 'blog' && item.type !== 'blog') return false;
      if (savedOnly && !savedIds.has(item.id)) return false;
      if (selectedClub !== 'All' && item.clubName !== selectedClub) return false;
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.clubName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q)
      );
    });
  }, [items, typeFilter, savedOnly, selectedClub, selectedCategory, query, savedIds]);

  const activePlayingItem = items.find((i) => i.id === playingId) || null;
  const showCarousel = typeFilter === 'all' && !query.trim() && !hasExtraFilter;

  const renderCarouselSlide = (slide: CarouselSlide & { loopKey?: string }, idx: number) => {
    const key = slide.loopKey || `${slide.key}-${idx}`;

    if (slide.kind === 'podcast') {
      const item = slide.item;
      return (
        <Pressable
          key={key}
          onPress={() => setSelectedItem(item)}
          style={{
            width: CAROUSEL_CARD_W,
            marginRight: CAROUSEL_GAP,
            height: 205,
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
          }}
          className="rounded-xl p-5 justify-between overflow-hidden relative"
        >
          <View pointerEvents="none" className="absolute inset-0">
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={`podCarouselSheen-${key}`} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#BA753A" stopOpacity="0.65" />
                  <Stop offset="0.45" stopColor="#9A5B25" stopOpacity="0.15" />
                  <Stop offset="1" stopColor="#6E3D14" stopOpacity="0.55" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill={`url(#podCarouselSheen-${key})`} />
            </Svg>
          </View>

          <View>
            <View className="flex-row items-center justify-between mb-2">
              <View className="flex-row items-center">
                <View className="bg-white/20 px-2.5 py-1 rounded-md mr-2">
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-white">
                    Latest Podcast
                  </Text>
                </View>
                <Text className="text-xs font-semibold text-white/80" numberOfLines={1}>
                  {item.clubName}
                </Text>
              </View>
              <Pressable onPress={() => handleToggleSave(item.id)} hitSlop={10}>
                <BookmarkIcon filled={savedIds.has(item.id)} color="#ffffff" />
              </Pressable>
            </View>

            <Text className="text-base font-extrabold text-white leading-snug mb-1" numberOfLines={2}>
              {item.title}
            </Text>
            <Text className="text-xs text-white/85 leading-4" numberOfLines={2}>
              {item.summary}
            </Text>
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-[11px] font-medium text-white/80">
              {item.durationOrReadTime}
            </Text>
            <Pressable
              onPress={() => handleTogglePlay(item)}
              className="flex-row items-center bg-white px-3.5 py-1.5 rounded-lg"
            >
              {playingId === item.id && !isPaused ? (
                <PauseIcon color={BRONZE} size={12} />
              ) : (
                <PlayIcon color={BRONZE} size={12} />
              )}
              <Text style={{ color: BRONZE }} className="text-xs font-bold ml-1.5">
                {playingId === item.id && !isPaused ? 'Pause' : 'Play'}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      );
    }

    if (slide.kind === 'blog') {
      const item = slide.item;
      return (
        <Pressable
          key={key}
          onPress={() => setSelectedItem(item)}
          style={{ width: CAROUSEL_CARD_W, marginRight: CAROUSEL_GAP, height: 205 }}
          className="bg-white rounded-xl p-5 justify-between border border-zinc-200"
        >
          <View>
            <View className="flex-row items-center justify-between mb-2">
              <View className="flex-row items-center">
                <View className="bg-zinc-100 px-2.5 py-1 rounded-md mr-2">
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Latest Article
                  </Text>
                </View>
                <Text className="text-xs font-semibold text-zinc-500" numberOfLines={1}>
                  {item.clubName}
                </Text>
              </View>
              <Pressable onPress={() => handleToggleSave(item.id)} hitSlop={10}>
                <BookmarkIcon filled={savedIds.has(item.id)} color="#a1a1aa" />
              </Pressable>
            </View>

            <Text className="text-base font-extrabold text-zinc-950 leading-snug mb-1" numberOfLines={2}>
              {item.title}
            </Text>
            <Text className="text-xs text-zinc-500 leading-4" numberOfLines={2}>
              {item.summary}
            </Text>
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-[11px] font-medium text-zinc-400">
              {item.author} · {item.durationOrReadTime}
            </Text>
            <Text className="text-xs font-bold text-zinc-950">Read ›</Text>
          </View>
        </Pressable>
      );
    }

    if (slide.kind === 'book') {
      const book = slide.book;
      return (
        <View
          key={key}
          style={{ width: CAROUSEL_CARD_W, marginRight: CAROUSEL_GAP, height: 205 }}
          className="bg-white rounded-xl p-5 justify-between border border-zinc-200"
        >
          <Pressable
            onPress={() => setDetailBook(book)}
            className="flex-row items-start"
          >
            <PastelBookCoverIcon
              title={book.title}
              theme={getPastelBookTheme(book.title.length % 3)}
              size="md"
            />
            <View className="flex-1 ml-3.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Book Spotlight • {book.category}
              </Text>
              <Text
                className="text-base font-extrabold text-zinc-950 leading-snug mt-0.5"
                numberOfLines={2}
              >
                {book.title}
              </Text>
              <Text className="text-xs text-zinc-500 mt-0.5" numberOfLines={1}>
                {book.author} • {getReadableShelfName(book.shelfId)}
              </Text>
            </View>
          </Pressable>

          <View className="flex-row items-center justify-between pt-2 border-t border-zinc-100">
            <Pressable onPress={() => setDetailBook(book)} hitSlop={8}>
              <Text className="text-xs font-bold text-zinc-500">View details ›</Text>
            </Pressable>
            <View className="flex-row items-center">
              <Pressable
                onPress={() => RecommendationService.recordSwipeLeft(book)}
                hitSlop={8}
                className="w-9 h-9 rounded-full bg-red-50 items-center justify-center mr-2"
              >
                <CloseIcon color="#dc2626" />
              </Pressable>
              <Pressable
                onPress={() => RecommendationService.recordSwipeRight(book)}
                hitSlop={8}
                style={{ backgroundColor: '#22c55e' }}
                className="w-9 h-9 rounded-full items-center justify-center"
              >
                <CheckIcon color="#ffffff" />
              </Pressable>
            </View>
          </View>
        </View>
      );
    }

    // College Ad Slide
    const ad = slide.ad;
    return (
      <View
        key={key}
        style={{
          width: CAROUSEL_CARD_W,
          marginRight: CAROUSEL_GAP,
          height: 205,
          backgroundColor: ad.accentBg
        }}
        className="rounded-xl p-5 justify-between"
      >
        <View>
          <View className="self-start bg-white/15 px-2.5 py-1 rounded-md mb-2">
            <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-200">
              {ad.badge}
            </Text>
          </View>
          <Text className="text-base font-extrabold text-white leading-snug mb-1" numberOfLines={2}>
            {ad.title}
          </Text>
          <Text className="text-xs text-zinc-300 leading-4" numberOfLines={3}>
            {ad.subtitle}
          </Text>
        </View>
        <Text className="text-[11px] font-bold text-zinc-400">{ad.ctaLabel}</Text>
      </View>
    );
  };

  const renderFeedCard = (item: ExploreItem) => {
    const isSaved = savedIds.has(item.id);
    const isThisPlaying = playingId === item.id && !isPaused;

    return (
      <Pressable
        key={item.id}
        onPress={() => setSelectedItem(item)}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
        className="bg-white rounded-xl p-4 mb-3"
      >
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-row items-center flex-1 pr-2">
            <View className="w-7 h-7 rounded-lg bg-zinc-100 items-center justify-center mr-2">
              {item.type === 'podcast' ? (
                <HeadphonesIcon color="#09090b" size={14} />
              ) : (
                <ArticleIcon color="#09090b" size={14} />
              )}
            </View>
            <Text className="text-xs font-extrabold text-zinc-800" numberOfLines={1}>
              {item.clubName}
            </Text>
            <Text className="text-xs text-zinc-400 mx-1.5">•</Text>
            <Text className="text-xs font-semibold text-zinc-500" numberOfLines={1}>
              {item.category}
            </Text>
          </View>

          <Pressable onPress={() => handleToggleSave(item.id)} hitSlop={10} className="p-1">
            <BookmarkIcon filled={isSaved} color="#a1a1aa" />
          </Pressable>
        </View>

        <Text className="text-base font-extrabold text-zinc-950 leading-snug mb-1.5 tracking-tight">
          {item.title}
        </Text>

        <Text className="text-xs text-zinc-500 leading-relaxed mb-3" numberOfLines={2}>
          {item.summary}
        </Text>

        <View className="flex-row items-center justify-between">
          <Text className="text-[11px] font-medium text-zinc-400">
            {item.author} · {item.durationOrReadTime}
          </Text>

          {item.type === 'podcast' ? (
            <Pressable
              onPress={() => handleTogglePlay(item)}
              className="flex-row items-center bg-zinc-950 px-3 py-1.5 rounded-lg"
            >
              {isThisPlaying ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
              <Text className="text-white text-[11px] font-bold ml-1.5">
                {isThisPlaying ? 'Pause' : 'Listen'}
              </Text>
            </Pressable>
          ) : (
            <Text className="text-xs font-bold text-zinc-900">Read article ›</Text>
          )}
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
          paddingBottom: activePlayingItem ? 210 : 165
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header aligned with top-left < circle */}
        <View className="px-5 pl-20 mb-5">
          <Text className="text-xl font-extrabold text-zinc-950 tracking-tight">Explore</Text>
          <Text className="text-xs text-zinc-500 mt-0.5">
            Podcasts, club blogs, campus highlights & picks
          </Text>
        </View>

        {/* Inline Tall Search Bar + 3 Equal Big Circular Icon Buttons */}
        <View className="px-5 flex-row items-center mb-5">
          <View className="flex-1 flex-row items-center bg-white rounded-full px-4 h-12 mr-2">
            <SearchIcon color="#71717a" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search podcasts, blogs, clubs"
              placeholderTextColor="#a1a1aa"
              className="flex-1 ml-2.5 text-sm text-zinc-950 font-medium"
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <CloseIcon color="#a1a1aa" />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={() => setFilterModalVisible(true)}
            style={hasExtraFilter ? { backgroundColor: BRONZE } : undefined}
            className={`w-12 h-12 rounded-full items-center justify-center mr-1.5 ${
              hasExtraFilter ? '' : 'bg-white border border-zinc-200'
            }`}
          >
            <FilterSlidersIcon color={hasExtraFilter ? '#ffffff' : '#09090b'} />
          </Pressable>

          <Pressable
            onPress={() => setTypeFilter((prev) => (prev === 'podcast' ? 'all' : 'podcast'))}
            style={typeFilter === 'podcast' ? { backgroundColor: BRONZE } : undefined}
            className={`w-12 h-12 rounded-full items-center justify-center mr-1.5 ${
              typeFilter === 'podcast' ? '' : 'bg-white border border-zinc-200'
            }`}
          >
            <HeadphonesIcon
              color={typeFilter === 'podcast' ? '#ffffff' : '#09090b'}
              size={18}
            />
          </Pressable>

          <Pressable
            onPress={() => setTypeFilter((prev) => (prev === 'blog' ? 'all' : 'blog'))}
            style={typeFilter === 'blog' ? { backgroundColor: BRONZE } : undefined}
            className={`w-12 h-12 rounded-full items-center justify-center ${
              typeFilter === 'blog' ? '' : 'bg-white border border-zinc-200'
            }`}
          >
            <ArticleIcon color={typeFilter === 'blog' ? '#ffffff' : '#09090b'} size={18} />
          </Pressable>
        </View>

        {/* Netflix-Style Infinite Looping Carousel Banner (Podcast, Article, Book Pick, Campus Ads) */}
        {showCarousel && loopedSlides.length > 0 && (
          <View className="mb-5">
            <ScrollView
              ref={carouselRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={SNAP_INTERVAL}
              snapToAlignment="start"
              onMomentumScrollEnd={handleCarouselScrollEnd}
              contentContainerStyle={{ paddingHorizontal: 20 }}
            >
              {loopedSlides.map(renderCarouselSlide)}
            </ScrollView>

            {/* Subtle Flick Indicator Dots */}
            <View className="flex-row items-center justify-center mt-3">
              {baseSlides.map((s, idx) => (
                <View
                  key={s.key}
                  style={
                    idx === activeSlideIdx
                      ? { backgroundColor: BRONZE, width: 16 }
                      : { backgroundColor: '#d4d4d8', width: 6 }
                  }
                  className="h-1.5 rounded-full mx-1"
                />
              ))}
            </View>
          </View>
        )}

        {/* Main Feed */}
        <View className="px-5">
          {filteredItems.map(renderFeedCard)}

          {filteredItems.length === 0 && (
            <View className="bg-white rounded-xl p-6 items-center mt-4">
              <Text className="text-sm font-bold text-zinc-800 mb-1">
                No matching podcasts or blogs
              </Text>
              <Text className="text-xs text-zinc-400 text-center">
                Adjust your search or clear active filters.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Floating Mini Podcast Player Bar */}
      {activePlayingItem && (
        <Pressable
          onPress={() => setSelectedItem(activePlayingItem)}
          style={{ bottom: 168, left: 20, right: 20 }}
          className="absolute bg-zinc-950 rounded-xl px-4 py-3 z-40"
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                {activePlayingItem.clubName}
              </Text>
              <Text className="text-xs font-bold text-white mt-0.5" numberOfLines={1}>
                {activePlayingItem.title}
              </Text>
            </View>
            <Pressable
              onPress={() => handleTogglePlay(activePlayingItem)}
              className="w-9 h-9 rounded-full bg-white items-center justify-center mr-2"
            >
              {isPaused ? (
                <PlayIcon color="#09090b" size={13} />
              ) : (
                <PauseIcon color="#09090b" size={13} />
              )}
            </Pressable>
            <Pressable
              onPress={() => {
                setPlayingId(null);
                setIsPaused(false);
                setProgress(0);
              }}
              hitSlop={8}
            >
              <CloseIcon color="#a1a1aa" />
            </Pressable>
          </View>
          <View className="h-1 bg-zinc-800 rounded-full mt-2.5 overflow-hidden">
            <View style={{ width: `${progress}%` }} className="h-full bg-white rounded-full" />
          </View>
        </Pressable>
      )}

      {/* Filter Modal: Saved, Club Name, Big Categories */}
      <Modal
        visible={filterModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <Pressable
          onPress={() => setFilterModalVisible(false)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-md">
            <Pressable
              onPress={() => setFilterModalVisible(false)}
              className="w-10 h-10 rounded-full bg-white items-center justify-center mb-3"
            >
              <CloseIcon color="#09090b" />
            </Pressable>

            <View className="bg-white rounded-xl p-5 max-h-[75vh]">
              <ScrollView showsVerticalScrollIndicator={false}>
                <View className="flex-row items-center justify-between mb-4">
                  <Text className="text-lg font-extrabold text-zinc-950 tracking-tight">
                    Filters
                  </Text>
                  {hasExtraFilter && (
                    <Pressable
                      onPress={() => {
                        setSavedOnly(false);
                        setSelectedClub('All');
                        setSelectedCategory('All');
                      }}
                    >
                      <Text className="text-xs font-bold text-red-600">Reset all</Text>
                    </Pressable>
                  )}
                </View>

                <Pressable
                  onPress={() => setSavedOnly((v) => !v)}
                  style={savedOnly ? { backgroundColor: BRONZE } : undefined}
                  className={`flex-row items-center justify-between p-3.5 rounded-xl mb-4 ${
                    savedOnly ? '' : 'bg-zinc-100'
                  }`}
                >
                  <Text className={`text-sm font-bold ${savedOnly ? 'text-white' : 'text-zinc-900'}`}>
                    Saved Podcasts & Blogs ({savedIds.size})
                  </Text>
                  <BookmarkIcon filled={savedOnly} color={savedOnly ? '#ffffff' : '#09090b'} />
                </Pressable>

                <Text className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-2.5">
                  Categories
                </Text>
                <View className="flex-row flex-wrap mb-4">
                  {categories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <Pressable
                        key={cat}
                        onPress={() => setSelectedCategory(cat)}
                        style={active ? { backgroundColor: BRONZE } : undefined}
                        className={`px-4 py-2.5 rounded-xl mr-2 mb-2 ${
                          active ? '' : 'bg-zinc-100'
                        }`}
                      >
                        <Text className={`text-sm font-bold ${active ? 'text-white' : 'text-zinc-800'}`}>
                          {cat}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-2.5">
                  By Club
                </Text>
                <View className="flex-row flex-wrap">
                  {clubs.map((club) => {
                    const active = selectedClub === club;
                    return (
                      <Pressable
                        key={club}
                        onPress={() => setSelectedClub(club)}
                        style={active ? { backgroundColor: BRONZE } : undefined}
                        className={`px-3.5 py-2 rounded-xl mr-2 mb-2 ${
                          active ? '' : 'bg-zinc-100'
                        }`}
                      >
                        <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-zinc-800'}`}>
                          {club}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Center Island Reader / Show-Notes Modal */}
      <Modal
        visible={!!selectedItem}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedItem(null)}
      >
        <View className="flex-1 bg-zinc-950/55 items-center justify-center px-5 py-10">
          {selectedItem && (
            <View className="w-full max-w-md">
              <Pressable
                onPress={() => setSelectedItem(null)}
                className="w-10 h-10 rounded-full bg-white items-center justify-center mb-3"
              >
                <CloseIcon color="#09090b" />
              </Pressable>

              <View className="bg-white rounded-xl p-5 max-h-[75vh]">
                <ScrollView showsVerticalScrollIndicator={false}>
                  <View className="flex-row items-center justify-between mb-2.5">
                    <View className="flex-row items-center">
                      <View className="bg-zinc-100 px-2.5 py-1 rounded-md mr-2">
                        <Text className="text-[11px] font-extrabold uppercase text-zinc-800">
                          {selectedItem.type === 'podcast' ? 'Podcast' : 'Club Blog'}
                        </Text>
                      </View>
                      <Text className="text-xs font-bold text-zinc-600">
                        {selectedItem.clubName}
                      </Text>
                    </View>
                    <Pressable onPress={() => handleToggleSave(selectedItem.id)} hitSlop={8}>
                      <BookmarkIcon filled={savedIds.has(selectedItem.id)} color="#71717a" />
                    </Pressable>
                  </View>

                  <Text className="text-xl font-extrabold text-zinc-950 leading-snug mb-1.5 tracking-tight">
                    {selectedItem.title}
                  </Text>
                  <Text className="text-xs font-medium text-zinc-500 mb-4">
                    {selectedItem.author} • {selectedItem.publishedAt} •{' '}
                    {selectedItem.durationOrReadTime}
                  </Text>

                  {selectedItem.type === 'podcast' && (
                    <Pressable
                      onPress={() => handleTogglePlay(selectedItem)}
                      className="flex-row items-center justify-center bg-zinc-950 py-3 rounded-xl mb-4"
                    >
                      {playingId === selectedItem.id && !isPaused ? (
                        <PauseIcon size={14} />
                      ) : (
                        <PlayIcon size={14} />
                      )}
                      <Text className="text-white text-xs font-bold ml-2">
                        {playingId === selectedItem.id && !isPaused
                          ? 'Pause Episode'
                          : 'Listen to Episode'}
                      </Text>
                    </Pressable>
                  )}

                  <View className="h-[1px] bg-zinc-100 my-2" />

                  {selectedItem.content.map((para, idx) => (
                    <Text key={idx} className="text-sm text-zinc-700 leading-relaxed mt-3">
                      {para}
                    </Text>
                  ))}

                  {selectedItem.highlights && selectedItem.highlights.length > 0 && (
                    <View className="bg-zinc-50 rounded-xl p-4 mt-5">
                      <Text className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 mb-2">
                        {selectedItem.type === 'podcast' ? 'Episode Timestamps' : 'Key Takeaways'}
                      </Text>
                      {selectedItem.highlights.map((hl, idx) => (
                        <View key={idx} className="flex-row items-start mt-1.5">
                          <View className="w-1.5 h-1.5 rounded-full bg-zinc-950 mt-1.5 mr-2.5" />
                          <Text className="flex-1 text-xs text-zinc-700 leading-relaxed">{hl}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </ScrollView>
              </View>
            </View>
          )}
        </View>
      </Modal>

      <BookDetailModal
        visible={!!detailBook}
        book={detailBook ? books.find((b) => b.id === detailBook.id) || detailBook : null}
        onClose={() => setDetailBook(null)}
      />
    </View>
  );
};
