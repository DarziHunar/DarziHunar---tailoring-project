import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { apiRequest } from '../services/api';
import { disablePush, enablePush, pushPath, type PushState } from '../services/devicePush';
import { Button } from './OrderTools';
import { C } from '../theme/colors';
const messages = {
  queued: 'Queued for sending.',
  retrying: 'Sending failed temporarily. Retrying.',
  receipt_pending: 'Expo accepted the request. Check again in about 15 minutes.',
  accepted: 'The push provider accepted the alert. Check your phone to confirm arrival.',
  failed: 'Delivery failed. Check permissions and register again. If this continues, contact support.',
};
type Settings = PushState & { lastTest?: { at: string; status: keyof typeof messages } | null };
export function PushOptions({ token }: { token: string }) {
  const [state, set] = useState<Settings | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    if (Platform.OS !== 'web')
      apiRequest<Settings>(pushPath, { token })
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
          ? 'Phone alerts are paused by the server. Your inbox is still active.'
          : state.enabled
            ? 'One device is registered. You can move alerts to this phone.'
            : 'Enable alerts for orders, payments and refunds.'}
      </Text>
      {!state.available && <Button title="Check delivery again" run={() => retry(attempt + 1)} />}
      {state.available && (
        <Button
          title={state.enabled ? 'Register this phone again' : 'Enable push on this device'}
          run={async () => set(await enablePush(token))}
        />
      )}
      {state.available && state.enabled && (
        <Button
          title="Send a test to the registered phone"
          run={async () => {
            await apiRequest(pushPath + '/test', { token, method: 'POST' });
            retry((value) => value + 1);
          }}
        />
      )}
      {state.lastTest && (
        <View accessibilityLiveRegion="polite">
          <Text style={{ color: C.muted, marginTop: 12 }}>
            Last account test · {new Date(state.lastTest.at).toLocaleString()}
          </Text>
          <Text style={{ color: C.text, marginTop: 4 }}>{messages[state.lastTest.status]}</Text>
          {state.available && <Button title="Refresh test status" run={() => retry((value) => value + 1)} />}
        </View>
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
