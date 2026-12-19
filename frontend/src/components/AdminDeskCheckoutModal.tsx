import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  Platform,
  ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { LibraryApiService } from '../services/api';
import { LendingService } from '../services/lendingService';
import { Book } from '../types';
import { getReadableShelfName } from '../utils/shelfUtils';

let CameraViewComponent: any = null;
let useCameraPermissionsHook: any = null;
if (Platform.OS !== 'web') {
  try {
    const cam = require('expo-camera');
    CameraViewComponent = cam.CameraView;
    useCameraPermissionsHook = cam.useCameraPermissions;
  } catch {
    // Fallback to manual entry if camera unavailable
  }
}

interface AdminDeskCheckoutModalProps {
  visible: boolean;
  onClose: () => void;
}

interface ScannedStudentInfo {
  studentId: string;
  name: string;
  department: string;
}

interface QueuedDeskBook {
  book: Book;
  copyId?: string;
}

const BackIcon: React.FC<{ color?: string }> = ({ color = '#09090b' }) => (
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

const CheckIcon: React.FC<{ color?: string }> = ({ color = '#15803d' }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 13l4 4L19 7"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const AdminDeskCheckoutModal: React.FC<AdminDeskCheckoutModalProps> = ({
  visible,
  onClose
}) => {
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);

  const camPermTuple = useCameraPermissionsHook ? useCameraPermissionsHook() : [null, () => {}];
  const permission = camPermTuple[0];
  const requestPermission = camPermTuple[1];

  const [scanMode, setScanMode] = useState<'student' | 'book'>('student');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [studentInput, setStudentInput] = useState('');
  const [bookInput, setBookInput] = useState('');

  const [student, setStudent] = useState<ScannedStudentInfo | null>(null);
  const [queuedBooks, setQueuedBooks] = useState<QueuedDeskBook[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const resetAll = () => {
    setStudent(null);
    setQueuedBooks([]);
    setStudentInput('');
    setBookInput('');
    setErrorMsg(null);
    setSuccessMsg(null);
    setScanMode('student');
    setCameraOpen(false);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleStudentPayload = (raw: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed?.studentId) {
          setStudent({
            studentId: String(parsed.studentId).toUpperCase(),
            name: String(parsed.name || parsed.studentId),
            department: String(parsed.department || 'Campus Member')
          });
          setStudentInput('');
          setCameraOpen(false);
          setScanMode('book');
          return;
        }
      } catch {
        // Fall through to ID parsing
      }
    }

    setStudent({
      studentId: trimmed.toUpperCase(),
      name: trimmed.toUpperCase(),
      department: 'Manual Entry'
    });
    setStudentInput('');
    setCameraOpen(false);
    setScanMode('book');
  };

  const handleBookPayload = async (raw: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    let clean = raw.trim();
    if (!clean) return;

    if (clean.startsWith('{')) {
      try {
        const parsed = JSON.parse(clean);
        if (parsed?.id) clean = String(parsed.id);
      } catch {
        // Ignore parse errors
      }
    }

    setIsBusy(true);
    try {
      const matched = await LibraryApiService.getBookById(clean);
      if (!matched) {
        setErrorMsg(`No book found for "${clean}".`);
        return;
      }

      const exactCopy = matched.copies?.find(
        (c) => c.copyId.toUpperCase() === clean.toUpperCase()
      );
      const avail =
        typeof matched.availableCount === 'number'
          ? matched.availableCount
          : matched.status === 'on_shelf'
          ? 1
          : 0;

      if (avail <= 0 || (exactCopy && exactCopy.status !== 'on_shelf')) {
        setErrorMsg(`"${matched.title}" (${exactCopy?.copyId || clean}) is not available on shelf.`);
        return;
      }

      const targetKey = exactCopy?.copyId || matched.id;
      setQueuedBooks((prev) => {
        if (prev.some((q) => (q.copyId || q.book.id) === targetKey)) return prev;
        return [...prev, { book: matched, copyId: exactCopy?.copyId }];
      });
      setBookInput('');
      setCameraOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to look up book.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleIssueAll = async () => {
    if (!student || queuedBooks.length === 0 || isBusy) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      for (const item of queuedBooks) {
        if (LendingService.directIssueBook) {
          await LendingService.directIssueBook(
            item.book,
            student.studentId,
            student.name,
            item.copyId
          );
        }
      }
      const issuedCount = queuedBooks.length;
      setSuccessMsg(
        `Issued ${issuedCount} book${issuedCount === 1 ? '' : 's'} to ${student.name} (${student.studentId}).`
      );
      setQueuedBooks([]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to issue books.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <View className="flex-1 bg-appBg">
        {/* Header */}
        <View
          style={{ paddingTop: safeTop + 14 }}
          className="px-5 pb-4 bg-white border-b border-zinc-200 flex-row items-center justify-between"
        >
          <View className="flex-row items-center">
            <Pressable
              onPress={handleClose}
              hitSlop={10}
              className="w-11 h-11 rounded-full bg-zinc-100 items-center justify-center mr-3"
            >
              <BackIcon color="#09090b" />
            </Pressable>
            <View>
              <Text className="text-lg font-extrabold text-zinc-950 tracking-tight">
                Desk Checkout (2-QR)
              </Text>
              <Text className="text-xs text-zinc-500">
                Scan Student Pass QR + Book QR over Ethernet
              </Text>
            </View>
          </View>
        </View>

        <ScrollView
          className="flex-1 px-5 pt-5"
          contentContainerStyle={{ paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Camera Scanner Drawer (Native) */}
          {cameraOpen && Platform.OS !== 'web' && CameraViewComponent && (
            <View className="h-64 rounded-xl overflow-hidden bg-black mb-5 relative">
              {permission?.granted ? (
                <CameraViewComponent
                  style={{ width: '100%', height: '100%' }}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={(e: { data: string }) => {
                    if (!e?.data) return;
                    if (scanMode === 'student') {
                      handleStudentPayload(e.data);
                    } else {
                      handleBookPayload(e.data);
                    }
                  }}
                />
              ) : (
                <View className="flex-1 items-center justify-center p-5">
                  <Text className="text-xs text-white text-center mb-3">
                    Camera permission required to scan QRs at the desk.
                  </Text>
                  <Pressable
                    onPress={requestPermission}
                    className="bg-white px-4 py-2 rounded-lg"
                  >
                    <Text className="text-xs font-bold text-zinc-950">Grant Camera</Text>
                  </Pressable>
                </View>
              )}

              <Pressable
                onPress={() => setCameraOpen(false)}
                className="absolute top-3 right-3 bg-zinc-950/80 px-3 py-1.5 rounded-full"
              >
                <Text className="text-[11px] font-bold text-white">Close Camera</Text>
              </Pressable>
            </View>
          )}

          {/* Step 1: Student Verification */}
          <View className="bg-white rounded-xl p-4 mb-4">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                1. Student Pass QR
              </Text>
              {student && (
                <Pressable onPress={() => setStudent(null)}>
                  <Text className="text-xs font-bold text-zinc-500">Change</Text>
                </Pressable>
              )}
            </View>

            {student ? (
              <View className="bg-emerald-50 rounded-xl p-3.5 flex-row items-center justify-between">
                <View>
                  <Text className="text-sm font-extrabold text-zinc-950">{student.name}</Text>
                  <Text className="text-xs text-zinc-600 mt-0.5">
                    {student.studentId} • {student.department}
                  </Text>
                </View>
                <CheckIcon color="#15803d" />
              </View>
            ) : (
              <View>
                <View className="flex-row items-center mb-2.5">
                  <TextInput
                    value={studentInput}
                    onChangeText={setStudentInput}
                    placeholder="Enter Student ID (e.g. STU-9921)"
                    placeholderTextColor="#a1a1aa"
                    autoCapitalize="characters"
                    className="flex-1 bg-zinc-100 rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 mr-2"
                  />
                  <Pressable
                    onPress={() => handleStudentPayload(studentInput)}
                    className="bg-zinc-950 px-4 py-2.5 rounded-xl"
                  >
                    <Text className="text-xs font-bold text-white">Set</Text>
                  </Pressable>
                </View>

                {Platform.OS !== 'web' && (
                  <Pressable
                    onPress={() => {
                      setScanMode('student');
                      setCameraOpen(true);
                    }}
                    className="bg-zinc-100 py-2.5 rounded-xl items-center"
                  >
                    <Text className="text-xs font-bold text-zinc-900">Scan Student QR</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>

          {/* Step 2: Book QRs */}
          <View className="bg-white rounded-xl p-4 mb-4">
            <Text className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-3">
              2. Book Copy QR ({queuedBooks.length})
            </Text>

            <View className="flex-row items-center mb-2.5">
              <TextInput
                value={bookInput}
                onChangeText={setBookInput}
                placeholder="Enter Copy ID (e.g. CLRS-1)"
                placeholderTextColor="#a1a1aa"
                autoCapitalize="characters"
                className="flex-1 bg-zinc-100 rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 mr-2"
              />
              <Pressable
                onPress={() => handleBookPayload(bookInput)}
                className="bg-zinc-950 px-4 py-2.5 rounded-xl"
              >
                <Text className="text-xs font-bold text-white">Add</Text>
              </Pressable>
            </View>

            {Platform.OS !== 'web' && (
              <Pressable
                onPress={() => {
                  setScanMode('book');
                  setCameraOpen(true);
                }}
                className="bg-zinc-100 py-2.5 rounded-xl items-center mb-3"
              >
                <Text className="text-xs font-bold text-zinc-900">Scan Book QR</Text>
              </Pressable>
            )}

            {queuedBooks.map((item, idx) => (
              <View
                key={item.copyId || item.book.id}
                className={`flex-row items-center justify-between py-2.5 ${
                  idx > 0 ? 'border-t border-zinc-100' : ''
                }`}
              >
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-zinc-950" numberOfLines={1}>
                    {item.book.title}
                  </Text>
                  <Text className="text-xs text-zinc-500">
                    {item.copyId || item.book.id} • {getReadableShelfName(item.book.shelfId)}
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    setQueuedBooks((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <Text className="text-xs font-bold text-red-600">Remove</Text>
                </Pressable>
              </View>
            ))}
          </View>

          {errorMsg && (
            <View className="bg-red-50 rounded-xl p-3.5 mb-4">
              <Text className="text-xs font-bold text-red-700">{errorMsg}</Text>
            </View>
          )}

          {successMsg && (
            <View className="bg-emerald-50 rounded-xl p-3.5 mb-4">
              <Text className="text-xs font-bold text-emerald-800">{successMsg}</Text>
            </View>
          )}

          <Pressable
            onPress={handleIssueAll}
            disabled={!student || queuedBooks.length === 0 || isBusy}
            className={`py-4 rounded-xl items-center justify-center ${
              student && queuedBooks.length > 0 && !isBusy ? 'bg-zinc-950' : 'bg-zinc-300'
            }`}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text className="text-sm font-bold text-white">
                Issue Books ({queuedBooks.length})
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
};
