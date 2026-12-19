import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle } from 'react-native-svg';
import { Book, CareerRoadmap } from '../types';
import {
  AIChatMessage,
  AIRoadmapService,
  DEFAULT_WELCOME_MESSAGE
} from '../services/aiRoadmapService';
import { AuthService } from '../services/authService';
import { RichChatText } from './RichChatText';
import { PastelBookCoverIcon, getPastelBookTheme } from './CollectionBookCardModal';
import { BookDetailModal } from './BookDetailModal';
import { getReadableShelfName } from '../utils/shelfUtils';

interface AIRoadmapChatModalProps {
  visible: boolean;
  books: Book[];
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
  onClose: () => void;
  onRoadmapAdded?: (roadmap: CareerRoadmap) => void;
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

const SendIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Path
      d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const BrainBronzeIcon: React.FC<{ color?: string }> = ({ color = '#9A5B25' }) => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9.5 4.5a3 3 0 0 0-5.2 2.1A3.2 3.2 0 0 0 3 9.2a3.2 3.2 0 0 0 1 2.4 3.3 3.3 0 0 0 .5 5.4A3.1 3.1 0 0 0 9.5 19.5V4.5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M14.5 4.5a3 3 0 0 1 5.2 2.1 3.2 3.2 0 0 1 1.3 2.6 3.2 3.2 0 0 1-1 2.4 3.3 3.3 0 0 1-.5 5.4 3.1 3.1 0 0 1-5 2.5V4.5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 4.5v15M9.5 9.5h-2M14.5 9.5h2M9.5 14h-1.5M14.5 14h1.5"
      stroke={color}
      strokeWidth={1.4}
      strokeLinecap="round"
    />
  </Svg>
);

const STARTER_PROMPTS = [
  'Create a 5-step Embedded AI roadmap',
  'How should I study Operating Systems?',
  'Build a Backend Engineering study plan'
];

