import { useEffect } from 'react';
import UnlockScreen from '../screens/Auth/UnlockScreen';
import { AuthService } from '../services/AuthService';
import { startAutoLock } from '../services/AutoLock';
import { useAuthStore } from '../stores/authStore';
import AppShell from './AppShell';

export default function App() {
  const isUnlocked = useAuthStore((s) => s.isUnlocked);

  useEffect(() => {
    if (!isUnlocked) return;
    return startAutoLock({ onLock: () => AuthService.lock() });
  }, [isUnlocked]);

  return isUnlocked ? <AppShell /> : <UnlockScreen />;
}
