import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { onboardPush, watchPush, disablePush } from '../services/devicePush';
import { ApiError } from '../services/api';
import { authService } from '../services/authService';
import { cognitoAuthService } from '../services/cognitoAuthService';
import type { SignupPayload, Registration, GoogleDraft } from '../services/authService';
import type { AuthUser } from '../types/auth';

const TOKEN_KEY = 'darzihunar.accessToken';
const USER_KEY = 'darzihunar.user';

type AuthContextValue = {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  previewGoogle: (role: Registration['role']) => Promise<GoogleDraft>;
  registerGoogle: (draft: GoogleDraft, details: Registration) => Promise<void>;
  signUp: (payload: SignupPayload) => Promise<void>;
  refreshUser: () => Promise<AuthUser>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearStoredSession = useCallback(async () => {
    await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(USER_KEY)]);
  }, []);

  const saveSession = useCallback(async (token: string, nextUser: AuthUser) => {
    await Promise.all([
      SecureStore.setItemAsync(TOKEN_KEY, token),
      SecureStore.setItemAsync(USER_KEY, JSON.stringify(nextUser)),
    ]);
    setAccessToken(token);
    setUser(nextUser);
  }, []);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          SecureStore.getItemAsync(TOKEN_KEY),
          SecureStore.getItemAsync(USER_KEY),
        ]);
        if (!storedToken || !storedUser) {
          await clearStoredSession();
          return;
        }

        const cachedUser = JSON.parse(storedUser) as AuthUser;
        if (!cachedUser?.id || !cachedUser?.email || !cachedUser?.role) {
          await clearStoredSession();
          return;
        }

        try {
          const currentUser = await authService.getCurrentUser(cachedUser.id, storedToken);
          if (active) await saveSession(storedToken, currentUser);
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            await clearStoredSession();
          } else if (active) {
            await saveSession(storedToken, cachedUser);
          }
        }
      } catch {
        await clearStoredSession();
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
    };
  }, [clearStoredSession, saveSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await authService.login(email.trim().toLowerCase(), password);
      if (!result?.accessToken || !result?.user) {
        throw new Error('Login response did not include token and user.');
      }
      await saveSession(result.accessToken, result.user);
    },
    [saveSession],
  );

  const previewGoogle = useCallback(async (role: Registration['role']) => {
    const idToken = await cognitoAuthService.signInWithGoogle();
    const identity = await authService.previewGoogle(idToken, role);
    if (!identity.email) throw new Error('Update the API and restart registration.');
    return { idToken, role, email: identity.email, fullName: identity.fullName };
  }, []);
  const saveGoogle = useCallback(
    async (idToken: string, details?: Registration) => {
      const result = await authService.loginWithCognito(idToken, details);
      if (!result?.accessToken || !result.user || (details && result.user.role !== details.role))
        throw new Error('Account type mismatch. Please sign in again.');
      await saveSession(result.accessToken, result.user);
      if (details) void onboardPush(result.accessToken).catch(() => undefined);
    },
    [saveSession],
  );
  const signInWithGoogle = useCallback(
    async () => saveGoogle(await cognitoAuthService.signInWithGoogle()),
    [saveGoogle],
  );
  const registerGoogle = useCallback(
    async (draft: GoogleDraft, details: Registration) => {
      if (draft.role !== details.role) throw new Error('Restart registration with the correct account type.');
      await saveGoogle(draft.idToken, details);
    },
    [saveGoogle],
  );

  const signUp = useCallback(
    async (payload: SignupPayload) => {
      const result = await authService.signup({
        ...payload,
        email: payload.email.trim().toLowerCase(),
      });
      if (!result?.accessToken || !result?.user) {
        throw new Error('Signup response did not include token and user.');
      }
      await saveSession(result.accessToken, result.user);
      void onboardPush(result.accessToken).catch(() => undefined);
    },
    [saveSession],
  );

  const refreshUser = useCallback(async () => {
    if (!user || !accessToken) throw new Error('You are not signed in.');
    const currentUser = await authService.getCurrentUser(user.id, accessToken);
    await saveSession(accessToken, currentUser);
    return currentUser;
  }, [user, accessToken, saveSession]);

  useEffect(() => (accessToken ? watchPush(accessToken) : undefined), [accessToken]);

  const signOut = useCallback(async () => {
    if (accessToken)
      await Promise.race([
        disablePush(accessToken, true).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    await clearStoredSession();
    setAccessToken(null);
    setUser(null);
  }, [clearStoredSession, accessToken]);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isLoading,
      signIn,
      signInWithGoogle,
      previewGoogle,
      registerGoogle,
      signUp,
      refreshUser,
      signOut,
    }),
    [
      user,
      accessToken,
      isLoading,
      signIn,
      signInWithGoogle,
      previewGoogle,
      registerGoogle,
      signUp,
      refreshUser,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
