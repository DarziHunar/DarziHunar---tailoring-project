import React, { useState } from 'react';
import { View, Text, Platform, Pressable, ActivityIndicator } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useBoard } from './Dispatch';
import { Title } from './Atelier';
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
async function maps() {
  if (!token || Platform.OS === 'web') return;
  try {
    const sdk = (await import('@rnmapbox/maps')).default;
    await sdk.setAccessToken(token);
    return sdk;
  } catch {
    return;
  }
}
const located = (s: Shop) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude);
const point = (s: Shop) => [Number(s.longitude), Number(s.latitude)];
function Overview() {
  const { data = [], error, load, loading } = useBoard<Shop[]>('shops');
  const [sdk, install] = useState<Awaited<ReturnType<typeof maps>>>(),
    [selected, choose] = useState<number>(),
    [failed, fail] = useState(false);
  React.useEffect(() => {
    let active = true;
    void maps().then((value) => {
      if (active) install(() => value);
    });
    return () => {
      active = false;
    };
  }, []);
  const places = data.filter(located);
  const selectedShop = data.find((s) => s.id === selected);
  const focus =
    selectedShop && located(selectedShop) ? selectedShop : places.length === 1 ? places[0] : undefined;
  const coords = places.map(point);
  const bounds = {
    ne: [Math.max(...coords.map((p) => p[0])), Math.max(...coords.map((p) => p[1]))],
    sw: [Math.min(...coords.map((p) => p[0])), Math.min(...coords.map((p) => p[1]))],
    paddingLeft: 42,
    paddingTop: 42,
    paddingBottom: 42,
    paddingRight: 42,
  };
  return (
    <View style={{ gap: 10 }}>
      <Title label="Shop locations" caption="Saved shop coordinates only. Select a marker or shop below." />
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          choose(undefined);
          fail(false);
          void load();
        }}
      >
        <Text style={{ padding: 10, color: C.wine, fontWeight: '700' }}>Show all · Refresh</Text>
      </Pressable>
      {loading && <ActivityIndicator color={C.wine} />}
      {!!error && <Text>{error}</Text>}
      {!sdk || failed ? (
        <Text style={{ color: C.muted }}>
          Map unavailable. Check the native Mapbox build, public token and connection. Saved coordinates are
          listed below.
        </Text>
      ) : places.length > 0 ? (
        <View style={{ height: 325, borderRadius: 18, overflow: 'hidden' }}>
          <sdk.MapView
            style={{ flex: 1 }}
            styleURL={sdk.StyleURL.Street}
            onMapLoadingError={() => fail(true)}
          >
            <sdk.Camera
              key={focus?.id ?? 'all'}
              {...(focus ? { centerCoordinate: point(focus), zoomLevel: 13 } : { bounds, maxZoomLevel: 15 })}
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
                    backgroundColor: s.id === selected ? C.gold : C.wine,
                  }}
                />
              </sdk.PointAnnotation>
            ))}
          </sdk.MapView>
        </View>
      ) : (
        !loading && <Text>No stored shop locations.</Text>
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
      {data.map((s) => (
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
