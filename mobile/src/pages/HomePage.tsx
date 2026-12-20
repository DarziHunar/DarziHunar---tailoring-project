import { LookPhoto } from '../components/LookPhoto';
import { ownGesture } from '../components/SwipeTabs';
import { Bell, Wordmark } from '../components/Atelier';
import { useReducedMotion } from 'react-native-reanimated';
import Reveal from '../components/Reveal';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useState } from 'react';
import { Image, RefreshControl, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BottomNavigation from '../components/BottomNavigation';
import { Ask } from '../components/ChatAssistant';
import { categories, creations } from '../data/homeData';
import { tailorService } from '../services/tailorService';
import type { TailorProfile } from '../services/tailorService';
import type { MainTab } from '../types/navigation';
import { C } from '../theme/colors';
import { homeStyles as s } from './home.styles';

type CategoryItem = (typeof categories)[number];
type TailorItem = TailorProfile;
type CreationItem = (typeof creations)[number];
type Props = {
  locationLabel?: string;
  displayName?: string | null;
  onOpenCategory: (category: CategoryItem) => void;
  onViewAllTailors: () => void;
  onOpenTailor: (tailor: TailorItem) => void;
  onOpenCreation: (creation: CreationItem) => void;
  onNavigateTab: (tab: MainTab) => void;
  onNotifications: () => void;
};

export default function HomePage({
  locationLabel,
  displayName,
  onOpenCategory,
  onViewAllTailors,
  onOpenTailor,
  onOpenCreation,
  onNavigateTab,
  onNotifications,
}: Props) {
  const [liveTailors, setLiveTailors] = useState<TailorItem[]>([]);
  const [tailorsLoading, setTailorsLoading] = useState(true);
  const [welcomeVisible, setWelcomeVisible] = useState(true);
  const [refresh, request] = useState(0);
  const [failed, fail] = useState(false);
  const reduce = useReducedMotion();
  const gallery = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, go] = useState(0);
  const slide = (i: number) => {
    go(i);
    gallery.current?.scrollTo({ x: i * 178, animated: !reduce });
  };

  useEffect(() => {
    let active = true;
    tailorService
      .list()
      .then((result) => {
        if (active) setLiveTailors(Array.isArray(result) ? result : []);
      })
      .catch((error) => {
        console.warn('Could not load live tailors:', error);
        if (active) fail(true);
      })
      .finally(() => {
        if (active) setTailorsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refresh > 0 && tailorsLoading}
            onRefresh={() => {
              setTailorsLoading(true);
              fail(false);
              request((x) => x + 1);
            }}
          />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.page,
          { maxWidth: 850, width: '100%', alignSelf: 'center', paddingBottom: 80 },
        ]}
      >
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Wordmark />
            <Text numberOfLines={1} style={s.tagline}>
              {locationLabel || 'CUSTOM TAILORING'}
            </Text>
          </View>
          <Bell open={onNotifications} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => onNavigateTab('explore')}
          style={[s.search, { gap: 12 }]}
        >
          <MaterialCommunityIcons name="magnify" size={22} color={C.wine} />
          <Text style={{ color: C.muted, flex: 1 }}>Explore styles and local tailors</Text>
          <MaterialCommunityIcons name="arrow-top-right" color={C.gold} size={18} />
        </Pressable>
        {welcomeVisible && (
          <View style={{ borderRadius: 23, marginBottom: 24, overflow: 'hidden', backgroundColor: C.wine }}>
            <View style={{ width: '100%', aspectRatio: 2, maxHeight: 230, overflow: 'hidden' }}>
              <Image
                source={require('../../assets/images/craft.png')}
                accessibilityLabel="Hand-embroidered burgundy kurta with tailoring tools"
                resizeMode="cover"
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
              />
            </View>
            <View style={{ padding: 17, gap: 7 }}>
              <Text style={{ color: '#F5D5AF', fontSize: 12, fontWeight: '600' }}>
                Welcome, {displayName?.split(' ')[0] || 'there'}
              </Text>
              <Text style={{ fontWeight: '800', fontSize: 23, color: 'white' }}>Made to your measure</Text>
              <Text style={{ lineHeight: 19, color: '#FDEDF2' }}>
                Save your measurements and try a style in 360°.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => onNavigateTab('measurements')}
                style={{
                  marginTop: 5,
                  alignSelf: 'flex-start',
                  paddingHorizontal: 18,
                  paddingVertical: 12,
                  borderRadius: 24,
                  backgroundColor: C.cream,
                }}
              >
                <Text style={{ fontWeight: '800', color: C.wine }}>Open fit studio →</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setWelcomeVisible(false)}
              accessibilityLabel="Dismiss"
              hitSlop={6}
              style={{
                position: 'absolute',
                top: 9,
                right: 9,
                backgroundColor: '#FFFFFFEC',
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MaterialCommunityIcons name="close" size={18} color={C.wine} />
            </Pressable>
          </View>
        )}
        <View style={s.heading}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Who is it for?</Text>
            <Text style={s.subtitle}>Explore garments by collection</Text>
          </View>
        </View>
        <View style={s.grid}>
          {categories.map((item, index) => (
            <Reveal key={item.name} delay={index * 45} style={{ width: '48%', flexGrow: 1 }}>
              <Pressable
                key={item.name}
                style={({ pressed }) => [
                  s.category,
                  {
                    width: '100%',
                    borderRadius: 20,
                    backgroundColor: pressed ? C.cream : C.card,
                    transform: [{ scale: pressed ? 0.97 : 1 }],
                  },
                ]}
                onPress={() => onOpenCategory(item)}
              >
                <View
                  style={{
                    height: 50,
                    backgroundColor: ['#F8E9E7', '#EAECEE', '#F1EBF7', '#FAEFD9'][index],
                    marginBottom: 10,
                    borderRadius: 13,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <MaterialCommunityIcons
                    name={(['hanger', 'bow-tie', 'tshirt-crew-outline', 'baby-face-outline'] as const)[index]}
                    size={32}
                    color={C.wine}
                  />
                </View>
                <View style={s.categoryTitleRow}>
                  <Text style={s.categoryName}>{item.name}</Text>
                  <MaterialCommunityIcons name="arrow-top-right" color={C.gold} size={15} />
                </View>
                <Text style={s.categoryDetail}>{item.detail}</Text>
              </Pressable>
            </Reveal>
          ))}
        </View>

        <View style={s.heading}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Local studios</Text>
            <Text style={s.subtitle}>Meet the hands behind the craft</Text>
          </View>
          <Pressable onPress={onViewAllTailors}>
            <Text style={s.viewAll}>View all ↗</Text>
          </Pressable>
        </View>
        {failed && (
          <Pressable
            onPress={() => {
              setTailorsLoading(true);
              fail(false);
              request((x) => x + 1);
            }}
            style={{ padding: 12 }}
          >
            <Text style={{ color: C.wine }}>Directory unavailable · Try again</Text>
          </Pressable>
        )}
        {tailorsLoading ? (
          <Text style={{ color: C.muted, paddingVertical: 16 }}>Loading tailor listings…</Text>
        ) : failed && !liveTailors.length ? null : liveTailors.length === 0 ? (
          <View
            style={{
              backgroundColor: C.card,
              borderColor: C.border,
              borderWidth: 1,
              borderRadius: 16,
              padding: 16,
              marginBottom: 12,
            }}
          >
            <Text style={{ color: C.text, fontWeight: '700' }}>No published tailor listings yet</Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 5 }}>
              Tailors who publish their shop profile and enable orders will appear here.
            </Text>
          </View>
        ) : (
          liveTailors.slice(0, 4).map((tailor) => (
            <Pressable
              key={tailor.id}
              style={s.tailor}
              onPress={() => onOpenTailor(tailor)}
              accessibilityRole="button"
              accessibilityLabel={`View ${tailor.shopName}`}
            >
              <View style={s.tailorIcon}>
                <Text style={{ fontSize: 26 }}>✂</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.tailorName}>{tailor.shopName}</Text>
                <Text style={s.rating}>
                  ★ {Number(tailor.rating || 0).toFixed(1)} · {tailor.verified ? 'Verified' : 'Tailor'}
                </Text>
                <Text style={s.tailorNote}>
                  {tailor.specialization ||
                    (tailor.categories || []).slice(0, 2).join(', ') ||
                    'Custom tailoring'}
                </Text>
              </View>
              <Text style={s.chevron}>›</Text>
            </Pressable>
          ))
        )}

        <View style={s.heading}>
          <View>
            <Text style={s.title}>Style notes</Text>
            <Text style={s.subtitle}>Inspiration, crafted with care</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          {[
            [-1, 'chevron-left'],
            [1, 'chevron-right'],
          ].map(([n, icon]) => (
            <Pressable
              key={n}
              onPress={() => slide((index + Number(n) + creations.length) % creations.length)}
              accessibilityLabel={n === 1 ? 'Next design' : 'Previous design'}
              style={{ padding: 8, backgroundColor: C.cream, borderRadius: 22 }}
            >
              <MaterialCommunityIcons
                name={icon as 'chevron-left' | 'chevron-right'}
                size={22}
                color={C.wine}
              />
            </Pressable>
          ))}
        </View>
        <ScrollView
          onTouchStart={ownGesture}
          horizontal
          ref={gallery}
          snapToInterval={178}
          decelerationRate="fast"
          onMomentumScrollEnd={(e) =>
            go(Math.max(0, Math.min(creations.length - 1, Math.round(e.nativeEvent.contentOffset.x / 178))))
          }
          showsHorizontalScrollIndicator={false}
        >
          {creations.map((item, index) => (
            <View key={`${item.name}-${index}`} style={s.creation}>
              <Pressable onPress={() => onOpenCreation(item)} accessibilityLabel={`View ${item.name}`}>
                <LookPhoto label={item.name} tile={item.tile} />
              </Pressable>
              <Text style={s.creationName}>{item.name}</Text>
              <Text style={s.creationHint}>{item.category}</Text>
              <Pressable style={s.detailsButton} onPress={() => onOpenCreation(item)}>
                <Text style={s.detailsButtonText}>Details →</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </ScrollView>

      <Ask floating />
      <BottomNavigation activeTab="home" onNavigate={onNavigateTab} />
    </SafeAreaView>
  );
}
