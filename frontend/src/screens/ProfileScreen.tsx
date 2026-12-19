import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, Pressable, ScrollView, Modal, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Defs, ClipPath, Rect } from 'react-native-svg';
import { AuthService } from '../services/authService';
import { LendingService } from '../services/lendingService';
import { LibraryApiService } from '../services/api';
import { ReadLaterService } from '../services/readLaterService';
import { Book, BookReview, UserProfile } from '../types';
import { BookDetailModal } from '../components/BookDetailModal';
import { formatShortSlashDate } from '../utils/dateUtils';
import { generateQRCode } from '../services/qrEngine';

interface ProfileScreenProps {
  onBack?: () => void;
  onOpenCollections?: () => void;
  onSwitchToAdmin?: () => void;
}

// iPhone-style chevron only (<, no line shaft)
const ChevronLeftIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 18l-6-6 6-6"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// Clean Apple-style solid silhouette avatar clipped inside a circle (neutral grey)
const ProfileAvatar: React.FC<{ size?: number }> = ({ size = 110 }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Defs>
      <ClipPath id="avatarCircleClip">
        <Circle cx="50" cy="50" r="50" />
      </ClipPath>
    </Defs>
    <Rect x="0" y="0" width="100" height="100" rx="50" fill="#e4e4e7" />
    <Circle cx="50" cy="36" r="17" fill="#71717a" clipPath="url(#avatarCircleClip)" />
    <Path
      d="M16 96c2-20 16-32 34-32s32 12 34 32"
      fill="#71717a"
      clipPath="url(#avatarCircleClip)"
    />
  </Svg>
);

const ChevronRightIcon: React.FC<{ color?: string }> = ({ color = '#71717a' }) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 18l6-6-6-6"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CloseXIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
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

