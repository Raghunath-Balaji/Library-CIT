import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { View, ActivityIndicator, Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Map3DView } from '../components/Map3DView';
import { ShelfBooksModal } from '../components/ShelfBooksModal';
import { LibrarianModal } from '../components/LibrarianModal';
import { BottomNavBar, NavTab } from '../components/BottomNavBar';
import { CollectionsScreen } from './CollectionsScreen';
import { QRScannerScreen } from './QRScannerScreen';
import { ProfileScreen } from './ProfileScreen';
import { BookDetailModal } from '../components/BookDetailModal';
import { useNotifications } from '../hooks/useNotifications';
import { registerPushForCurrentUser } from '../services/pushRuntime';
import { LazyExploreStack, LazyNotificationsScreen, LazyTestConsole } from '../features/lazy';
import { APP_CONFIG } from '../config/env';
import { AuthService } from '../services/authService';
import type { ConsoleTarget } from '../features/console/types';
import { LibraryApiService } from '../services/api';
import { catalogToBooks } from '../services/catalogRepository';
import { useCatalog } from '../hooks/useCatalog';
import { useShelfBooks } from '../hooks/useShelfBooks';
import { Book, LayoutConfig, ShelfItem } from '../types';

interface StudentMapScreenProps {
  onSwitchToAdmin?: () => void;
}

