import React, { useState, useEffect } from 'react';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  AndroidImportance,
  setNotificationChannelAsync,
  requestPermissionsAsync,
  getExpoPushTokenAsync,
} from 'expo-notifications';
import { apiRequest } from '../services/api';
import { Button } from './OrderTools';
export function PushOptions({ token }: { token: string }) {
  const [enabled, set] = useState<boolean>();
  const path = '/notifications/push';
  useEffect(() => {
    apiRequest<{ enabled: boolean }>(path, { token })
      .then((p) => set(p.enabled))
      .catch(() => set(false));
  }, [token]);
  if (Platform.OS === 'web' || enabled === undefined) return null;
  return (
    <Button
      title={enabled ? 'Turn off push alerts' : 'Enable push on this device'}
      run={async () => {
        if (enabled) await apiRequest(path, { token, method: 'DELETE' });
        else {
          if (Platform.OS === 'android')
            await setNotificationChannelAsync('default', {
              name: 'Updates',
              importance: AndroidImportance.DEFAULT,
            });
          if (!(await requestPermissionsAsync()).granted)
            throw Error('Allow notifications in device settings.');
          const { data } = await getExpoPushTokenAsync({
            projectId: Constants.expoConfig?.extra?.eas?.projectId,
          });
          await apiRequest(path, { token, method: 'POST', body: { token: data } });
        }
        set(!enabled);
      }}
    />
  );
}
