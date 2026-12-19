import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, Pressable, Platform, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Map3DView } from '../components/Map3DView';
import { ShelfBooksModal } from '../components/ShelfBooksModal';
import { LibrarianModal } from '../components/LibrarianModal';
import { BottomNavBar, NavTab } from '../components/BottomNavBar';
import { CollectionsScreen } from './CollectionsScreen';
import { QRScannerScreen } from './QRScannerScreen';
import { ProfileScreen } from './ProfileScreen';
import { RoadmapsScreen } from './RoadmapsScreen';
import { ExploreScreen } from './ExploreScreen';
import { BookDetailModal } from '../components/BookDetailModal';
import { AIRoadmapChatModal } from '../components/AIRoadmapChatModal';
import { LibraryApiService } from '../services/api';
import { AuthService } from '../services/authService';
import { Book, LayoutConfig, ShelfItem, UserProfile } from '../types';

interface StudentMapScreenProps {
  onSwitchToAdmin: () => void;
}

const SmileyAvatarIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
    <Path
      d="M8.5 9.5v1.2M15.5 9.5v1.2"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
    />
    <Path
      d="M8 14.5a4.6 4.6 0 0 0 8 0"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </Svg>
);

const BackChevronIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 18l-6-6 6-6"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const StudentMapScreen: React.FC<StudentMapScreenProps> = ({ onSwitchToAdmin }) => {
  const insets = useSafeAreaInsets();
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [overlayView, setOverlayView] = useState<'none' | 'profile' | 'collections'>('none');

  const [books, setBooks] = useState<Book[]>([]);
  const [layout, setLayout] = useState<LayoutConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() =>
    AuthService.getCurrentUser()
  );

  useEffect(() => {
    const unsubAuth = AuthService.subscribe(setCurrentUser);
    return () => unsubAuth();
  }, []);

  const tabAnim = useRef(new Animated.Value(currentTab === 'home' ? 0 : 1)).current;
  useEffect(() => {
    Animated.timing(tabAnim, {
      toValue: currentTab === 'home' ? 0 : 1,
      duration: 220,
      useNativeDriver: true
    }).start();
  }, [currentTab, tabAnim]);

  // Interactive Modal States
  const [selectedShelf, setSelectedShelf] = useState<ShelfItem | null>(null);
  const [shelfModalVisible, setShelfModalVisible] = useState(false);
  const [librarianModalVisible, setLibrarianModalVisible] = useState(false);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [selectedBookForQR, setSelectedBookForQR] = useState<Book | null>(null);
  const [aiChatVisible, setAiChatVisible] = useState(false);
  const [pendingAIPrompt, setPendingAIPrompt] = useState<string | null>(null);

  useEffect(() => {
    LibraryApiService.getLayout()
      .then((lData) => setLayout(lData))
      .catch(() => {})
      .finally(() => setLoading(false));

    LibraryApiService.getBooks()
      .then((bData) => setBooks(bData))
      .catch((err) => console.warn('Initial books fetch failed:', err));

    const unsubscribe = LibraryApiService.subscribeToBooks((updatedBooks) => {
      setBooks(updatedBooks);
    });
    return () => unsubscribe();
  }, []);

  const handleShelfSelect = (shelf: ShelfItem) => {
    setSelectedShelf(shelf);
    setShelfModalVisible(true);
  };

  if (loading) {
    return (
      <View
        style={{ paddingTop: insets.top }}
        className="flex-1 bg-slate-50 items-center justify-center"
      >
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  const booksForSelectedShelf = selectedShelf
    ? books.filter((b) => b.shelfId === selectedShelf.shelfId)
    : [];
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  return (
    <View className="flex-1 bg-appBg relative">
      <View className="flex-1">
        {overlayView === 'profile' ? (
          <ProfileScreen
            onBack={() => setOverlayView('none')}
            onOpenCollections={() => setOverlayView('collections')}
            onSwitchToAdmin={onSwitchToAdmin}
          />
        ) : overlayView === 'collections' ? (
          <CollectionsScreen onBack={() => setOverlayView('profile')} />
        ) : (
          <>
            {/* TAB 1: HOME (3D MAP) */}
            {currentTab === 'home' && (
              <View className="flex-1 bg-zinc-200">
                <Map3DView
                  layout={layout}
                  selectedShelfId={selectedShelf?.shelfId || null}
                  onSelectShelf={handleShelfSelect}
                  onSelectLibrarian={() => setLibrarianModalVisible(true)}
                />
              </View>
            )}

            {/* TAB 2: COLLECTIONS */}
            {currentTab === 'collections' && <CollectionsScreen hideBackButton={true} />}

            {/* TAB 3: ROADMAPS (CAREER STUDY PATHS) */}
            {currentTab === 'roadmaps' && <RoadmapsScreen />}

            {/* TAB 4: EXPLORE (BINDER, PODCASTS & BLOGS) */}
            {currentTab === 'explore' && <ExploreScreen />}

            {/* TAB 5: QR SCANNER */}
            {currentTab === 'scanner' && (
              <QRScannerScreen
                onSuccessCheckout={() => setCurrentTab('collections')}
              />
            )}
          </>
        )}
      </View>

      {/* Top-Left Animated Circle: Smiley + Greeting on Home, morphs into < Back on other tabs */}
      {overlayView === 'none' && currentTab !== 'scanner' && (
        <View
          style={{ top: safeTopPadding + 18, left: 20 }}
          className="absolute z-50 flex-row items-center"
          pointerEvents="box-none"
        >
          <Pressable
            onPress={() => {
              if (currentTab === 'home') {
                setOverlayView('profile');
              } else {
                setCurrentTab('home');
              }
            }}
            hitSlop={10}
            style={({ pressed }) => [{ opacity: pressed ? 0.78 : 1 }]}
            className="flex-row items-center"
          >
            <View className="w-12 h-12 rounded-full bg-white border border-zinc-200 items-center justify-center relative">
              <Animated.View
                style={{
                  position: 'absolute',
                  opacity: tabAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                  transform: [
                    {
                      scale: tabAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] })
                    }
                  ]
                }}
              >
                <SmileyAvatarIcon color="#09090b" />
              </Animated.View>
              <Animated.View
                style={{
                  position: 'absolute',
                  opacity: tabAnim,
                  transform: [
                    {
                      scale: tabAnim.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] })
                    }
                  ]
                }}
              >
                <BackChevronIcon color="#09090b" />
              </Animated.View>
            </View>

            {currentTab === 'home' && (
              <View className="ml-3">
                <Text className="text-lg font-extrabold text-zinc-950 tracking-tight leading-tight">
                  Hello {(currentUser?.name || 'Student').split(' ')[0]}
                </Text>
                <Text className="text-xs font-medium text-zinc-500 mt-0.5">
                  {(() => {
                    const hr = new Date().getHours();
                    const period = hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'night';
                    return `How are you doing this amazing ${period}`;
                  })()}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      {/* Floating 2-Floor Stacked Bottom Nav + AI Chat Bar */}
      {overlayView === 'none' && (
        <BottomNavBar
          currentTab={currentTab}
          onSelectTab={(tab) => setCurrentTab(tab)}
          onSubmitAIChat={(prompt) => {
            setPendingAIPrompt(prompt);
            setAiChatVisible(true);
          }}
        />
      )}

      {/* Shelf Books Modal */}
      <ShelfBooksModal
        visible={shelfModalVisible}
        shelf={selectedShelf}
        books={booksForSelectedShelf}
        onClose={() => setShelfModalVisible(false)}
        onSelectBook={(book) => {
          setSelectedBookForQR(book);
          setQrModalVisible(true);
        }}
      />

      {/* Virtual Librarian Modal */}
      <LibrarianModal
        visible={librarianModalVisible}
        books={books}
        layout={layout}
        onClose={() => setLibrarianModalVisible(false)}
        onSelectBook={(book) => {
          setSelectedBookForQR(book);
          setQrModalVisible(true);
        }}
        onSelectShelfBay={(bay) => {
          setSelectedShelf(bay);
          setLibrarianModalVisible(false);
          setShelfModalVisible(true);
        }}
      />

      {/* Book Details Modal (includes nested QR Pop-up & Ratings) */}
      <BookDetailModal
        visible={qrModalVisible}
        book={
          selectedBookForQR
            ? books.find((b) => b.id === selectedBookForQR.id) || selectedBookForQR
            : null
        }
        onClose={() => setQrModalVisible(false)}
      />

      {/* AI Study & Roadmap Chat Modal (pops up only when user submits a prompt) */}
      <AIRoadmapChatModal
        visible={aiChatVisible}
        books={books}
        pendingPrompt={pendingAIPrompt}
        onConsumePendingPrompt={() => setPendingAIPrompt(null)}
        onClose={() => setAiChatVisible(false)}
        onRoadmapAdded={() => {
          setAiChatVisible(false);
          setCurrentTab('roadmaps');
        }}
      />
    </View>
  );
};
