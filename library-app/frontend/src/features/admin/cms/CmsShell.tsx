import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UserProfile } from '../../../types';
import { LazyAdminCmsHome } from './index';

interface CmsShellProps {
  user: UserProfile;
  onSignOut: () => void;
}

/** Plain wrapper for editors and club owners: they only have the content screens. */
export const CmsShell: React.FC<CmsShellProps> = ({ user, onSignOut }) => {
  const insets = useSafeAreaInsets();
  const top = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);
  return (
    <View className="flex-1 bg-appBg" style={{ paddingTop: top }}>
      <View className="flex-row items-center justify-between px-4 pb-2">
        <Text className="text-sm text-slate-600" numberOfLines={1}>{`${user.name || user.email} (${user.role.replace('_', ' ')})`}</Text>
        <Pressable testID="cms-logout" onPress={onSignOut}>
          <Text className="text-sm font-bold text-rose-600">Log out</Text>
        </Pressable>
      </View>
      <React.Suspense fallback={<Text className="p-4 text-sm text-slate-500">Loading...</Text>}>
        <LazyAdminCmsHome uid={user.uid} role={user.role as 'editor' | 'club_owner'} clubId={user.clubId} onExit={() => undefined} />
      </React.Suspense>
    </View>
  );
};
