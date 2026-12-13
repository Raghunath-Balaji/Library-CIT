import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Modal,
  Platform
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { ExploreItem } from '../types';
import { ExploreService } from '../services/exploreService';

type ExploreFilter = 'all' | 'podcast' | 'blog' | 'saved';

const SearchIcon: React.FC<{ color?: string }> = ({ color = '#64748b' }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={2.2} />
    <Path d="M20 20l-3.5-3.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

const HeadphonesIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#0284c7',
  size = 16
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 18v-6a8 8 0 0 1 16 0v6"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <Rect x="2" y="14" width="4" height="7" rx="1.5" stroke={color} strokeWidth={2} />
    <Rect x="18" y="14" width="4" height="7" rx="1.5" stroke={color} strokeWidth={2} />
  </Svg>
);

const ArticleIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#0d9488',
  size = 16
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="4" y="3" width="16" height="18" rx="2" stroke={color} strokeWidth={2} />
    <Path
      d="M8 8h8M8 12h8M8 16h5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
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
  color = '#0f172a'
}) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"
      stroke={filled ? '#0284c7' : color}
      strokeWidth={2}
      strokeLinejoin="round"
      fill={filled ? '#0284c7' : 'none'}
    />
  </Svg>
);

const CloseIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 6L6 18M6 6l12 12"
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
    />
  </Svg>
);

