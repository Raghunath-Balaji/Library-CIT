import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, TextInput, Keyboard, Platform } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';

export type NavTab = 'home' | 'collections' | 'roadmaps' | 'explore' | 'scanner';
export type AdminNavTab = 'home' | 'catalog' | 'reshelve' | 'profile';

interface BottomNavBarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onSubmitAIChat?: (prompt: string) => void;
}

interface AdminBottomNavBarProps {
  currentTab: AdminNavTab;
  onSelectTab: (tab: AdminNavTab) => void;
  pendingCount?: number;
}

const ACTIVE_COLOR = '#9A5B25';
const INACTIVE_COLOR = '#71717a';
const ICON_STROKE = 1.5;

// Slim, corporate SVG icons (outlined when inactive, filled near-black when active)
const HomeIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3.5 9.5L12 3l8.5 6.5V19.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V9.5z"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    {active && (
      <Path
        d="M9.5 21v-5.5h5V21"
        stroke="#ffffff"
        strokeWidth={ICON_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </Svg>
);

const CollectionsIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6.5 2.5H19.5v19H6.5A2 2 0 0 1 4.5 19.5v-15a2 2 0 0 1 2-2z"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Path
      d="M4.5 19A2 2 0 0 1 6.5 17H19.5"
      stroke={active ? '#ffffff' : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9 7.5h6.5M9 11h4.5"
      stroke={active ? '#ffffff' : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
    />
  </Svg>
);

const ScannerIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3.5 7.5V5a1.5 1.5 0 0 1 1.5-1.5h2.5M16.5 3.5H19A1.5 1.5 0 0 1 20.5 5v2.5M20.5 16.5V19a1.5 1.5 0 0 1-1.5 1.5h-2.5M7.5 20.5H5A1.5 1.5 0 0 1 3.5 19v-2.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Rect
      x="7.5"
      y="7.5"
      width="9"
      height="9"
      rx="1.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
  </Svg>
);

const ProfileIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Path
      d="M19.5 20.5v-1.5a4 4 0 0 0-4-4h-7a4 4 0 0 0-4 4v1.5z"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Circle
      cx="12"
      cy="7.5"
      r="3.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
  </Svg>
);

const BinderIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Rect
      x="6.5"
      y="3.5"
      width="12.5"
      height="15.5"
      rx="1.8"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Path
      d="M4.5 7.5v11a2 2 0 0 0 2 2H16"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
    />
    {active && (
      <Path d="M10 8.5h5.5M10 12h4" stroke="#ffffff" strokeWidth={ICON_STROKE} strokeLinecap="round" />
    )}
  </Svg>
);

const RoadmapsIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Rect
      x="3.5"
      y="4"
      width="5.5"
      height="5.5"
      rx="1.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Rect
      x="15"
      y="14.5"
      width="5.5"
      height="5.5"
      rx="1.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Path
      d="M9 6.75h3.5a2 2 0 0 1 2 2v6.5a2 2 0 0 0 2 2H15M15 17.25h-2.5a2 2 0 0 1-2-2v-3"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
    />
  </Svg>
);

const ExploreIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Circle
      cx="12"
      cy="12"
      r="8.5"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Path
      d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5 4.5-1.9z"
      stroke={active ? '#ffffff' : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinejoin="round"
      fill={active ? '#ffffff' : 'none'}
    />
  </Svg>
);

