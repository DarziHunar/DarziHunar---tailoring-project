import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { apiRequest } from '../services/api';
import { disablePush, enablePush, pushPath, type PushState } from '../services/devicePush';
import { Button } from './OrderTools';
import { C } from '../theme/colors';
export function PushOptions({ token }: { token: string }) {
  const [state, set] = useState<PushState | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    if (Platform.OS !== 'web')
      apiRequest<PushState>(pushPath, { token })
        .then((s) => {
          if (live) set(s);
        })
        .catch(() => {
          if (live) set(null);
        });
    return () => {
      live = false;
    };
  }, [token, attempt]);
  if (state === undefined) return null;
  if (!state) return <Button title="Retry notification settings" run={() => retry(attempt + 1)} />;
  return (
    <View style={{ padding: 14, backgroundColor: C.card, borderRadius: 16 }}>
      <Text style={{ color: C.wine, fontWeight: '700' }}>Device notifications</Text>
      <Text style={{ color: C.muted, marginTop: 6 }}>
        {!state.available
          ? 'Push delivery is paused on the server. Updates still appear here.'
          : state.enabled
            ? 'One device is registered. You can move alerts to this phone.'
            : 'Enable alerts for orders, payments and refunds.'}
      </Text>
      {state.available && (
        <Button
          title={state.enabled ? 'Register this phone again' : 'Enable push on this device'}
          run={async () => set(await enablePush(token))}
        />
      )}
      {state.enabled && (
        <Button
          title="Turn off account push alerts"
          run={async () => {
            await disablePush(token);
            set({ ...state, enabled: false });
          }}
        />
      )}
    </View>
  );
}
