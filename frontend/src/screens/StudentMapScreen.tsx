import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { Map3DView } from '../components/Map3DView';
import { ShelfBooksModal } from '../components/ShelfBooksModal';
import { LibrarianModal } from '../components/LibrarianModal';
import { BottomNavBar, NavTab } from '../components/BottomNavBar';
import { CollectionsScreen } from './CollectionsScreen';
import { QRScannerScreen } from './QRScannerScreen';
import { ProfileScreen } from './ProfileScreen';
import { BinderScreen } from './BinderScreen';
import { RoadmapsScreen } from './RoadmapsScreen';
import { ExploreScreen } from './ExploreScreen';
import { BookDetailModal } from '../components/BookDetailModal';
import { LibraryApiService } from '../services/api';
import { Book, LayoutConfig, ShelfItem } from '../types';

interface StudentMapScreenProps {
  onSwitchToAdmin: () => void;
}

const TopRightProfileIcon: React.FC<{ color?: string }> = ({ color = '#0f172a' }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx="12" cy="7" r="4" stroke={color} strokeWidth={2} />
  </Svg>
);

export const StudentMapScreen: React.FC<StudentMapScreenProps> = ({ onSwitchToAdmin }) => {
  const insets = useSafeAreaInsets();
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [overlayView, setOverlayView] = useState<'none' | 'profile' | 'collections'>('none');

  const [books, setBooks] = useState<Book[]>([]);
  const [layout, setLayout] = useState<LayoutConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // Interactive Modal States
  const [selectedShelf, setSelectedShelf] = useState<ShelfItem | null>(null);
  const [shelfModalVisible, setShelfModalVisible] = useState(false);
  const [librarianModalVisible, setLibrarianModalVisible] = useState(false);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [selectedBookForQR, setSelectedBookForQR] = useState<Book | null>(null);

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
              <View className="flex-1 bg-slate-200">
                <Map3DView
                  layout={layout}
                  selectedShelfId={selectedShelf?.shelfId || null}
                  onSelectShelf={handleShelfSelect}
                  onSelectLibrarian={() => setLibrarianModalVisible(true)}
                />
              </View>
            )}

            {/* TAB 2: BINDER (TINDER-STYLE BOOK DISCOVERY) */}
            {currentTab === 'binder' && <BinderScreen />}

            {/* TAB 3: ROADMAPS (CAREER STUDY PATHS) */}
            {currentTab === 'roadmaps' && <RoadmapsScreen />}

            {/* TAB 4: EXPLORE (CLUB PODCASTS & BLOGS) */}
            {currentTab === 'explore' && <ExploreScreen />}

            {/* TAB 5: QR SCANNER */}
            {currentTab === 'scanner' && (
              <QRScannerScreen
                onSuccessCheckout={() => setOverlayView('collections')}
              />
            )}
          </>
        )}
      </View>

      {/* Top-Right Profile Avatar Button (shown on main tabs except camera scanner) */}
      {overlayView === 'none' && currentTab !== 'scanner' && (
        <View
          style={{ top: safeTopPadding + 6, right: 16 }}
          className="absolute z-50"
        >
          <Pressable
            onPress={() => setOverlayView('profile')}
            hitSlop={10}
            style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
            className="w-10 h-10 rounded-full bg-white/95 items-center justify-center shadow-md"
          >
            <TopRightProfileIcon color="#0f172a" />
          </Pressable>
        </View>
      )}

      {/* Floating Bottom Nav Bar */}
      {overlayView === 'none' && (
        <BottomNavBar
          currentTab={currentTab}
          onSelectTab={(tab) => setCurrentTab(tab)}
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
    </View>
  );
};