export const ExploreScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const items = useMemo(() => ExploreService.getItems(), []);
  const [filter, setFilter] = useState<ExploreFilter>('all');
  const [query, setQuery] = useState('');
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [selectedItem, setSelectedItem] = useState<ExploreItem | null>(null);

  // Podcast Playback Simulation State
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0); // 0..100

  useEffect(() => {
    ExploreService.loadSavedIds().then(setSavedIds);
  }, []);

  useEffect(() => {
    if (!playingId || isPaused) return;
    const timer = setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 1.5));
    }, 500);
    return () => clearInterval(timer);
  }, [playingId, isPaused]);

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
      if (filter === 'podcast' && item.type !== 'podcast') return false;
      if (filter === 'blog' && item.type !== 'blog') return false;
      if (filter === 'saved' && !savedIds.has(item.id)) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.clubName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q)
      );
    });
  }, [items, filter, query, savedIds]);

  const featuredItem = useMemo(
    () => (filter === 'all' && !query.trim() ? items.find((i) => i.featured) || null : null),
    [items, filter, query]
  );

  const podcastItems = filteredItems.filter(
    (i) => i.type === 'podcast' && i.id !== featuredItem?.id
  );
  const blogItems = filteredItems.filter((i) => i.type === 'blog');
  const activePlayingItem = items.find((i) => i.id === playingId) || null;

  const renderCard = (item: ExploreItem) => {
    const isSaved = savedIds.has(item.id);
    const isThisPlaying = playingId === item.id && !isPaused;

    return (
      <Pressable
        key={item.id}
        onPress={() => setSelectedItem(item)}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
        className="bg-white rounded-xl p-4 mb-3 shadow-sm"
      >
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-row items-center flex-1 pr-2">
            <View
              style={{ backgroundColor: item.accentColor + '18' }}
              className="w-7 h-7 rounded-lg items-center justify-center mr-2"
            >
              {item.type === 'podcast' ? (
                <HeadphonesIcon color={item.accentColor} size={14} />
              ) : (
                <ArticleIcon color={item.accentColor} size={14} />
              )}
            </View>
            <Text className="text-xs font-extrabold text-slate-700" numberOfLines={1}>
              {item.clubName}
            </Text>
            <Text className="text-xs text-slate-400 mx-1.5">•</Text>
            <Text className="text-xs font-semibold text-slate-500" numberOfLines={1}>
              {item.category}
            </Text>
          </View>

          <Pressable
            onPress={() => handleToggleSave(item.id)}
            hitSlop={10}
            className="p-1"
          >
            <BookmarkIcon filled={isSaved} color="#94a3b8" />
          </Pressable>
        </View>

        <Text className="text-base font-black text-slate-900 leading-snug mb-1.5">
          {item.title}
        </Text>

        <Text className="text-xs text-slate-500 leading-relaxed mb-3" numberOfLines={2}>
          {item.summary}
        </Text>

        <View className="flex-row items-center justify-between">
          <Text className="text-[11px] font-semibold text-slate-400">
            {item.author} · {item.durationOrReadTime}
          </Text>

          {item.type === 'podcast' ? (
            <Pressable
              onPress={() => handleTogglePlay(item)}
              className="flex-row items-center bg-slate-900 px-3 py-1.5 rounded-lg"
            >
              {isThisPlaying ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
              <Text className="text-white text-[11px] font-bold ml-1.5">
                {isThisPlaying ? 'Pause' : 'Listen'}
              </Text>
            </Pressable>
          ) : (
            <Text style={{ color: item.accentColor }} className="text-xs font-bold">
              Read article ›
            </Text>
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
          paddingTop: safeTopPadding + 8,
          paddingHorizontal: 20,
          paddingBottom: activePlayingItem ? 185 : 130
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header (leaves room on top-right for Profile avatar) */}
        <View className="pr-14 mb-4">
          <Text className="text-2xl font-black text-slate-900 tracking-tight">Explore</Text>
          <Text className="text-xs text-slate-500 mt-0.5">
            Campus club podcasts, engineering blogs & study stories
          </Text>
        </View>

        {/* Borderless Soft-Fill Search Bar */}
        <View className="flex-row items-center bg-white/90 rounded-full px-4 py-2.5 mb-3 shadow-sm">
          <SearchIcon color="#64748b" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search podcasts, blogs, or clubs"
            placeholderTextColor="#94a3b8"
            className="flex-1 ml-2.5 text-sm text-slate-900 font-medium"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Text className="text-xs font-bold text-slate-400">Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-row mb-5"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'podcast', label: 'Podcasts' },
              { id: 'blog', label: 'Club Blogs' },
              { id: 'saved', label: `Saved (${savedIds.size})` }
            ] as { id: ExploreFilter; label: string }[]
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setFilter(chip.id)}
                className={`px-4 py-2 rounded-full mr-2 ${
                  active ? 'bg-slate-900' : 'bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    active ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Featured Spotlight */}
        {featuredItem && (
          <Pressable
            onPress={() => setSelectedItem(featuredItem)}
            className="bg-slate-900 rounded-xl p-5 mb-5 shadow-sm"
          >
            <View className="flex-row items-center justify-between mb-2">
              <View className="flex-row items-center">
                <View className="bg-sky-500/20 px-2.5 py-1 rounded-md mr-2">
                  <Text className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                    Featured Podcast
                  </Text>
                </View>
                <Text className="text-xs font-bold text-slate-300">
                  {featuredItem.clubName}
                </Text>
              </View>
              <Pressable
                onPress={() => handleToggleSave(featuredItem.id)}
                hitSlop={10}
              >
                <BookmarkIcon filled={savedIds.has(featuredItem.id)} color="#94a3b8" />
              </Pressable>
            </View>

            <Text className="text-lg font-black text-white leading-snug mb-1.5">
              {featuredItem.title}
            </Text>
            <Text className="text-xs text-slate-300 leading-relaxed mb-4">
              {featuredItem.summary}
            </Text>

            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-semibold text-slate-400">
                {featuredItem.author} · {featuredItem.durationOrReadTime}
              </Text>
              <Pressable
                onPress={() => handleTogglePlay(featuredItem)}
                className="flex-row items-center bg-sky-500 px-3.5 py-2 rounded-lg"
              >
                {playingId === featuredItem.id && !isPaused ? (
                  <PauseIcon size={12} />
                ) : (
                  <PlayIcon size={12} />
                )}
                <Text className="text-white text-xs font-extrabold ml-1.5">
                  {playingId === featuredItem.id && !isPaused ? 'Pause' : 'Play Episode'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        )}

        {/* Podcasts Section */}
        {podcastItems.length > 0 && (
          <View className="mb-4">
            <Text className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
              Club Podcasts
            </Text>
            {podcastItems.map(renderCard)}
          </View>
        )}

        {/* Club Blogs Section */}
        {blogItems.length > 0 && (
          <View className="mb-4">
            <Text className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
              Club Blogs & Notes
            </Text>
            {blogItems.map(renderCard)}
          </View>
        )}

        {filteredItems.length === 0 && (
          <View className="bg-white rounded-xl p-6 items-center mt-4">
            <Text className="text-sm font-bold text-slate-700 mb-1">
              No matching podcasts or blogs
            </Text>
            <Text className="text-xs text-slate-400 text-center">
              Try a different keyword or switch back to All.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Floating Mini Podcast Player Bar (when an episode is active) */}
      {activePlayingItem && (
        <Pressable
          onPress={() => setSelectedItem(activePlayingItem)}
          style={{ bottom: 96, left: 20, right: 20 }}
          className="absolute bg-slate-900 rounded-xl px-4 py-3 shadow-lg z-40"
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                {activePlayingItem.clubName}
              </Text>
              <Text className="text-xs font-bold text-white mt-0.5" numberOfLines={1}>
                {activePlayingItem.title}
              </Text>
            </View>
            <Pressable
              onPress={() => handleTogglePlay(activePlayingItem)}
              className="w-9 h-9 rounded-full bg-sky-500 items-center justify-center mr-2"
            >
              {isPaused ? <PlayIcon size={13} /> : <PauseIcon size={13} />}
            </Pressable>
            <Pressable
              onPress={() => {
                setPlayingId(null);
                setIsPaused(false);
                setProgress(0);
              }}
              hitSlop={8}
            >
              <CloseIcon color="#94a3b8" />
            </Pressable>
          </View>
          <View className="h-1 bg-slate-700 rounded-full mt-2.5 overflow-hidden">
            <View
              style={{ width: `${progress}%` }}
              className="h-full bg-sky-400 rounded-full"
            />
          </View>
        </Pressable>
      )}

      {/* Center Island Reader / Show-Notes Modal */}
      <Modal
        visible={!!selectedItem}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedItem(null)}
      >
        <View className="flex-1 bg-slate-900/60 items-center justify-center px-5 py-10">
          {selectedItem && (
            <View className="w-full max-w-md">
              {/* Top-left circular X close button outside the card */}
              <Pressable
                onPress={() => setSelectedItem(null)}
                className="w-9 h-9 rounded-full bg-slate-800/80 items-center justify-center mb-2.5"
              >
                <CloseIcon color="#ffffff" />
              </Pressable>

              <View className="bg-white rounded-xl p-5 max-h-[75vh] shadow-xl">
                <ScrollView showsVerticalScrollIndicator={false}>
                  <View className="flex-row items-center justify-between mb-2.5">
                    <View className="flex-row items-center">
                      <View
                        style={{ backgroundColor: selectedItem.accentColor + '18' }}
                        className="px-2.5 py-1 rounded-md mr-2"
                      >
                        <Text
                          style={{ color: selectedItem.accentColor }}
                          className="text-[11px] font-extrabold uppercase"
                        >
                          {selectedItem.type === 'podcast' ? 'Podcast' : 'Club Blog'}
                        </Text>
                      </View>
                      <Text className="text-xs font-bold text-slate-600">
                        {selectedItem.clubName}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => handleToggleSave(selectedItem.id)}
                      hitSlop={8}
                    >
                      <BookmarkIcon filled={savedIds.has(selectedItem.id)} color="#64748b" />
                    </Pressable>
                  </View>

                  <Text className="text-xl font-black text-slate-900 leading-snug mb-1.5">
                    {selectedItem.title}
                  </Text>
                  <Text className="text-xs font-semibold text-slate-500 mb-4">
                    {selectedItem.author} • {selectedItem.publishedAt} •{' '}
                    {selectedItem.durationOrReadTime}
                  </Text>

                  {selectedItem.type === 'podcast' && (
                    <Pressable
                      onPress={() => handleTogglePlay(selectedItem)}
                      className="flex-row items-center justify-center bg-slate-900 py-3 rounded-xl mb-4"
                    >
                      {playingId === selectedItem.id && !isPaused ? (
                        <PauseIcon size={14} />
                      ) : (
                        <PlayIcon size={14} />
                      )}
                      <Text className="text-white text-xs font-extrabold ml-2">
                        {playingId === selectedItem.id && !isPaused
                          ? 'Pause Episode'
                          : 'Listen to Episode'}
                      </Text>
                    </Pressable>
                  )}

                  <View className="h-[1px] bg-slate-100 my-2" />

                  {selectedItem.content.map((para, idx) => (
                    <Text
                      key={idx}
                      className="text-sm text-slate-700 leading-relaxed mt-3"
                    >
                      {para}
                    </Text>
                  ))}

                  {selectedItem.highlights && selectedItem.highlights.length > 0 && (
                    <View className="bg-slate-50 rounded-xl p-4 mt-5">
                      <Text className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                        {selectedItem.type === 'podcast'
                          ? 'Episode Timestamps'
                          : 'Key Takeaways'}
                      </Text>
                      {selectedItem.highlights.map((hl, idx) => (
                        <View key={idx} className="flex-row items-start mt-1.5">
                          <View
                            style={{ backgroundColor: selectedItem.accentColor }}
                            className="w-1.5 h-1.5 rounded-full mt-1.5 mr-2.5"
                          />
                          <Text className="flex-1 text-xs text-slate-700 leading-relaxed">
                            {hl}
                          </Text>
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
    </View>
  );
};
