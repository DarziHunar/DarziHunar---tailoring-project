
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../context/AuthContext';
import { AppAlertProvider } from '../utils/appAlert';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppAlertProvider>
        <AuthProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </AuthProvider>
      </AppAlertProvider>
    </SafeAreaProvider>
  );
}
