import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGoogle } from '../lib/firebase.ts';
import type {
  AcademicClass,
  Department,
  InstitutionConfig,
  UserProfile,
} from '../types/routinex.ts';

interface GooglePendingOnboarding {
  idToken: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  department: Department | null;
  academicClass: AcademicClass | null;
  institutionConfig: InstitutionConfig | null;
  departments: Department[];
  classes: AcademicClass[];
  hasAdmin: boolean;
  requiresEnvPasscode: boolean;
  loading: boolean;
  googleOnboarding: GooglePendingOnboarding | null;
  clearGoogleOnboarding: () => void;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  refreshProfile: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  loginWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean,
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  loginWithGooglePopup: () => Promise<{ ok: boolean; error?: string; needsOnboarding?: boolean }>;
  setSessionFromToken: (token: string, user: UserProfile) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [department, setDepartment] = useState<Department | null>(null);
  const [academicClass, setAcademicClass] = useState<AcademicClass | null>(null);
  const [institutionConfig, setInstitutionConfig] = useState<InstitutionConfig | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [requiresEnvPasscode, setRequiresEnvPasscode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [googleOnboarding, setGoogleOnboarding] = useState<GooglePendingOnboarding | null>(null);

  // Kept strictly in JS memory, never in localStorage/sessionStorage
  const sessionTokenRef = useRef<string | null>(null);
  const googlePopupInFlightRef = useRef<boolean>(false);

  const getActiveBearerToken = useCallback(async (): Promise<string | null> => {
    if (sessionTokenRef.current) {
      return sessionTokenRef.current;
    }
    const fbUser = auth.currentUser;
    if (fbUser) {
      return fbUser.getIdToken();
    }
    return null;
  }, []);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      const token = await getActiveBearerToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      headers.set('X-Requested-With', 'RoutineX-SPA');
      const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
      if (typeof init.body === 'string' && !isFormData && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
    },
    [getActiveBearerToken],
  );

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap-status', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setHasAdmin(Boolean(data.hasAdmin));
        setRequiresEnvPasscode(Boolean(data.requiresEnvPasscode));
        setDepartments(data.departments ?? []);
        setClasses(data.classes ?? []);
        setInstitutionConfig(data.institutionConfig ?? null);
      }
    } catch (err) {
      console.error('Bootstrap fetch failed:', err);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        setDepartment(data.department ?? null);
        setAcademicClass(data.academicClass ?? null);
        if (data.institutionConfig) setInstitutionConfig(data.institutionConfig);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    }
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    refreshBootstrap();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (sessionTokenRef.current || googlePopupInFlightRef.current) {
        setLoading(false);
        return;
      }
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/auth/google', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
          });
          const data = await res.json();
          if (!active) return;
          if (res.ok && data.needsOnboarding) {
            setGoogleOnboarding({
              idToken,
              email: data.firebaseUser.email,
              fullName: data.firebaseUser.fullName,
              avatarUrl: data.firebaseUser.avatarUrl,
            });
            setUser(null);
          } else if (res.ok && data.user) {
            setGoogleOnboarding(null);
            await refreshProfile();
          } else {
            setUser(null);
          }
        } catch {
          setUser(null);
        } finally {
          if (active) setLoading(false);
        }
      } else {
        // Check if cookie-persisted session exists (from Remember Me)
        try {
          const res = await fetch('/api/auth/me', {
            credentials: 'include',
            headers: { 'X-Requested-With': 'RoutineX-SPA' },
          });
          if (res.ok && active) {
            const data = await res.json();
            setUser(data.user);
            setDepartment(data.department ?? null);
            setAcademicClass(data.academicClass ?? null);
          }
        } catch {
          // Ignore unauthenticated state
        } finally {
          if (active) setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshBootstrap, refreshProfile]);

  const loginWithEmail = useCallback(
    async (email: string, password: string, rememberMe = false) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Sign in failed.', code: data.code };
      }
      sessionTokenRef.current = data.token;
      setUser(data.user);
      await refreshProfile();
      await refreshBootstrap();
      return { ok: true };
    },
    [refreshProfile, refreshBootstrap],
  );

  const loginWithGooglePopup = useCallback(async () => {
    googlePopupInFlightRef.current = true;
    try {
      const result = await signInWithGoogle();
      const idToken = await result.user.getIdToken();
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (!res.ok) {
        await logOutFirebase();
        return { ok: false, error: data.error || 'Google authentication failed.' };
      }
      if (data.needsOnboarding) {
        setGoogleOnboarding({
          idToken,
          email: data.firebaseUser.email,
          fullName: data.firebaseUser.fullName,
          avatarUrl: data.firebaseUser.avatarUrl,
        });
        return { ok: true, needsOnboarding: true };
      }
      sessionTokenRef.current = null;
      await refreshProfile();
      return { ok: true };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error:
            'Browser popup was blocked inside the preview frame. Allow popups for this site or open the app in a new tab, or sign in with Email & Password.',
        };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          ok: false,
          error: `Domain "${window.location.hostname}" is not yet in Firebase Console Authorized Domains. Add it under Firebase Console → Authentication → Settings → Authorized domains, or register/sign in with Email & Password.`,
        };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          error:
            'Google Sign-In provider is not enabled in Firebase Console (Authentication → Sign-in method). Enable Google there or use Email & Password registration.',
        };
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'Google sign-in popup was closed before completion.' };
      }
      const message =
        err instanceof Error ? err.message : 'Google sign-in popup was closed or failed.';
      return { ok: false, error: message };
    } finally {
      googlePopupInFlightRef.current = false;
    }
  }, [refreshProfile]);

  const setSessionFromToken = useCallback(
    async (token: string, nextUser: UserProfile) => {
      sessionTokenRef.current = token;
      setUser(nextUser);
      await refreshProfile();
      await refreshBootstrap();
    },
    [refreshProfile, refreshBootstrap],
  );

  const logout = useCallback(async () => {
    sessionTokenRef.current = null;
    setGoogleOnboarding(null);
    setUser(null);
    setDepartment(null);
    setAcademicClass(null);
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      await logOutFirebase();
    } catch {
      // Ignore cleanup errors
    }
  }, []);

  const clearGoogleOnboarding = useCallback(() => {
    setGoogleOnboarding(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        department,
        academicClass,
        institutionConfig,
        departments,
        classes,
        hasAdmin,
        requiresEnvPasscode,
        loading,
        googleOnboarding,
        clearGoogleOnboarding,
        apiFetch,
        refreshProfile,
        refreshBootstrap,
        loginWithEmail,
        loginWithGooglePopup,
        setSessionFromToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
