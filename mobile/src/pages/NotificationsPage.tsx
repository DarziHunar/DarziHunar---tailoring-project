import { FilterBar, Fold } from '../components/Atelier';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import {
  AppState,
  Platform,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { addNotificationReceivedListener } from 'expo-notifications';
import Reveal from '../components/Reveal';
import { PushOptions } from '../components/PushOptions';
import React, { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { notificationsService, type AppNotification } from '../services/notificationService';
import { Alert } from '../utils/appAlert';
import { C } from '../theme/colors';

const group = (type: string) =>
  /^ADMIN_/.test(type)
    ? 'Operations'
    : /PAYMENT|REFUND/.test(type)
      ? 'Payments'
      : /ORDER|QUOTE|SUPPORT|DELIVERY/.test(type)
        ? 'Orders'
        : /REVIEW/.test(type)
          ? 'Reviews'
          : 'Updates';
const icons = {
  Operations: 'briefcase-outline',
  Orders: 'shopping-outline',
  Reviews: 'star-outline',
  Payments: 'wallet-outline',
  Updates: 'bullhorn-outline',
} as const;
type Props = { onItem: (item: AppNotification) => void; onBack: () => void };
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

export default function NotificationsPage({ onBack, onItem }: Props) {
  const { accessToken, user } = useAuth();
  const [query, search] = useState(''),
    [section, choose] = useState('All');
  const [problem, report] = useState(false);
  const [unread, count] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const busy = React.useRef(false);
  const load = useCallback(async () => {
    if (!accessToken || busy.current) return;
    busy.current = true;
    try {
      const [rows, total] = await Promise.all([
        notificationsService.list(accessToken),
        notificationsService.unread(accessToken),
      ]);
      setItems(rows);
      count(total.count ?? rows.filter((r) => !r.readAt).length);
      report(false);
    } catch (error) {
      report(true);
      Alert.alert('Notifications unavailable', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      busy.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken]);

  useEffect(() => {
    const task = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(task);
  }, [load]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = addNotificationReceivedListener(() => {
      void load();
    });
    const foreground = AppState.addEventListener('change', (s) => {
      if (s === 'active') void load();
    });
    return () => {
      foreground.remove();
      subscription.remove();
    };
  }, [load]);
  const markRead = async (item: AppNotification) => {
    if (!accessToken || item.readAt) return;
    try {
      await notificationsService.markRead(item.id, accessToken);
      count((n) => Math.max(0, n - 1));
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry,
        ),
      );
    } catch (error) {
      Alert.alert(
        'Could not update notification',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  const markAllRead = async () => {
    if (!accessToken || busy.current) return;
    busy.current = true;
    try {
      await notificationsService.markAllRead(accessToken);
      count(0);
      setItems((current) =>
        current.map((entry) => ({ ...entry, readAt: entry.readAt || new Date().toISOString() })),
      );
    } catch (error) {
      Alert.alert(
        'Could not update notifications',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  };
  const visible = items.filter(
    (n) =>
      (section === 'All' || (section === 'Unread' ? !n.readAt : section === group(n.type))) &&
      [n.title, n.body].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: 17, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable accessibilityLabel="Back" onPress={onBack} hitSlop={12}>
          <Icon name="arrow-left" color={C.wine} size={24} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 21, fontWeight: '800', color: C.wine }}>Notifications</Text>
          <Text style={{ color: C.muted }}>{unread} unread</Text>
        </View>
        <Pressable disabled={!unread} onPress={markAllRead} hitSlop={9}>
          <Text style={{ fontWeight: '700', color: unread ? C.wine : C.muted }}>Mark all read</Text>
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 32,
          width: '100%',
          maxWidth: 760,
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
      >
        {accessToken && Platform.OS !== 'web' && (
          <Fold title="Phone alerts & delivery test">
            <PushOptions token={accessToken} />
          </Fold>
        )}
        <FilterBar
          query={query}
          search={search}
          hint="Search your inbox"
          options={[
            'Unread',
            ...(user?.role === 'ADMIN' ? ['Operations'] : []),
            'Orders',
            'Payments',
            'Reviews',
            'Updates',
          ]}
          active={section}
          choose={choose}
        />
        {loading ? (
          <ActivityIndicator color={C.wine} />
        ) : problem ? (
          <Pressable onPress={load}>
            <Text style={{ color: C.wine }}>Unable to refresh. Tap to retry.</Text>
          </Pressable>
        ) : !visible.length ? (
          <View style={{ paddingVertical: 44, alignItems: 'center', gap: 12 }}>
            <Icon name="bell-check-outline" size={41} color={C.gold} />
            <Text style={{ fontWeight: '800', fontSize: 18, color: C.wine }}>
              {items.length ? 'No matching messages' : 'You’re all caught up'}
            </Text>
            <Text style={{ color: C.muted }}>
              {items.length
                ? 'Change the filter or clear your search.'
                : 'Quotes and order updates will appear here.'}
            </Text>
          </View>
        ) : (
          visible.map((item, i) => (
            <Reveal key={item.id} delay={Math.min(i, 4) * 30}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void markRead(item);
                  if (item.data?.orderId) onItem(item);
                }}
                style={({ pressed }) => ({
                  backgroundColor: pressed ? C.cream : C.card,
                  padding: 15,
                  borderRadius: 19,
                  marginBottom: 10,
                  borderWidth: 1,
                  borderColor: item.readAt ? C.border : '#C9969D',
                  gap: 12,
                  flexDirection: 'row',
                })}
              >
                <View
                  style={{
                    backgroundColor: item.readAt ? C.bg : C.cream,
                    width: 40,
                    height: 40,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 14,
                  }}
                >
                  <Icon name={icons[group(item.type)]} size={20} color={C.wine} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ fontSize: 12, color: C.muted }}>
                    {item.readAt ? '' : '●  '}
                    {dateLabel(item.createdAt)}
                  </Text>
                  <Text style={{ color: C.wine, fontWeight: item.readAt ? '600' : '800', fontSize: 16 }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: C.text, lineHeight: 21 }}>{item.body}</Text>
                  {!!item.data?.orderId && (
                    <Text style={{ color: C.wine, fontWeight: '700' }}>View order →</Text>
                  )}
                </View>
              </Pressable>
            </Reveal>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
