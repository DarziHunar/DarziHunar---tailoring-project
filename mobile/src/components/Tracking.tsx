import React, { useEffect, useState, useRef } from 'react';
import { View, Text, Pressable, Modal, AppState, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/api';
import { C } from '../theme/colors';

type Fix = { latitude: number; longitude: number; measuredAt: string; accuracy: number };
type Snapshot = {
  stage: string;
  leg: string;
  active: boolean;
  partner?: string;
  position?: Fix;
  from: string;
  to: string;
  version: string;
};
const route = (id: number) => '/dispatch/jobs/' + id;
function useActive() {
  const [active, set] = useState(AppState.currentState === 'active' || AppState.currentState == null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => set(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}
function Action({ title, run }: { title: string; run: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={run}
      style={{ backgroundColor: C.wine, borderRadius: 16, padding: 13, marginVertical: 8 }}
    >
      <Text style={{ textAlign: 'center', fontWeight: '700', color: 'white' }}>{title}</Text>
    </Pressable>
  );
}
export function DriverLocation({ id }: { id: number }) {
  const { accessToken } = useAuth(),
    active = useActive();
  const [sharing, set] = useState(false),
    [message, status] = useState('');
  useEffect(() => {
    if (!active || !sharing || !accessToken) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>,
      last = 0;
    let abort: AbortController;
    const tick = async () => {
      abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 30000);
      try {
        // Verify the assignment before every single-shot fix, including on foreground return.
        const board = await apiRequest<{ active: boolean }>(route(id) + '/sharing', {
          token: accessToken,
          signal: abort.signal,
        });
        if (stopped) return;
        if (!board.active) {
          set(false);
          status('Assignment ended.');
          return;
        }
        if (!(await Location.getForegroundPermissionsAsync()).granted) {
          if (!stopped) {
            set(false);
            status('Allow location in Settings.');
          }
          return;
        }
        if (stopped) return;
        const { coords, timestamp } = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (stopped) return;
        if (abort.signal.aborted) throw Error();
        if (
          coords.accuracy == null ||
          coords.accuracy > 200 ||
          timestamp <= last ||
          Date.now() - timestamp > 60000
        )
          throw Error();
        await apiRequest(route(id) + '/position', {
          method: 'PATCH',
          token: accessToken,
          signal: abort.signal,
          body: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            measuredAt: Math.trunc(timestamp),
          },
        });
        last = timestamp;
        if (!stopped) status('Location shared · ' + new Date(timestamp).toLocaleTimeString());
      } catch (e) {
        if (stopped) return;
        if (e instanceof ApiError && [401, 403, 404, 409].includes(e.status)) {
          set(false);
          status('Sharing stopped. Refresh jobs.');
          return;
        }
        status('GPS or connection unavailable. Retrying…');
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) timer = setTimeout(tick, 12000);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      abort.abort();
    };
  }, [sharing, id, accessToken, active]);
  return (
    <View>
      <Text style={{ color: C.muted }}>
        Only share with this customer and dispatch while this job screen is open. Sharing pauses in the
        background.
      </Text>
      <Action
        title={sharing ? 'Stop sharing' : 'Share live location'}
        run={async () => {
          if (sharing) {
            set(false);
            status('Sharing stopped.');
            return;
          }
          try {
            if ((await Location.requestForegroundPermissionsAsync()).granted) {
              status('Finding GPS…');
              set(true);
            } else status('Location permission denied. You can still update the job.');
          } catch {
            status('Location services unavailable.');
          }
        }}
      />
      {!!message && <Text>{message}</Text>}
    </View>
  );
}

type SDK = NonNullable<Awaited<ReturnType<typeof import('./ShopMap').maps>>>;
function CourierMap({ fix }: { fix: Fix }) {
  const [sdk, install] = useState<SDK>(),
    [failed, fail] = useState(false);
  const camera = useRef<import('@rnmapbox/maps').Camera>(null);
  const [start] = useState(() => [fix.longitude, fix.latitude]);
  const [point, move] = useState(start);
  useEffect(() => {
    let live = true;
    void import('./ShopMap')
      .then((x) => x.maps())
      .then((x) => {
        if (live) {
          install(() => x);
          fail(!x);
        }
      })
      .catch(() => fail(true));
    return () => {
      live = false;
    };
  }, []);
  const origin = useRef(start);
  useEffect(() => {
    const from = origin.current,
      to = [fix.longitude, fix.latitude];
    if (from[0] === to[0] && from[1] === to[1]) return;
    let frame = 0;
    const t = setInterval(() => {
      const k = ++frame / 12;
      origin.current = to.map((n, i) => from[i] + (n - from[i]) * k);
      move(origin.current);
      if (frame === 12) clearInterval(t);
    }, 50);
    return () => clearInterval(t);
  }, [fix.latitude, fix.longitude]);
  if (failed) return <Text>Map unavailable. Check connectivity and the Mapbox configuration.</Text>;
  if (!sdk) return <ActivityIndicator />;
  return (
    <View>
      <View style={{ height: 330, borderRadius: 20, overflow: 'hidden' }}>
        <sdk.MapView style={{ flex: 1 }} onMapLoadingError={() => fail(true)}>
          <sdk.Camera ref={camera} defaultSettings={{ centerCoordinate: start, zoomLevel: 15 }} />
          <sdk.PointAnnotation id="courier" coordinate={point}>
            <View
              collapsable={false}
              style={{
                width: 25,
                height: 25,
                borderWidth: 4,
                borderColor: 'white',
                borderRadius: 13,
                backgroundColor: C.wine,
              }}
            />
          </sdk.PointAnnotation>
        </sdk.MapView>
      </View>
      <Action
        title="Recenter on courier"
        run={() =>
          camera.current?.setCamera({ centerCoordinate: point, zoomLevel: 15, animationDuration: 420 })
        }
      />
    </View>
  );
}
function TrackingScreen({ id, close }: { id: number; close: () => void }) {
  const { accessToken } = useAuth(),
    active = useActive();
  const [data, save] = useState<Snapshot>(),
    [error, report] = useState(''),
    [now, clock] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !accessToken) return;
    let live = true,
      version = '',
      timer: ReturnType<typeof setTimeout>,
      controller: AbortController;
    const read = async () => {
      controller = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 12000);
      try {
        const item = await apiRequest<Snapshot>(
          route(id) + '/tracking' + (version ? '?after=' + encodeURIComponent(version) : ''),
          { token: accessToken, signal: controller.signal },
        );
        if (!live) return;
        save(item);
        clock(Date.now());
        report('');
        version = item.version;
        if (item.active) timer = setTimeout(read, 300);
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          save(undefined);
          report('Tracking is no longer available.');
          return;
        }
        report('Connection interrupted. Showing the last update. Retrying…');
        version = '';
        timer = setTimeout(read, 4500);
      } finally {
        clearTimeout(deadline);
      }
    };
    void read();
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, accessToken, id]);
  const fix = data?.position;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, paddingHorizontal: 17 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.wine }}>Track delivery</Text>
        <Action title="Close" run={close} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32, gap: 12 }}>
        {!!error && <Text>{error}</Text>}
        {!data && !error && <ActivityIndicator />}
        {data && (
          <>
            <Text style={{ color: C.wine, fontWeight: '800', fontSize: 18 }}>
              Job #{id} · {data.leg} · {data.stage.replaceAll('_', ' ')}
            </Text>
            {!!data.partner && <Text>Delivery partner · {data.partner}</Text>}
            {fix ? (
              <>
                <Text style={{ color: C.wine }}>
                  {error || !active || now - Date.parse(fix.measuredAt) > 45000
                    ? 'Last known location'
                    : 'Recent GPS fix'}{' '}
                  · {new Date(fix.measuredAt).toLocaleString()} · ±{Math.ceil(fix.accuracy)} m
                </Text>
                <CourierMap fix={fix} />
              </>
            ) : (
              <Text>{data.active ? 'Waiting for the partner to share GPS.' : 'Tracking ended.'}</Text>
            )}
            <Text style={{ fontWeight: '700', color: C.wine }}>Pickup</Text>
            <Text>{data.from}</Text>
            <Text style={{ fontWeight: '700', color: C.wine }}>Destination</Text>
            <Text>{data.to}</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
export function TrackDelivery({ id }: { id: number }) {
  const [open, set] = useState(false);
  return (
    <>
      <Action title="Track Delivery" run={() => set(true)} />
      {open && (
        <Modal visible onRequestClose={() => set(false)}>
          <TrackingScreen id={id} close={() => set(false)} />
        </Modal>
      )}
    </>
  );
}
