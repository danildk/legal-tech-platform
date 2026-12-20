// Index-роут: перекидывает на login или tabs по наличию токена.

import { Redirect } from 'expo-router';
import { useAuthStore } from '@/lib/auth-store';

export default function Index() {
  const token = useAuthStore((state) => state.accessToken);
  if (token === null) {
    return <Redirect href="/login" />;
  }
  return <Redirect href="/(tabs)/dashboard" />;
}
