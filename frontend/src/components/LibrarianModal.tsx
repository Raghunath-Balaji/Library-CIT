import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TextInput,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { Book, LayoutConfig, ShelfItem } from '../types';
import { searchBooksBySimilarity } from '../services/searchService';
import { getReadableShelfName, getDepartmentColor } from '../utils/shelfUtils';

interface LibrarianModalProps {
  visible: boolean;
  books: Book[];
  layout: LayoutConfig | null;
  onClose: () => void;
  onSelectBook: (book: Book) => void;
  onSelectShelfBay?: (shelfItem: ShelfItem) => void;
}

const BookVectorIcon: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4.5 19A2 2 0 0 1 6.5 17H19.5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M6.5 2.5H19.5v19H6.5A2 2 0 0 1 4.5 19.5v-15a2 2 0 0 1 2-2z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9 7.5h6.5M9 11h4.5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </Svg>
);

const LibrarianDeskIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="7.5" r="3.5" stroke={color} strokeWidth={1.5} />
    <Path
      d="M6 19v-1.5a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4V19"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
    <Path d="M2.5 19.5h19" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const SearchIcon: React.FC<{ color?: string }> = ({ color = '#71717a' }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={1.5} />
    <Path d="M20 20l-3.5-3.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const CloseXIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 6L6 18M6 6l12 12"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const LibrarianModal: React.FC<LibrarianModalProps> = ({
  visible,
  books,
  layout,
  onClose,
  onSelectBook,
  onSelectShelfBay
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'catalog' | 'plan'>('catalog');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);

  const shelfItems = useMemo(() => {
    if (!layout) return [];
    return layout.items.filter((it): it is ShelfItem => it.type === 'shelf');
  }, [layout]);

  const shelvesByCategory = useMemo(() => {
    const map: { [cat: string]: ShelfItem[] } = {};
    shelfItems.forEach((sh) => {
      const cat = sh.category || 'General';
      if (!map[cat]) map[cat] = [];
      map[cat].push(sh);
    });
    return map;
  }, [shelfItems]);

  const filteredBooks = useMemo(() => {
    let dataset = books;
    if (selectedCategoryFilter) {
      dataset = dataset.filter(
        (b) => b.category.toLowerCase() === selectedCategoryFilter.toLowerCase()
      );
    }
    return searchBooksBySimilarity(dataset, searchQuery, 0.28);
  }, [books, searchQuery, selectedCategoryFilter]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 justify-end bg-zinc-950/50"
      >
        <Pressable onPress={onClose} className="flex-1" />

        {/* Clean Corporate Sheet */}
        <View className="h-[88%] bg-appBg rounded-t-2xl p-5 pb-7 flex-col justify-between">
          <View className="flex-1">
            {/* Sheet Handle */}
            <View className="w-10 h-1 bg-zinc-300 rounded-full mx-auto mb-4" />

            {/* Header */}
            <View className="flex-row items-center justify-between mb-4">
              <View className="flex-row items-center flex-1 mr-3">
                <View className="w-11 h-11 rounded-full bg-white border border-zinc-200 items-center justify-center mr-3">
                  <LibrarianDeskIcon color="#09090b" />
                </View>
                <View className="flex-1">
                  <Text className="text-xl font-extrabold text-zinc-950 tracking-tight" numberOfLines={1}>
                    Virtual Librarian
                  </Text>
                  <Text className="text-xs text-zinc-500 mt-0.5">
                    {books.length} Books • {shelfItems.length} Shelves
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={onClose}
                hitSlop={10}
                className="w-10 h-10 rounded-full bg-white border border-zinc-200 items-center justify-center"
              >
                <CloseXIcon color="#09090b" />
              </Pressable>
            </View>

            {/* Borderless Soft-Fill Search Bar */}
            <View className="flex-row items-center bg-white rounded-full px-4 py-2.5 mb-3">
              <SearchIcon color="#71717a" />
              <TextInput
                placeholder="Search books by title, author, or topic..."
                placeholderTextColor="#a1a1aa"
                value={searchQuery}
                onChangeText={setSearchQuery}
                className="flex-1 ml-2.5 text-sm text-zinc-950 font-medium"
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                  <Text className="text-xs font-bold text-zinc-400">Clear</Text>
                </Pressable>
              )}
            </View>

            {/* Sub-Tabs */}
            <View className="flex-row mb-3.5">
              <Pressable
                onPress={() => setActiveTab('catalog')}
                className={`py-2 px-4 rounded-full mr-2 ${
                  activeTab === 'catalog' ? 'bg-zinc-950' : 'bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    activeTab === 'catalog' ? 'text-white' : 'text-zinc-700'
                  }`}
                >
                  All Books ({filteredBooks.length})
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setActiveTab('plan')}
                className={`py-2 px-4 rounded-full ${
                  activeTab === 'plan' ? 'bg-zinc-950' : 'bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    activeTab === 'plan' ? 'text-white' : 'text-zinc-700'
                  }`}
                >
                  Shelf Directory ({shelfItems.length})
                </Text>
              </Pressable>
            </View>

            {activeTab === 'catalog' ? (
              <FlatList
                data={filteredBooks}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ paddingBottom: 16 }}
                showsVerticalScrollIndicator={false}
                renderItem={({ item }) => {
                  const avail =
                    typeof item.availableCount === 'number'
                      ? item.availableCount
                      : item.status === 'on_shelf'
                      ? 1
                      : 0;
                  const isAvailable = avail > 0;

                  return (
                    <Pressable
                      onPress={() => onSelectBook(item)}
                      className={`py-3.5 px-4 mb-2.5 rounded-xl flex-row items-center justify-between bg-white ${
                        isAvailable ? '' : 'opacity-55'
                      }`}
                    >
                      <View className="w-10 h-10 rounded-lg bg-zinc-100 items-center justify-center mr-3">
                        <BookVectorIcon color={isAvailable ? getDepartmentColor(item.category) : '#a1a1aa'} />
                      </View>

                      <View className="flex-1 mr-3">
                        <Text
                          numberOfLines={1}
                          className={`text-sm font-bold leading-5 ${
                            isAvailable ? 'text-zinc-950' : 'text-zinc-500'
                          }`}
                        >
                          {item.title}
                        </Text>
                        <Text numberOfLines={1} className="text-xs text-zinc-500 mt-0.5">
                          {getReadableShelfName(item.shelfId)} • {item.author}
                        </Text>
                      </View>

                      <View className="items-end pl-1">
                        <View className="flex-row items-center">
                          <View
                            className={`w-2 h-2 rounded-full mr-1.5 ${
                              isAvailable ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                          <Text
                            className={`text-[11px] font-bold ${
                              isAvailable ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {isAvailable ? `${avail} avail` : 'Out'}
                          </Text>
                        </View>
                        <Text className="text-[10px] text-zinc-400 font-medium mt-0.5">
                          {item.category}
                        </Text>
                      </View>
                    </Pressable>
                  );
                }}
                ListEmptyComponent={
                  <View className="py-12 items-center">
                    <Text className="text-sm font-bold text-zinc-700">No books found</Text>
                    <Text className="text-xs text-zinc-400 mt-1">
                      Try another keyword or browse the Shelf Directory
                    </Text>
                  </View>
                }
              />
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {Object.keys(shelvesByCategory).map((catName) => {
                  const bays = shelvesByCategory[catName];
                  return (
                    <View key={catName} className="mb-3 bg-white p-4 rounded-xl">
                      <View className="flex-row items-center justify-between pb-2.5 mb-2.5 border-b border-zinc-100">
                        <Text className="text-sm font-extrabold text-zinc-950">{catName}</Text>
                        <Text className="text-xs font-semibold text-zinc-400">
                          {bays.length} {bays.length === 1 ? 'Shelf' : 'Shelves'}
                        </Text>
                      </View>

                      <View className="flex-row flex-wrap justify-between">
                        {bays.map((bay) => {
                          const bayBooks = books.filter((b) => b.shelfId === bay.shelfId);
                          const availableCount = bayBooks.filter((b) => b.status === 'on_shelf').length;

                          return (
                            <Pressable
                              key={bay.id}
                              onPress={() => {
                                if (onSelectShelfBay) {
                                  onSelectShelfBay(bay);
                                } else {
                                  setSelectedCategoryFilter(bay.category || null);
                                  setSearchQuery(bay.shelfId || '');
                                  setActiveTab('catalog');
                                }
                              }}
                              style={{ width: '48.5%' }}
                              className="bg-zinc-50 p-3 rounded-xl mb-2"
                            >
                              <Text className="text-xs font-bold text-zinc-950" numberOfLines={1}>
                                {getReadableShelfName(bay.shelfId || bay.id)}
                              </Text>
                              <Text className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                                {availableCount}/{bayBooks.length} available
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
