import { Stack } from 'expo-router';
import { AuthProvider } from '../context/AuthContext';
import { AppAlertProvider } from '../utils/appAlert';

export default function RootLayout() {
  return (
    <AppAlertProvider>
      <AuthProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </AuthProvider>
    </AppAlertProvider>
  );
}
