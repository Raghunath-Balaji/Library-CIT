import React from 'react';
import { Text, View } from 'react-native';

/** Placeholder for a phase that is not built yet. A lane replaces its placeholder in lanes/vN.ts. */
export const ComingIn: React.FC<{ phase: string; name: string }> = ({ phase, name }) => (
  <View className="flex-1 bg-white p-4">
    <Text className="text-base font-bold text-slate-900">{name}</Text>
    <Text testID="coming-in" className="text-sm text-slate-500 mt-2">{`Coming in phase ${phase}`}</Text>
  </View>
);
