import React, { useState } from 'react';
import { View, Text, Platform, useWindowDimensions, Pressable, ActivityIndicator } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useBoard } from './Dispatch';
import { Title, FilterBar } from './Atelier';
import { C } from '../theme/colors';

type Shop = {
  id: number;
  shopName: string;
  fullName: string;
  verified: boolean;
  acceptingOrders: boolean;
  specialization?: string;
  latitude: number | null;
  longitude: number | null;
};
const token = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;
export async function maps() {
  if (!token || Platform.OS === 'web') return;
  try {
    // Literal dependency stays in the main Metro graph. Initialise only on a map screen.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sdk = (require('@rnmapbox/maps') as typeof import('@rnmapbox/maps')).default;
    await sdk.setAccessToken(token);
    return sdk;
  } catch {
    return;
  }
}
const located = (s: Shop) =>
  Number.isFinite(s.latitude) &&
  Number.isFinite(s.longitude) &&
  Math.abs(Number(s.latitude)) <= 90 &&
  Math.abs(Number(s.longitude)) <= 180;
const point = (s: Shop) => [Number(s.longitude), Number(s.latitude)];
function Overview() {
  const { data = [], error, load, loading } = useBoard<Shop[]>('shops');
  const { height } = useWindowDimensions();
  const [attempt, retry] = useState(0);
  const [ready, loaded] = useState(false);
  const [sdk, install] = useState<Awaited<ReturnType<typeof maps>>>(),
    [selected, choose] = useState<number>(),
    [failed, fail] = useState(false);
  React.useEffect(() => {
    let active = true;
    void maps().then((value) => {
      if (active) {
        install(() => value);
        fail(!value);
      }
    });
    return () => {
      active = false;
    };
  }, [attempt]);
  const [filter, change] = useState('All'),
    [query, search] = useState('');
  const filtered = data.filter(
    (s) =>
      [s.shopName, s.fullName, s.specialization]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (filter === 'All' ||
        (filter === 'Verified'
          ? s.verified
          : filter === 'Paused'
            ? !s.acceptingOrders
            : filter === 'Missing location'
              ? !located(s)
              : !s.verified)),
  );
  const places = filtered.filter(located);
  const selectedShop = filtered.find((s) => s.id === selected);
  const focus =
    selectedShop && located(selectedShop) ? selectedShop : places.length === 1 ? places[0] : undefined;
  const coords = places.map(point);
  const bounds = coords.length
    ? {
        ne: [Math.max(...coords.map((p) => p[0])), Math.max(...coords.map((p) => p[1]))],
        sw: [Math.min(...coords.map((p) => p[0])), Math.min(...coords.map((p) => p[1]))],
        paddingLeft: 42,
        paddingTop: 42,
        paddingBottom: 42,
        paddingRight: 42,
      }
    : undefined;
  return (
    <View style={{ gap: 10 }}>
      <Title label="Shop locations" caption="Saved shop coordinates only. Select a marker or shop below." />
      <FilterBar
        hint="Find a shop or tailor"
        query={query}
        search={search}
        active={filter}
        choose={change}
        options={['Verified', 'Under review', 'Paused', 'Missing location']}
      />
      <Text style={{ color: C.muted }}>
        {places.length} mapped · {filtered.length - places.length} missing · Saved locations only
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          choose(undefined);
          change('All');
          search('');
          fail(false);
          loaded(false);
          retry((n) => n + 1);
          void load();
        }}
      >
        <Text style={{ padding: 10, color: C.wine, fontWeight: '700' }}>Show all · Refresh</Text>
      </Pressable>
      {loading && <ActivityIndicator color={C.wine} />}
      {!!error && <Text>{error}</Text>}
      {!failed && !ready && <ActivityIndicator accessibilityLabel="Loading shop map" color={C.wine} />}
      {failed ? (
        <Text style={{ color: C.muted }}>
          Map unavailable. Check the native Mapbox build, public token and connection. Saved coordinates are
          listed below.
        </Text>
      ) : sdk ? (
        <View
          style={{
            height: Math.min(470, Math.max(240, height * 0.43)),
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          <sdk.MapView
            key={attempt}
            zoomEnabled
            scrollEnabled
            style={{ flex: 1 }}
            styleURL={sdk.StyleURL.Street}
            onDidFinishLoadingMap={() => loaded(true)}
            onMapLoadingError={(event) => {
              if (!event?.type || event.type === 'style') fail(true);
            }}
          >
            <sdk.Camera
              key={focus?.id ?? JSON.stringify(bounds) ?? 'world'}
              {...(focus
                ? { centerCoordinate: point(focus), zoomLevel: 13 }
                : bounds
                  ? { bounds, maxZoomLevel: 15 }
                  : { zoomLevel: 1 })}
              animationDuration={400}
            />
            {places.map((s) => (
              <sdk.PointAnnotation
                key={String(s.id)}
                id={'shop-' + s.id}
                coordinate={point(s)}
                onSelected={() => choose(s.id)}
              >
                <View
                  collapsable={false}
                  style={{
                    width: 24,
                    height: 24,
                    borderColor: 'white',
                    borderWidth: 3,
                    borderRadius: 12,
                    backgroundColor: s.id === selected ? C.gold : s.verified ? C.wine : C.muted,
                  }}
                />
              </sdk.PointAnnotation>
            ))}
          </sdk.MapView>
        </View>
      ) : null}
      {!loading && !error && !places.length && <Text>No shops with valid coordinates yet.</Text>}
      {!!places.length && (
        <Text style={{ color: C.muted }}>Burgundy · Verified Grey · Under review Gold · Selected</Text>
      )}
      {selectedShop && (
        <View style={{ backgroundColor: C.cream, borderRadius: 16, padding: 16 }}>
          <Text style={{ color: C.wine, fontWeight: '800' }}>
            {selectedShop.shopName} · {selectedShop.fullName}
          </Text>
          <Text style={{ marginTop: 6 }}>
            {[
              selectedShop.specialization,
              selectedShop.verified ? 'Verified' : 'Under review',
              selectedShop.acceptingOrders ? 'Accepting orders' : 'Paused',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      )}
      {filtered.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => choose(s.id)}
          accessibilityRole="button"
          style={{ backgroundColor: 'white', padding: 14, borderRadius: 12 }}
        >
          <Text style={{ fontWeight: '700', color: C.wine }}>{s.shopName}</Text>
          <Text style={{ color: C.muted }}>
            {located(s)
              ? point(s)
                  .reverse()
                  .map((v) => v.toFixed(5))
                  .join(', ')
              : 'Location missing'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function ShopMap() {
  const { user } = useAuth();
  return user?.role === 'ADMIN' ? <Overview /> : null;
}