export const AIRoadmapChatModal: React.FC<AIRoadmapChatModalProps> = ({
  visible,
  books,
  pendingPrompt,
  onConsumePendingPrompt,
  onClose,
  onRoadmapAdded
}) => {
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);
  const scrollRef = useRef<any>(null);

  const [messages, setMessages] = useState<AIChatMessage[]>([DEFAULT_WELCOME_MESSAGE]);
  const [historyLoadedFor, setHistoryLoadedFor] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [detailBook, setDetailBook] = useState<Book | null>(null);

  const findMentionedBooks = (text: string): Book[] => {
    const lower = text.toLowerCase();
    return books
      .filter((b) => b.title.length >= 5 && lower.includes(b.title.toLowerCase()))
      .slice(0, 3);
  };

  const currentStudentId = AuthService.getCurrentUser()?.studentId || 'guest';

  useEffect(() => {
    let active = true;
    AIRoadmapService.loadChatHistory(currentStudentId).then((loaded) => {
      if (active) {
        setMessages(loaded);
        setHistoryLoadedFor(currentStudentId);
      }
    });
    return () => {
      active = false;
    };
  }, [currentStudentId, visible]);

  const updateAndPersistMessages = (
    updater: (prev: AIChatMessage[]) => AIChatMessage[]
  ) => {
    setMessages((prev) => {
      const next = updater(prev);
      AIRoadmapService.saveChatHistory(next, currentStudentId);
      return next;
    });
  };

  const handleClearChat = async () => {
    const reset = await AIRoadmapService.clearChatHistory(currentStudentId);
    setMessages(reset);
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || isSending) return;

    const userMsg: AIChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed
    };

    const nextHistory = [...messages, userMsg];
    updateAndPersistMessages(() => nextHistory);
    if (!overrideText) setInput('');
    setIsSending(true);

    try {
      const reply = await AIRoadmapService.sendMessage(nextHistory, books);
      const assistantMsg: AIChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: reply.text,
        proposedRoadmap: reply.roadmap,
        roadmapDecision: null
      };
      updateAndPersistMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      updateAndPersistMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err?.message || 'Unable to reach AI mentor right now. Please try again.'
        }
      ]);
    } finally {
      setIsSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  const handleAcceptRoadmap = async (msgId: string, roadmap: CareerRoadmap) => {
    await AuthService.saveCustomRoadmap?.(roadmap);
    updateAndPersistMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, roadmapDecision: 'accepted' } : m))
    );
    onRoadmapAdded?.(roadmap);
  };

  useEffect(() => {
    if (visible && pendingPrompt && pendingPrompt.trim() && historyLoadedFor === currentStudentId) {
      const promptToRun = pendingPrompt.trim();
      onConsumePendingPrompt?.();
      handleSend(promptToRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pendingPrompt, historyLoadedFor, currentStudentId]);

  const handleDismissRoadmap = (msgId: string) => {
    updateAndPersistMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, roadmapDecision: 'dismissed' } : m))
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 bg-appBg"
      >
        {/* Top Header */}
        <View
          style={{ paddingTop: safeTop + 10 }}
          className="px-5 pb-3.5 bg-white border-b border-zinc-200 flex-row items-center justify-between"
        >
          <View className="flex-row items-center">
            <Pressable
              onPress={onClose}
              hitSlop={10}
              className="w-10 h-10 rounded-full bg-zinc-100 items-center justify-center mr-3"
            >
              <BackIcon color="#09090b" />
            </Pressable>
            <View>
              <View className="flex-row items-center">
                <BrainBronzeIcon color="#9A5B25" />
                <Text className="text-base font-extrabold text-zinc-950 ml-2 tracking-tight">
                  AI Study Mentor
                </Text>
              </View>
              <Text className="text-[11px] text-zinc-500 mt-0.5">
                Study Q&A • Custom Roadmap Builder
              </Text>
            </View>
          </View>

          {messages.length > 1 && (
            <Pressable
              onPress={handleClearChat}
              hitSlop={8}
              className="px-3 py-1.5 rounded-full bg-zinc-100"
            >
              <Text className="text-xs font-bold text-red-600">Erase</Text>
            </Pressable>
          )}
        </View>

        {/* Chat Thread */}
        <ScrollView
          ref={scrollRef}
          className="flex-1 px-4 pt-4"
          contentContainerStyle={{ paddingBottom: 24 }}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 1 && (
            <View className="mb-4">
              <Text className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                Try asking
              </Text>
              <View className="flex-row flex-wrap">
                {STARTER_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => handleSend(prompt)}
                    className="bg-white border border-zinc-200 rounded-full px-3.5 py-2 mr-2 mb-2"
                  >
                    <Text className="text-xs font-semibold text-zinc-800">{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const mentionedBooks = !isUser ? findMentionedBooks(msg.text) : [];
            return (
              <View key={msg.id} className={`mb-5 ${isUser ? 'items-end' : 'items-stretch'}`}>
                {isUser ? (
                  <View
                    style={{
                      backgroundColor: '#9A5B25',
                      borderRadius: 22,
                      borderTopWidth: 1,
                      borderLeftWidth: 1,
                      borderTopColor: '#F3CFA0',
                      borderLeftColor: '#E8B87E'
                    }}
                    className="max-w-[82%] px-4 py-3"
                  >
                    <RichChatText text={msg.text} isUser={true} />
                  </View>
                ) : (
                  <View className="w-full">
                    <RichChatText text={msg.text} isUser={false} />
                  </View>
                )}

                {/* Interactable Library Book Cards detected in AI reply */}
                {mentionedBooks.map((book) => {
                  const avail =
                    typeof book.availableCount === 'number'
                      ? book.availableCount
                      : book.status === 'on_shelf'
                      ? 1
                      : 0;
                  return (
                    <Pressable
                      key={`${msg.id}-book-${book.id}`}
                      onPress={() => setDetailBook(book)}
                      className="w-full bg-white rounded-xl p-3.5 mt-2.5 border border-zinc-200 flex-row items-center"
                    >
                      <PastelBookCoverIcon
                        title={book.title}
                        theme={getPastelBookTheme(book.title.length % 3)}
                        size="md"
                      />
                      <View className="flex-1 ml-3 pr-2">
                        <Text className="text-xs font-extrabold text-zinc-950" numberOfLines={1}>
                          {book.title}
                        </Text>
                        <Text className="text-[11px] text-zinc-500 mt-0.5" numberOfLines={1}>
                          {getReadableShelfName(book.shelfId)} • {avail} avail
                        </Text>
                      </View>
                      <View className="bg-zinc-950 px-3 py-1.5 rounded-lg">
                        <Text className="text-[10px] font-bold text-white">Open ›</Text>
                      </View>
                    </Pressable>
                  );
                })}

                {/* Inline Proposed Roadmap Card */}
                {msg.proposedRoadmap && (
                  <View className="w-full bg-white rounded-xl p-4 mt-3 border border-zinc-200">
                    <View className="flex-row items-center justify-between mb-1.5">
                      <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Generated Roadmap • {msg.proposedRoadmap.department}
                      </Text>
                      <Text className="text-[10px] font-bold text-zinc-600">
                        {msg.proposedRoadmap.milestones.length} steps
                      </Text>
                    </View>

                    <Text className="text-base font-extrabold text-zinc-950 leading-snug">
                      {msg.proposedRoadmap.title}
                    </Text>
                    <Text className="text-xs text-zinc-500 mt-0.5 mb-3">
                      {msg.proposedRoadmap.subtitle}
                    </Text>

                    {msg.proposedRoadmap.milestones.map((m, idx) => (
                      <View key={m.id} className="flex-row items-start mb-1.5">
                        <Text className="text-[11px] font-extrabold text-zinc-400 w-5">
                          {idx + 1}.
                        </Text>
                        <Text className="flex-1 text-xs font-semibold text-zinc-800">
                          {m.title}
                        </Text>
                      </View>
                    ))}

                    <View className="h-[1px] bg-zinc-100 my-3" />

                    {msg.roadmapDecision === 'accepted' ? (
                      <View className="flex-row items-center justify-between bg-emerald-50 rounded-lg px-3.5 py-2.5">
                        <Text className="text-xs font-bold text-emerald-800">
                          Added to your Roadmaps
                        </Text>
                        <Pressable
                          onPress={() => onRoadmapAdded?.(msg.proposedRoadmap!)}
                          className="bg-emerald-700 px-3 py-1 rounded-md"
                        >
                          <Text className="text-[11px] font-bold text-white">Open</Text>
                        </Pressable>
                      </View>
                    ) : msg.roadmapDecision === 'dismissed' ? (
                      <Text className="text-xs font-medium text-zinc-400">
                        Skipped — tell me what you would like to change.
                      </Text>
                    ) : (
                      <View>
                        <Text className="text-xs font-bold text-zinc-900 mb-2.5">
                          Do you want to add this roadmap?
                        </Text>
                        <View className="flex-row">
                          <Pressable
                            onPress={() => handleAcceptRoadmap(msg.id, msg.proposedRoadmap!)}
                            className="flex-1 bg-emerald-700 py-2.5 rounded-lg items-center mr-2"
                          >
                            <Text className="text-xs font-bold text-white">Yes, Add Roadmap</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => handleDismissRoadmap(msg.id)}
                            className="px-4 py-2.5 bg-zinc-100 rounded-lg items-center"
                          >
                            <Text className="text-xs font-bold text-zinc-700">No</Text>
                          </Pressable>
                        </View>
                      </View>
                    )}
                  </View>
                )}
              </View>
            );
          })}

          {isSending && (
            <View className="items-start mb-3">
              <View className="bg-white rounded-xl px-4 py-3 flex-row items-center">
                <ActivityIndicator size="small" color="#09090b" />
                <Text className="text-xs font-medium text-zinc-500 ml-2">Thinking...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Bottom Input Bar */}
        <View
          style={{ paddingBottom: Math.max(insets.bottom, 14) }}
          className="px-4 pt-3 bg-white border-t border-zinc-200 flex-row items-center"
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask a study question or request a roadmap..."
            placeholderTextColor="#a1a1aa"
            multiline
            className="flex-1 bg-zinc-100 rounded-xl px-4 py-2.5 text-sm text-zinc-950 max-h-24 mr-2.5"
          />
          <Pressable
            onPress={() => handleSend()}
            disabled={!input.trim() || isSending}
            className={`w-11 h-11 rounded-xl items-center justify-center ${
              input.trim() && !isSending ? 'bg-zinc-950' : 'bg-zinc-300'
            }`}
          >
            <SendIcon color="#ffffff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BookDetailModal
        visible={!!detailBook}
        book={detailBook ? books.find((b) => b.id === detailBook.id) || detailBook : null}
        onClose={() => setDetailBook(null)}
      />
    </Modal>
  );
};
