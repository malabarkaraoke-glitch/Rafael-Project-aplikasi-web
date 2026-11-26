import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { ensureFirestoreUserProfile } from '../lib/firestoreSync';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string | null;
  role: 'owner' | 'admin' | 'user';
  plan: 'free' | 'pro' | 'ultra';
  planExpiresAt: string | null;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  displayName: string;
  webSearchEnabled: boolean;
  ttsEnabled: boolean;
  preferredModel: string;
}

export interface QuotaInfo {
  allowed: boolean;
  isUnlimited?: boolean;
  reason?: string;
  planId: string;
  allowedModels: string[];
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  dailyTokensUsed: number;
  dailyTokenLimit: number;
  monthlyTokensUsed: number;
  monthlyTokenLimit: number;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  settings: UserSettings;
  quota: QuotaInfo | null;
  announcement: string;
  loading: boolean;
  getToken: () => Promise<string | null>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  applyTheme: (theme: 'dark' | 'light') => void;
  setSettings: React.Dispatch<React.SetStateAction<UserSettings>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>({
    theme: 'dark',
    displayName: '',
    webSearchEnabled: false,
    ttsEnabled: false,
    preferredModel: 'gemini-4-hydrogen',
  });
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [loading, setLoading] = useState(true);

  const applyTheme = (theme: 'dark' | 'light') => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  };

  const getToken = async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  };

  const fetchProfile = async (currentUser: User) => {
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/auth/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile);
        if (data.settings) {
          setSettings(data.settings);
          applyTheme(data.settings.theme || 'dark');
        }
        if (data.quota) setQuota(data.quota);
        setAnnouncement(data.announcement || '');

        ensureFirestoreUserProfile(currentUser, {
          username: data.profile?.username,
          displayName: data.settings?.displayName,
          preferredModel: data.settings?.preferredModel,
          theme: data.settings?.theme,
        }).catch((err) => console.warn('Firestore profile sync warning:', err));
      }
    } catch (err) {
      console.error('Failed to fetch user profile:', err);
    }
  };

  useEffect(() => {
    applyTheme('dark');
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        await fetchProfile(currentUser);
      } else {
        setProfile(null);
        setQuota(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
    setQuota(null);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await fetchProfile(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        settings,
        quota,
        announcement,
        loading,
        getToken,
        signInWithGoogle,
        signOut,
        refreshProfile,
        applyTheme,
        setSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
