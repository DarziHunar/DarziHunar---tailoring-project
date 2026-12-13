import { useSyncExternalStore } from 'react';
import { useColorScheme as useNativeScheme } from 'react-native';
const subscribe = () => () => {};
export function useColorScheme() {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const scheme = useNativeScheme();
  return hydrated ? scheme : 'light';
}