const BrainBronzeIcon: React.FC<{ color?: string; size?: number }> = ({
  color = '#9A5B25',
  size = 19
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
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

const SendArrowIcon: React.FC<{ color?: string }> = ({ color = '#ffffff' }) => (
  <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 19V5M5 12l7-7 7 7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  currentTab,
  onSelectTab,
  onSubmitAIChat
}) => {
  const [chatInput, setChatInput] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const tabs: { id: NavTab; label: string; icon: React.FC<{ active: boolean }> }[] = [
    { id: 'home', label: 'Home', icon: HomeIcon },
    { id: 'collections', label: 'Collections', icon: CollectionsIcon },
    { id: 'roadmaps', label: 'Roadmaps', icon: RoadmapsIcon },
    { id: 'explore', label: 'Explore', icon: ExploreIcon },
    { id: 'scanner', label: 'Scan QR', icon: ScannerIcon }
  ];

  const handleSendPrompt = () => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setChatInput('');
    setIsFocused(false);
    Keyboard.dismiss();
    onSubmitAIChat?.(trimmed);
  };

  const isDockedAboveKeyboard = isFocused && keyboardHeight > 0;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        bottom: isDockedAboveKeyboard ? keyboardHeight + 10 : 22,
        left: 16,
        right: 16,
        alignItems: 'center',
        zIndex: 1000
      }}
    >
      <View
        pointerEvents="auto"
        style={{ borderRadius: isDockedAboveKeyboard ? 9999 : 44 }}
        className="bg-white border border-zinc-200 w-full max-w-md overflow-hidden"
      >
        {/* Top Storey: Inline AI Chat Box (sticks alone above keyboard when focused) */}
        <View
          style={{ height: isDockedAboveKeyboard ? 56 : 66 }}
          className="flex-row items-center px-7"
        >
          <BrainBronzeIcon color="#9A5B25" size={19} />
          <TextInput
            value={chatInput}
            onChangeText={setChatInput}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setTimeout(() => setIsFocused(false), 120)}
            onSubmitEditing={handleSendPrompt}
            returnKeyType="send"
            placeholder="Ask AI to study or build a roadmap..."
            placeholderTextColor="#a1a1aa"
            className="flex-1 ml-3 text-sm font-medium text-zinc-950"
          />
          {isFocused && (
            <Pressable
              onPress={handleSendPrompt}
              disabled={!chatInput.trim()}
              hitSlop={8}
              className={`w-8 h-8 rounded-full items-center justify-center ml-2 ${
                chatInput.trim() ? 'bg-zinc-950' : 'bg-zinc-200'
              }`}
            >
              <SendArrowIcon color={chatInput.trim() ? '#ffffff' : '#a1a1aa'} />
            </Pressable>
          )}
        </View>

        {!isDockedAboveKeyboard && (
          <>
            {/* Inset Thin Separator Line (Does not touch edges) */}
            <View className="mx-8 h-[1px] bg-zinc-200" />

            {/* Bottom Storey: Navigation Tabs (66px height for generous headroom) */}
            <View style={{ height: 66 }} className="flex-row items-center justify-around px-5">
              {tabs.map((tab) => {
                const isActive = currentTab === tab.id;
                const Icon = tab.icon;

                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => onSelectTab(tab.id)}
                    hitSlop={16}
                    style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                    className="flex-col items-center justify-center px-1.5 bg-transparent"
                  >
                    <Icon active={isActive} />
                    <Text
                      style={isActive ? { color: '#9A5B25' } : undefined}
                      className={`text-[10px] mt-1 tracking-tight ${
                        isActive ? 'font-bold' : 'text-zinc-500 font-medium'
                      }`}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>
    </View>
  );
};

// Admin-specific Desk Clipboard Icon (outlined when inactive, filled when active)
const DeskClipboardIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 5H7a1.5 1.5 0 0 0-1.5 1.5v12.5A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V6.5A1.5 1.5 0 0 0 17 5h-2"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? ACTIVE_COLOR : 'none'}
    />
    <Rect
      x="9"
      y="3.2"
      width="6"
      height="3.6"
      rx="1"
      stroke={active ? ACTIVE_COLOR : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      fill={active ? '#ffffff' : 'none'}
    />
    <Path
      d="M9.2 12.2l2 2 3.8-4"
      stroke={active ? '#ffffff' : INACTIVE_COLOR}
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const AdminBottomNavBar: React.FC<AdminBottomNavBarProps> = ({
  currentTab,
  onSelectTab,
  pendingCount = 0
}) => {
  const tabs: { id: AdminNavTab; label: string; icon: React.FC<{ active: boolean }> }[] = [
    { id: 'home', label: 'Home', icon: HomeIcon },
    { id: 'catalog', label: 'Catalog', icon: CollectionsIcon },
    { id: 'reshelve', label: 'Reshelve', icon: DeskClipboardIcon },
    { id: 'profile', label: 'Profile', icon: ProfileIcon }
  ];

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        bottom: 24,
        left: 16,
        right: 16,
        alignItems: 'center',
        zIndex: 1000
      }}
    >
      <View
        pointerEvents="auto"
        className="flex-row items-center justify-around bg-white px-3 py-3 rounded-full border border-zinc-200 w-full max-w-md"
      >
        {tabs.map((tab) => {
          const isActive = currentTab === tab.id;
          const Icon = tab.icon;

          return (
            <Pressable
              key={tab.id}
              onPress={() => onSelectTab(tab.id)}
              hitSlop={16}
              style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
              className="flex-col items-center justify-center py-2 px-3 bg-transparent relative"
            >
              <View className="relative">
                <Icon active={isActive} />
                {tab.id === 'reshelve' && pendingCount > 0 && (
                  <View
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -8,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 8
                    }}
                    className="bg-red-600 items-center justify-center px-1"
                  >
                    <Text className="text-[9px] font-black text-white">{pendingCount}</Text>
                  </View>
                )}
              </View>
              <Text
                style={isActive ? { color: '#9A5B25' } : undefined}
                className={`text-[10px] mt-1 tracking-tight ${
                  isActive ? 'font-bold' : 'text-zinc-500 font-medium'
                }`}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};