export const StudentMapScreen: React.FC<StudentMapScreenProps> = ({ onSwitchToAdmin }) => {
  const insets = useSafeAreaInsets();
  const [layout, setLayout] = useState<LayoutConfig | null>(null);
  const { catalog } = useCatalog();
  const [shelfSearch, setShelfSearch] = useState('');

  // Navigation Tabs State
  const [currentTab, setCurrentTab] = useState<NavTab>('home');

  // Shelf Modal State
  const [selectedShelf, setSelectedShelf] = useState<ShelfItem | null>(null);
  const [shelfModalVisible, setShelfModalVisible] = useState(false);

  const [noticesOpen, setNoticesOpen] = useState(false);
  const notices = useNotifications(true);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [exploreInitial, setExploreInitial] = useState<{ name: string; params?: Record<string, any> } | undefined>(undefined);
  const [consoleOpen, setConsoleOpen] = useState(false); // dev-only test console (APP_CONFIG.TEST_CONSOLE)

  // Virtual Librarian Modal State
  const [librarianModalVisible, setLibrarianModalVisible] = useState(false);

  // QR Modal for single book inspection
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [selectedBookForQR, setSelectedBookForQR] = useState<Book | null>(null);

  useEffect(() => {
    LibraryApiService.getLayout().then(setLayout);
  }, []);

  // Reminders by push need an EAS development build; in Expo Go, on web or on a simulator this is a no-op.
  useEffect(() => {
    registerPushForCurrentUser().catch(() => undefined);
  }, []);

  // One row per title from the catalog pack (librarian search), with real copy totals per bay.
  const catalogBooks = useMemo(() => (catalog ? catalogToBooks(catalog) : []), [catalog]);
  const bayStats = useMemo(() => {
    const stats: Record<string, { total: number; available: number }> = {};
    for (const t of catalog?.titles ?? []) {
      const s = (stats[t.section] ??= { total: 0, available: 0 });
      s.total += t.copies;
      s.available += t.issuable;
    }
    return stats;
  }, [catalog]);
  const shelf = useShelfBooks(shelfModalVisible ? selectedShelf?.shelfId : null, shelfSearch);

  // When a shelf bay in 3D is tapped -> opens 90% screen bottom sheet
  const handleShelfSelect = (shelfItem: ShelfItem) => {
    setSelectedShelf(shelfItem);
    setShelfModalVisible(true);
  };

  return (
    <View className="flex-1 bg-appBg relative">
      <View className="flex-1">
        {/* ========================================================= */}
        {/* TAB 1: HOME (3D MAP WITH GRADIENT OPTICAL FROST BLUR)    */}
        {/* ========================================================= */}
        {currentTab === 'home' && (
          <View className="flex-1 bg-slate-200">
            <Map3DView
              layout={layout}
              selectedShelfId={selectedShelf?.shelfId || null}
              onSelectShelf={handleShelfSelect}
              onSelectLibrarian={() => setLibrarianModalVisible(true)}
            />
            <Pressable
              testID="open-notifications"
              onPress={() => {
                setNoticesOpen(true);
                notices.reload();
              }}
              className="absolute top-12 left-4 px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm"
            >
              <Text className="text-sm font-bold text-sky-700">
                {notices.unread > 0 ? `Notices (${notices.unread})` : 'Notices'}
              </Text>
            </Pressable>
            <Pressable
              testID="open-explore"
              onPress={() => setExploreOpen(true)}
              className="absolute top-12 right-4 px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm"
            >
              <Text className="text-sm font-bold text-sky-700">Explore</Text>
            </Pressable>
            {APP_CONFIG.TEST_CONSOLE ? (
              <Pressable
                testID="open-console"
                onPress={() => setConsoleOpen(true)}
                className="absolute top-24 right-4 px-4 py-2 rounded-full bg-white border border-slate-200 shadow-sm"
              >
                <Text className="text-sm font-bold text-sky-700">Try features</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {/* ========================================================= */}
        {/* TAB 2: COLLECTIONS (BORROWED BOOKS & BILLS)               */}
        {/* ========================================================= */}
        {currentTab === 'collections' && (
          <CollectionsScreen onBack={() => setCurrentTab('home')} />
        )}

        {/* ========================================================= */}
        {/* TAB 3: QR SCANNER (IN-LIBRARY BORROWING WORKFLOW)         */}
        {/* ========================================================= */}
        {currentTab === 'scanner' && (
          <QRScannerScreen onSuccessCheckout={() => setCurrentTab('collections')} />
        )}

        {/* ========================================================= */}
        {/* TAB 4: PROFILE (STUDENT ID & SWITCH TO ADMIN)            */}
        {/* ========================================================= */}
        {currentTab === 'profile' && (
          <ProfileScreen
            onBack={() => setCurrentTab('home')}
            onSwitchToAdmin={onSwitchToAdmin}
          />
        )}
      </View>

      {/* ========================================================= */}
      {/* FLOATING CIRCULAR WHITE BOTTOM NAV BAR                    */}
      {/* ========================================================= */}
      {noticesOpen ? (
        <View className="absolute inset-0 bg-white">
          <Suspense fallback={<Text className="p-4 text-slate-500">Loading...</Text>}>
            <LazyNotificationsScreen
              items={notices.items}
              loading={notices.loading}
              error={notices.error}
              onRead={notices.markRead}
              onRefresh={notices.reload}
              onClose={() => setNoticesOpen(false)}
            />
          </Suspense>
        </View>
      ) : null}

      {exploreOpen ? (
        <View className="absolute inset-0 bg-white">
          <Suspense fallback={<Text className="p-4 text-slate-500">Loading...</Text>}>
            <LazyExploreStack
              initialRoute={exploreInitial}
              onExit={() => {
                setExploreOpen(false);
                setExploreInitial(undefined);
              }}
              onShowOnMap={(section) => {
                const item = layout?.items.find((i) => i.type === 'shelf' && i.shelfId === section);
                setExploreOpen(false);
                setCurrentTab('home');
                if (item) handleShelfSelect(item);
              }}
            />
          </Suspense>
        </View>
      ) : null}

      {APP_CONFIG.TEST_CONSOLE && consoleOpen && AuthService.getCurrentUser() ? (
        <View className="absolute inset-0 bg-white">
          <Suspense fallback={<Text className="p-4 text-slate-500">Loading...</Text>}>
            <LazyTestConsole
              user={AuthService.getCurrentUser()!}
              host="student"
              onClose={() => setConsoleOpen(false)}
              onOpen={(target: ConsoleTarget) => {
                setConsoleOpen(false);
                if (target === 'notices') {
                  setNoticesOpen(true);
                  notices.reload();
                } else if (target === 'collections') {
                  setCurrentTab('collections');
                } else if (target.startsWith('explore')) {
                  const name = target === 'explore' ? 'home' : target.slice('explore:'.length);
                  setExploreInitial({ name, params: name === 'title' ? { id: 'T1326' } : undefined });
                  setExploreOpen(true);
                }
              }}
            />
          </Suspense>
        </View>
      ) : null}

      <BottomNavBar currentTab={currentTab} onSelectTab={(tab) => setCurrentTab(tab)} />

      {/* ========================================================= */}
      {/* 90% SCREEN FILLING SHELF BOOKS MODAL                      */}
      {/* ========================================================= */}
      <ShelfBooksModal
        visible={shelfModalVisible}
        shelf={selectedShelf}
        books={shelf.books}
        hasMore={shelf.hasMore}
        onLoadMore={shelf.loadMore}
        totalCount={shelf.total}
        onSearchChange={setShelfSearch}
        onClose={() => {
          setShelfModalVisible(false);
          setShelfSearch('');
        }}
        onSelectBook={(book) => {
          setSelectedBookForQR(book);
          setQrModalVisible(true);
        }}
      />

      {/* ========================================================= */}
      {/* 90% SCREEN FILLING VIRTUAL LIBRARIAN MODAL               */}
      {/* ========================================================= */}
      <LibrarianModal
        visible={librarianModalVisible}
        books={catalogBooks}
        totalCount={catalog?.copyTotal}
        bayStats={bayStats}
        layout={layout}
        onClose={() => setLibrarianModalVisible(false)}
        onSelectBook={async (book) => {
          const live = await LibraryApiService.getBookById(book.id).catch(() => null);
          setSelectedBookForQR(live ?? book);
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
        book={selectedBookForQR}
        onClose={() => setQrModalVisible(false)}
      />
    </View>
  );
};
