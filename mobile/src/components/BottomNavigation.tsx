import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, { ZoomIn, ReduceMotion } from 'react-native-reanimated';
import { C } from '../theme/colors';
import type { MainTab } from '../types/navigation';
const tabs = [
  ['home', 'Home', 'home-outline'],
  ['explore', 'Explore', 'compass-outline'],
  ['orders', 'Orders', 'shopping-outline'],
  ['measurements', 'My fit', 'tape-measure'],
  ['profile', 'Profile', 'account-outline'],
] as const;
export default function BottomNavigation({
  activeTab,
  onNavigate,
}: {
  activeTab: MainTab;
  onNavigate: (t: MainTab) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        paddingVertical: 7,
        backgroundColor: C.card,
        borderTopColor: C.border,
        borderTopWidth: 1,
      }}
    >
      {tabs.map(([tab, label, icon]) => {
        const selected = activeTab === tab;
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab}
            onPress={() => onNavigate(tab)}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              paddingVertical: 3,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            })}
          >
            <View style={{ alignItems: 'center', justifyContent: 'center', width: 48, height: 32 }}>
              {selected && (
                <Animated.View
                  entering={ZoomIn.duration(260).reduceMotion(ReduceMotion.System)}
                  style={{
                    position: 'absolute',
                    backgroundColor: C.cream,
                    borderRadius: 16,
                    width: 48,
                    height: 32,
                  }}
                />
              )}
              <Icon name={icon} size={22} color={selected ? C.wine : C.muted} />
            </View>
            <Text
              style={{
                fontSize: 11,
                color: selected ? C.wine : C.muted,
                fontWeight: selected ? '800' : '500',
                marginTop: 3,
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