const BookmarkOutlineIcon: React.FC<{ color?: string }> = ({ color = '#18181b' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path
      d="M19 21l-7-5-7 5V5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CollectionsBookIcon: React.FC<{ color?: string }> = ({ color = '#18181b' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6.5 2.5H19.5v19H6.5A2 2 0 0 1 4.5 19.5v-15a2 2 0 0 1 2-2z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M4.5 19A2 2 0 0 1 6.5 17H19.5M9 7.5h6.5M9 11h4.5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </Svg>
);

const HistoryClockIcon: React.FC<{ color?: string }> = ({ color = '#18181b' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3 12a9 9 0 1 0 3-6.7L3 8"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M3 3v5h5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 7v5l3 2"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const TermsDocIcon: React.FC<{ color?: string }> = ({ color = '#18181b' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path
      d="M14 2.5H6.5a1.5 1.5 0 0 0-1.5 1.5v16a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V7.5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M14 2.5v5h5M8.5 13h7M8.5 17h5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const LogoutArrowCircleIcon: React.FC<{ color?: string }> = ({ color = '#dc2626' }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9.25" stroke={color} strokeWidth={1.5} />
    <Path
      d="M8.5 12h7M12.5 9l3 3-3 3"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const BookmarkFilledIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill={color}>
    <Path
      d="M19 21l-7-5-7 5V5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const QRPassIcon: React.FC<{ color?: string }> = ({ color = '#18181b' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Rect x="3.5" y="3.5" width="7" height="7" rx="1" stroke={color} strokeWidth={1.5} />
    <Rect x="13.5" y="3.5" width="7" height="7" rx="1" stroke={color} strokeWidth={1.5} />
    <Rect x="3.5" y="13.5" width="7" height="7" rx="1" stroke={color} strokeWidth={1.5} />
    <Path
      d="M14 14h2.5v2.5H14zM18 14h2.5v6.5H14V18"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const StarIcon: React.FC<{ filled: boolean; size?: number }> = ({ filled, size = 13 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? '#f59e0b' : 'none'}>
    <Path
      d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
      stroke={filled ? '#f59e0b' : '#cbd5e1'}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onBack,
  onOpenCollections
}) => {
  const insets = useSafeAreaInsets();
  const safeTopPadding = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const [user, setUser] = useState<UserProfile | null>(() => AuthService.getCurrentUser());
  const [activeLoansCount, setActiveLoansCount] = useState(0);
  const [historyCount, setHistoryCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  const [readLaterIds, setReadLaterIds] = useState<string[]>(() => ReadLaterService.getBookIds());
  const [allBooks, setAllBooks] = useState<Book[]>([]);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);

  const [readLaterModalVisible, setReadLaterModalVisible] = useState(false);
  const [reviewsModalVisible, setReviewsModalVisible] = useState(false);
  const [termsModalVisible, setTermsModalVisible] = useState(false);
  const [passModalVisible, setPassModalVisible] = useState(false);

  const studentPassPayload = useMemo(
    () =>
      JSON.stringify({
        type: 'student',
        studentId: user?.studentId || 'STU-9921',
        name: user?.name || 'Student',
        department: user?.department || 'CSE'
      }),
    [user?.studentId, user?.name, user?.department]
  );

  const studentQrMatrix = useMemo(
    () => generateQRCode(studentPassPayload),
    [studentPassPayload]
  );

  useEffect(() => {
    const syncStats = async (targetUser: UserProfile | null) => {
      const sId = targetUser?.studentId;
      const [active, hist, pendBor, pendRet] = await Promise.all([
        LendingService.getUserActiveLoans(sId),
        LendingService.getUserBorrowingHistory(sId),
        LendingService.getUserPendingBorrowRequests(sId),
        LendingService.getUserPendingReturns(sId)
      ]);
      setActiveLoansCount(active.length);
      setHistoryCount(hist.length);
      setPendingCount(pendBor.length + pendRet.length);
    };

    syncStats(AuthService.getCurrentUser());
    LibraryApiService.getBooks().then(setAllBooks).catch(() => {});

    const unsubAuth = AuthService.subscribe((updatedUser) => {
      setUser(updatedUser);
      syncStats(updatedUser);
    });
    const unsubLending = LendingService.subscribe(() => {
      syncStats(AuthService.getCurrentUser());
    });
    const unsubBooks = LibraryApiService.subscribeToBooks(setAllBooks);
    const unsubReadLater = ReadLaterService.subscribe(setReadLaterIds);

    return () => {
      unsubAuth();
      unsubLending();
      unsubBooks();
      unsubReadLater();
    };
  }, []);

  const readLaterBooks = useMemo(() => {
    const byId = new Map(allBooks.map((b) => [b.id, b]));
    return readLaterIds.map((id) => byId.get(id)).filter((b): b is Book => !!b);
  }, [allBooks, readLaterIds]);

  const userReviews = useMemo(() => {
    const sid = user?.studentId || 'STU-9921';
    const list: { book: Book; review: BookReview }[] = [];
    for (const book of allBooks) {
      for (const rev of book.ratings || []) {
        if (rev.studentId === sid) {
          list.push({ book, review: rev });
        }
      }
    }
    return list.sort(
      (a, b) => new Date(b.review.createdAt).getTime() - new Date(a.review.createdAt).getTime()
    );
  }, [allBooks, user?.studentId]);

  return (
    <View className="flex-1 bg-appBg">
      <ScrollView
        className="flex-1 bg-appBg"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: safeTopPadding + 18,
          paddingHorizontal: 20,
          paddingBottom: 150
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header: Matching 48x48 Round '<' Button + "Profile" */}
        <View className="flex-row items-center mb-7">
          <Pressable
            onPress={onBack}
            hitSlop={10}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="w-12 h-12 rounded-full bg-white border border-zinc-200 items-center justify-center mr-4"
          >
            <ChevronLeftIcon color="#09090b" />
          </Pressable>
          <View>
            <Text className="text-xl font-extrabold text-zinc-950 tracking-tight">
              Profile
            </Text>
            <Text className="text-xs text-zinc-500 mt-0.5">
              Account, library pass & activity
            </Text>
          </View>
        </View>

        {/* Identity Section: Large Avatar (~32% width) + Generous Gap + Heavy Name (~15 chars/line) */}
        <View className="flex-row items-center mb-9">
          <View className="mr-6">
            <ProfileAvatar size={112} />
          </View>

          <View className="flex-1">
            <Text
              style={{ fontWeight: '900' }}
              className="text-[26px] font-black text-zinc-950 leading-8 tracking-tight"
              numberOfLines={2}
            >
              {user?.name || 'Guest Student'}
            </Text>
            <Text
              className="text-sm font-normal text-zinc-400 mt-2"
              numberOfLines={1}
            >
              {user?.email || 'student@campus.edu'}
            </Text>
            <Text
              className="text-sm font-semibold text-zinc-600 mt-1"
              numberOfLines={1}
            >
              {user?.department || 'Computer Science'} • {user?.studentId || 'STU-9921'}
            </Text>
          </View>
        </View>

        {/* Stats Row: No Rectangle Box, Large Heavy Numbers Matching Name Weight/Size */}
        <View className="py-2 flex-row items-center mb-5">
          <View className="flex-1 flex-row items-baseline justify-center">
            <Text style={{ fontWeight: '900' }} className="text-[26px] font-black text-zinc-950">
              {activeLoansCount}
            </Text>
            <Text className="text-xs font-semibold text-zinc-500 ml-1.5">Active</Text>
          </View>

          <View className="w-[1px] h-6 bg-zinc-300/70" />

          <View className="flex-1 flex-row items-baseline justify-center">
            <Text style={{ fontWeight: '900' }} className="text-[26px] font-black text-zinc-950">
              {pendingCount}
            </Text>
            <Text className="text-xs font-semibold text-zinc-500 ml-1.5">Pending</Text>
          </View>

          <View className="w-[1px] h-6 bg-zinc-300/70" />

          <View className="flex-1 flex-row items-baseline justify-center">
            <Text style={{ fontWeight: '900' }} className="text-[26px] font-black text-zinc-950">
              {historyCount}
            </Text>
            <Text className="text-xs font-semibold text-zinc-500 ml-1.5">Returned</Text>
          </View>
        </View>

        {/* Divider Line 1 (Inset, Narrower than Stats Ends) */}
        <View className="mx-5 h-[1px] bg-zinc-200 mb-3" />

        {/* Menu Rows with Extra Horizontal Padding & Icons */}
        <View className="px-4">
          <Pressable
            onPress={() => setPassModalVisible(true)}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="flex-row items-center justify-between py-3.5"
          >
            <View className="flex-row items-center">
              <QRPassIcon color="#18181b" />
              <Text className="text-sm font-bold text-zinc-900 ml-3">My Library Pass QR</Text>
            </View>
            <ChevronRightIcon color="#71717a" />
          </Pressable>

          {onOpenCollections && (
            <Pressable
              onPress={onOpenCollections}
              style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
              className="flex-row items-center justify-between py-3.5"
            >
              <View className="flex-row items-center">
                <CollectionsBookIcon color="#18181b" />
                <Text className="text-sm font-bold text-zinc-900 ml-3">Collections</Text>
              </View>
              <ChevronRightIcon color="#71717a" />
            </Pressable>
          )}

          <Pressable
            onPress={() => setReadLaterModalVisible(true)}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="flex-row items-center justify-between py-3.5"
          >
            <View className="flex-row items-center">
              <BookmarkOutlineIcon color="#18181b" />
              <Text className="text-sm font-bold text-zinc-900 ml-3">Read Later</Text>
            </View>
            <ChevronRightIcon color="#71717a" />
          </Pressable>

          <Pressable
            onPress={() => setReviewsModalVisible(true)}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="flex-row items-center justify-between py-3.5"
          >
            <View className="flex-row items-center">
              <HistoryClockIcon color="#18181b" />
              <Text className="text-sm font-bold text-zinc-900 ml-3">Ratings History</Text>
            </View>
            <ChevronRightIcon color="#71717a" />
          </Pressable>
        </View>

        {/* Divider Line 2 (Exact Same Length as Divider Line 1) */}
        <View className="mx-5 h-[1px] bg-zinc-200 my-3" />

        {/* Terms & Conditions + Log Out */}
        <View className="px-4">
          <Pressable
            onPress={() => setTermsModalVisible(true)}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="flex-row items-center justify-between py-3.5"
          >
            <View className="flex-row items-center">
              <TermsDocIcon color="#18181b" />
              <Text className="text-sm font-bold text-zinc-900 ml-3">
                Terms and Conditions
              </Text>
            </View>
            <ChevronRightIcon color="#71717a" />
          </Pressable>

          <Pressable
            onPress={() => AuthService.signOut()}
            style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }]}
            className="flex-row items-center py-3.5"
          >
            <LogoutArrowCircleIcon color="#dc2626" />
            <Text className="text-sm font-bold text-red-600 ml-3">Log Out</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Read Later Modal */}
      <Modal
        visible={readLaterModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setReadLaterModalVisible(false)}
      >
        <Pressable
          onPress={() => setReadLaterModalVisible(false)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md"
          >
            <View className="mb-3 items-start">
              <Pressable
                onPress={() => setReadLaterModalVisible(false)}
                className="w-10 h-10 rounded-full bg-white items-center justify-center"
              >
                <CloseXIcon color="#09090b" />
              </Pressable>
            </View>

            <View className="bg-white rounded-xl p-5 max-h-[75%]">
              <Text className="text-lg font-extrabold text-zinc-950 tracking-tight mb-3">
                Read Later ({readLaterBooks.length})
              </Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {readLaterBooks.length === 0 ? (
                  <Text className="text-xs text-zinc-400 py-8 text-center">
                    No books saved yet. Tap the bookmark icon on any shelf book to save it.
                  </Text>
                ) : (
                  readLaterBooks.map((book, idx) => {
                    const isAvailable = book.status === 'on_shelf';
                    return (
                      <Pressable
                        key={book.id}
                        onPress={() => {
                          setReadLaterModalVisible(false);
                          setSelectedBook(book);
                        }}
                        className={`flex-row items-center justify-between py-3 ${
                          idx > 0 ? 'border-t border-zinc-100' : ''
                        } ${isAvailable ? '' : 'opacity-55'}`}
                      >
                        <View
                          className={`w-2.5 h-2.5 rounded-full mr-3 ${
                            isAvailable ? 'bg-emerald-600' : 'bg-zinc-300'
                          }`}
                        />
                        <View className="flex-1 mr-3">
                          <Text
                            numberOfLines={1}
                            className={`text-sm font-bold ${
                              isAvailable ? 'text-zinc-950' : 'text-zinc-500'
                            }`}
                          >
                            {book.title}
                          </Text>
                          <Text numberOfLines={1} className="text-xs text-zinc-500 mt-0.5">
                            by {book.author} • {book.category}
                          </Text>
                        </View>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            ReadLaterService.toggle(book.id);
                          }}
                          hitSlop={8}
                          className="p-1.5 mr-1"
                        >
                          <BookmarkFilledIcon color="#09090b" />
                        </Pressable>
                        <ChevronRightIcon color="#71717a" />
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Reviews History Modal */}
      <Modal
        visible={reviewsModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setReviewsModalVisible(false)}
      >
        <Pressable
          onPress={() => setReviewsModalVisible(false)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md"
          >
            <View className="mb-3 items-start">
              <Pressable
                onPress={() => setReviewsModalVisible(false)}
                className="w-10 h-10 rounded-full bg-white items-center justify-center"
              >
                <CloseXIcon color="#09090b" />
              </Pressable>
            </View>

            <View className="bg-white rounded-xl p-5 max-h-[75%]">
              <Text className="text-lg font-extrabold text-zinc-950 tracking-tight mb-3">
                Ratings History ({userReviews.length})
              </Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {userReviews.length === 0 ? (
                  <Text className="text-xs text-zinc-400 py-8 text-center">
                    No ratings submitted yet. Rate any book from your Collections timeline.
                  </Text>
                ) : (
                  userReviews.map(({ book, review }, idx) => (
                    <Pressable
                      key={`${book.id}-${review.id}`}
                      onPress={() => {
                        setReviewsModalVisible(false);
                        setSelectedBook(book);
                      }}
                      className={`py-3 ${idx > 0 ? 'border-t border-zinc-100' : ''}`}
                    >
                      <View className="flex-row items-center justify-between">
                        <Text className="text-sm font-bold text-zinc-950 flex-1 pr-2" numberOfLines={1}>
                          {book.title}
                        </Text>
                        <Text className="text-[11px] font-mono text-zinc-400">
                          {formatShortSlashDate(review.createdAt)}
                        </Text>
                      </View>
                      <View className="flex-row items-center mt-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <View key={star} className="mr-0.5">
                            <StarIcon filled={star <= review.rating} />
                          </View>
                        ))}
                        <Text className="text-[11px] text-zinc-500 ml-1.5">
                          {review.rating}/5
                        </Text>
                      </View>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Terms and Conditions Modal */}
      <Modal
        visible={termsModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setTermsModalVisible(false)}
      >
        <Pressable
          onPress={() => setTermsModalVisible(false)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md"
          >
            <View className="mb-3 items-start">
              <Pressable
                onPress={() => setTermsModalVisible(false)}
                className="w-10 h-10 rounded-full bg-white items-center justify-center"
              >
                <CloseXIcon color="#09090b" />
              </Pressable>
            </View>

            <View className="bg-white rounded-xl p-5">
              <Text className="text-lg font-extrabold text-zinc-950 tracking-tight mb-3">
                Terms and Conditions
              </Text>
              <Text className="text-xs text-zinc-600 leading-5 mb-2">
                1. Borrowed books are issued for a standard 21-day lending window and must be returned at the circulation desk.
              </Text>
              <Text className="text-xs text-zinc-600 leading-5 mb-2">
                2. QR borrow and return requests require physical verification and librarian approval before status updates finalize.
              </Text>
              <Text className="text-xs text-zinc-600 leading-5">
                3. Reviews and comments submitted by students are subject to campus library moderation guidelines.
              </Text>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Student Pass QR Modal (Works 100% Offline) */}
      <Modal
        visible={passModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setPassModalVisible(false)}
      >
        <Pressable
          onPress={() => setPassModalVisible(false)}
          className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
        >
          <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-sm">
            <View className="mb-3 items-start">
              <Pressable
                onPress={() => setPassModalVisible(false)}
                className="w-10 h-10 rounded-full bg-white items-center justify-center"
              >
                <CloseXIcon color="#09090b" />
              </Pressable>
            </View>

            <View className="bg-white rounded-xl p-6 items-center">
              <Text className="text-lg font-extrabold text-zinc-950 tracking-tight">
                Student Library Pass
              </Text>
              <Text className="text-xs text-zinc-500 mt-0.5 text-center">
                Show this QR at the desk for offline checkout
              </Text>

              <View className="bg-white p-4 rounded-xl border border-zinc-200 my-5">
                <Svg
                  width={180}
                  height={180}
                  viewBox={`0 0 ${studentQrMatrix.size} ${studentQrMatrix.size}`}
                >
                  <Rect
                    x="0"
                    y="0"
                    width={studentQrMatrix.size}
                    height={studentQrMatrix.size}
                    fill="#ffffff"
                  />
                  {studentQrMatrix.modules.map((rowArr, r) =>
                    rowArr.map((cell, c) =>
                      cell ? (
                        <Rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width={1}
                          height={1}
                          fill="#09090b"
                        />
                      ) : null
                    )
                  )}
                </Svg>
              </View>

              <Text className="text-base font-extrabold text-zinc-950">
                {user?.name || 'Guest Student'}
              </Text>
              <Text className="text-xs font-semibold text-zinc-500 mt-0.5">
                {user?.studentId || 'STU-9921'} • {user?.department || 'CSE'}
              </Text>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Book Details Modal */}
      <BookDetailModal
        visible={!!selectedBook}
        book={
          selectedBook
            ? allBooks.find((b) => b.id === selectedBook.id) || selectedBook
            : null
        }
        onClose={() => setSelectedBook(null)}
      />
    </View>
  );
};
