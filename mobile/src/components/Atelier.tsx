import { ownGesture } from './SwipeTabs';
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, AppState, Platform, ScrollView, TextInput } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, {
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
} from 'react-native-reanimated';
import { addNotificationReceivedListener } from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { notificationsService } from '../services/notificationService';
import { C } from '../theme/colors';
export function Title({ label, caption }: { label: string; caption?: string }) {
  return (
    <View style={{ marginVertical: 12, gap: 4 }}>
      <Text style={{ fontWeight: '800', fontSize: 19, color: C.wine, letterSpacing: -0.4 }}>{label}</Text>
      {!!caption && <Text style={{ color: C.muted, lineHeight: 19, fontSize: 13 }}>{caption}</Text>}
    </View>
  );
}
export function Wordmark({ large = false }: { large?: boolean }) {
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <Animated.Text
        entering={FadeInDown.duration(410).reduceMotion(ReduceMotion.System)}
        style={{ fontSize: large ? 36 : 26, fontWeight: '800', color: C.wine, letterSpacing: -1.1 }}
      >
        DarziHunar<Text style={{ color: C.gold }}>.</Text>
      </Animated.Text>
      <Animated.View
        entering={ZoomIn.delay(150).duration(380).reduceMotion(ReduceMotion.System)}
        style={{ height: 2, backgroundColor: C.gold, width: '36%', marginTop: 4 }}
      />
    </View>
  );
}
export function Fold({
  title,
  defaultOpen = false,
  children,
}: React.PropsWithChildren<{ title: string; defaultOpen?: boolean }>) {
  const [open, set] = useState(defaultOpen);
  // Whitespace from a formatted call site must never become a native View child.
  const panels = React.Children.map(children, (child) =>
    typeof child === 'string' ? (
      child.trim() ? (
        <Text style={{ color: C.text }}>{child}</Text>
      ) : null
    ) : typeof child === 'number' ? (
      <Text>{child}</Text>
    ) : (
      child
    ),
  );
  return (
    <Animated.View
      layout={LinearTransition.duration(180).reduceMotion(ReduceMotion.System)}
      style={{ marginVertical: 8 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => set(!open)}
        style={{
          padding: 14,
          borderRadius: 14,
          backgroundColor: C.cream,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Text style={{ flex: 1, fontWeight: '700', color: C.wine }}>{title}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={C.wine} />
      </Pressable>
      {open && (
        <Animated.View
          entering={FadeInDown.duration(160).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
        >
          {panels}
        </Animated.View>
      )}
    </Animated.View>
  );
}
export function FilterBar({
  query,
  search,
  options,
  active,
  choose,
  hint = 'Search',
}: {
  query: string;
  search: (q: string) => void;
  options: string[];
  active: string;
  choose: (s: string) => void;
  hint?: string;
}) {
  return (
    <View onTouchStart={ownGesture} style={{ gap: 10, marginBottom: 14 }}>
      <View
        style={{
          backgroundColor: C.card,
          borderRadius: 16,
          paddingHorizontal: 13,
          borderWidth: 1,
          borderColor: C.border,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Icon name="magnify" color={C.wine} size={21} />
        <TextInput
          value={query}
          onChangeText={search}
          style={{ flex: 1, minHeight: 46, color: C.text }}
          placeholder={hint}
          placeholderTextColor={C.muted}
          accessibilityLabel={hint}
        />
        {!!query && (
          <Pressable onPress={() => search('')} hitSlop={9} accessibilityLabel="Clear search">
            <Icon name="close" size={20} color={C.wine} />
          </Pressable>
        )}
      </View>
      {!!options.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {['All', ...options].map((x) => (
            <Pressable
              key={x}
              accessibilityRole="button"
              accessibilityState={{ selected: active === x }}
              onPress={() => choose(x)}
              style={{
                paddingVertical: 11,
                paddingHorizontal: 15,
                borderRadius: 22,
                backgroundColor: active === x ? C.wine : C.cream,
              }}
            >
              <Text style={{ color: active === x ? 'white' : C.wine, fontWeight: '700', fontSize: 13 }}>
                {x.replaceAll('_', ' ')}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
export function Bell({ open }: { open: () => void }) {
  const { accessToken } = useAuth();
  const [count, set] = useState(0);
  useEffect(() => {
    if (!accessToken) return;
    let alive = true,
      busy = false;
    async function sync() {
      if (busy || !alive) return;
      busy = true;
      try {
        const result = await notificationsService.unread(accessToken!);
        if (alive) set(result.count || 0);
      } catch {
        /* Keep the last known count offline. */
      } finally {
        busy = false;
      }
    }
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void sync();
    }, 45000);
    const job = requestAnimationFrame(() => void sync());
    const event = Platform.OS !== 'web' ? addNotificationReceivedListener(() => void sync()) : null;
    const resumed = AppState.addEventListener('change', (s) => {
      if (s === 'active') void sync();
    });
    return () => {
      alive = false;
      clearInterval(timer);
      cancelAnimationFrame(job);
      event?.remove();
      resumed.remove();
    };
  }, [accessToken]);
  return (
    <Pressable
      accessibilityLabel={'Notifications, ' + count + ' unread'}
      accessibilityRole="button"
      onPress={open}
      style={{
        height: 44,
        width: 44,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.card,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Icon name="bell-outline" size={22} color={C.wine} />
      {count > 0 && (
        <Animated.Text
          entering={ZoomIn.reduceMotion(ReduceMotion.System)}
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            borderRadius: 11,
            minWidth: 19,
            padding: 3,
            textAlign: 'center',
            backgroundColor: C.wine,
            fontSize: 11,
            fontWeight: '700',
            color: 'white',
          }}
        >
          {count > 99 ? '99+' : count}
        </Animated.Text>
      )}
    </Pressable>
  );
}
