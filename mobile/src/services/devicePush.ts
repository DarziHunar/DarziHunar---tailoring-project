import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Store from 'expo-secure-store';
import * as Push from 'expo-notifications';
import { apiRequest } from './api';

export const pushPath = '/notifications/push';
const key = 'darzihunar.push';
export type PushState = { enabled: boolean; available: boolean };

async function obtain(devicePushToken?: Push.DevicePushToken) {
  if (Platform.OS === 'android' && !Constants.expoConfig?.extra?.firebaseConfigured)
    throw Error('This Android build needs Firebase setup. Your in-app inbox still works.');
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw Error('This build is missing the Expo project ID.');
  try {
    if (Platform.OS === 'android')
      await Push.setNotificationChannelAsync('default', {
        name: 'Updates',
        importance: AndroidImportance.DEFAULT,
      });
    if (
      !(await Push.getPermissionsAsync()).granted &&
      (devicePushToken || !(await Push.requestPermissionsAsync()).granted)
    )
      throw Error('Permission');
    return (await Push.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
  } catch (e) {
    if (e instanceof Error && e.message === 'Permission')
      throw Error('Allow notifications in device settings.');
    throw Error(
      'Device registration failed. Check your connection and install a build configured for push. Your inbox still works.',
    );
  }
}
let revision = 0;
export async function onboardPush(token: string) {
  if (Platform.OS === 'web') return;
  const rev = revision;
  const state = await apiRequest<PushState>(pushPath, { token });
  if (!state.available || rev !== revision) return;
  const permission = await Push.getPermissionsAsync();
  if (
    !permission.granted &&
    (permission.status !== 'undetermined' ||
      !permission.canAskAgain ||
      (await Store.getItemAsync('darzihunar.push.prompted')))
  )
    return;
  if (rev !== revision) return;
  await Store.setItemAsync('darzihunar.push.prompted', 'yes');
  if (rev === revision) await enablePush(token);
}
export async function enablePush(token: string) {
  const rev = revision;
  const data = await obtain();
  if (rev !== revision) throw Error('Session changed.');
  const state = await apiRequest<PushState>(pushPath, { token, method: 'POST', body: { token: data } });
  if (rev !== revision) {
    await apiRequest(pushPath, { token, method: 'DELETE', body: { token: data } });
    throw Error('Session changed.');
  }
  if (!state.enabled) throw Error('Push registration was not saved.');
  await Store.setItemAsync(key, data);
  return state;
}
export async function disablePush(token: string, logout = false) {
  if (Platform.OS === 'web') return;
  revision++;
  const previous = await Store.getItemAsync(key);
  if (logout) {
    await Push.dismissAllNotificationsAsync?.().catch(() => undefined);
    Push.clearLastNotificationResponse?.();
  }
  if (!previous) return;
  await apiRequest(pushPath, { token, method: 'DELETE', body: { token: previous } });
  await Store.deleteItemAsync(key);
}
export async function registeredHere() {
  return !!(await Store.getItemAsync(key));
}
export function watchPush(token: string) {
  if (Platform.OS === 'web') return;
  let active = true;
  const listener = Push.addPushTokenListener((device) => {
    void (async () => {
      const rev = revision;
      const previous = await Store.getItemAsync(key);
      if (!previous) return;
      const data = await obtain(device);
      if (rev !== revision || !active || data === previous || previous !== (await Store.getItemAsync(key)))
        return;
      const result = await apiRequest<PushState>(pushPath, {
        token,
        method: 'POST',
        body: { token: data, previous },
      });
      if (rev !== revision && result.enabled)
        await apiRequest(pushPath, { token, method: 'DELETE', body: { token: data } });
      else if (active && result.enabled) await Store.setItemAsync(key, data);
    })().catch(() => console.warn('Could not refresh push registration.'));
  });
  return () => {
    active = false;
    listener.remove();
  };
}
