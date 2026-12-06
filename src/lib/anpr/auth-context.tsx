import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { getSupabaseClient } from "./supabase-client";
import {
  type AppPermission,
  type AppRole,
  type AppUser,
  INITIAL_PRECONFIGURED_USERS,
  ROLE_DEFINITIONS,
} from "./auth-types";

const USERS_STORAGE_KEY = "gatewatch_users_v6";
const CURRENT_USER_STORAGE_KEY = "gatewatch_current_user_v6";
const INITIAL_OPERATOR = INITIAL_PRECONFIGURED_USERS[0]!;

export interface AuthContextType {
  currentUser: AppUser | null;
  isAuthenticated: boolean;
  activeRole: AppRole;
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  hasPermission: (permission: AppPermission) => boolean;
  hasRole: (roles: AppRole | AppRole[]) => boolean;
  updateUser: (
    userId: string,
    updates: Partial<AppUser>,
  ) => Promise<{ success: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function loadInitialOperator(): AppUser {
  if (typeof window === "undefined") return INITIAL_OPERATOR;
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const savedOperator =
      Array.isArray(parsed) && parsed.length > 0
        ? (parsed.find(
            (user): user is AppUser =>
              typeof user === "object" &&
              user !== null &&
              "id" in user &&
              user.id === INITIAL_OPERATOR.id,
          ) ?? null)
        : null;
    const operator: AppUser = {
      ...INITIAL_OPERATOR,
      ...savedOperator,
      id: INITIAL_OPERATOR.id,
      role: "admin",
      isActive: true,
    };
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify([operator]));
    return operator;
  } catch {
    return INITIAL_OPERATOR;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(loadInitialOperator);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!currentUser) {
      localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
      return;
    }
    localStorage.setItem(CURRENT_USER_STORAGE_KEY, currentUser.id);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify([currentUser]));
  }, [currentUser]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const email = session?.user.email?.toLowerCase();
      if (!email) return;
      setCurrentUser((operator) => {
        if (!operator || operator.email.toLowerCase() !== email) return operator;
        return { ...operator, lastLoginAt: new Date().toISOString() };
      });
    });

    return () => subscription.unsubscribe();
  }, []);

  const activeRole: AppRole = currentUser?.role ?? "security_operator";

  const hasPermission = useCallback(
    (permission: AppPermission): boolean => {
      if (!currentUser || !currentUser.isActive) return false;
      return ROLE_DEFINITIONS[currentUser.role].permissions.includes(permission);
    },
    [currentUser],
  );

  const hasRole = useCallback(
    (roles: AppRole | AppRole[]): boolean => {
      if (!currentUser || !currentUser.isActive) return false;
      return (Array.isArray(roles) ? roles : [roles]).includes(currentUser.role);
    },
    [currentUser],
  );

  const login = useCallback(
    async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
      const normalizedEmail = email.trim().toLowerCase();
      const operator = currentUser ?? loadInitialOperator();
      if (normalizedEmail !== operator.email.toLowerCase()) {
        return {
          success: false,
          error: `The configured operator account (${operator?.email ?? "not configured"}) is the only account available.`,
        };
      }

      const supabase = getSupabaseClient();
      if (supabase && password) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });
          if (error) return { success: false, error: error.message };
          if (data.user?.email?.toLowerCase() !== operator.email.toLowerCase()) {
            const { error: signOutError } = await supabase.auth.signOut();
            return {
              success: false,
              error: signOutError
                ? `Only the configured operator account is permitted; sign-out failed: ${signOutError.message}`
                : "This installation only permits its configured operator account.",
            };
          }
        } catch (error) {
          return {
            success: false,
            error:
              error instanceof Error ? error.message : "Authentication could not be completed.",
          };
        }
      }

      const updatedOperator = {
        ...operator,
        role: "admin" as const,
        isActive: true,
        lastLoginAt: new Date().toISOString(),
      };
      setCurrentUser(updatedOperator);
      return { success: true };
    },
    [currentUser],
  );

  const logout = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(`Could not sign out: ${error.message}`);
    }
    setCurrentUser(null);
  }, []);

  const updateUser = useCallback(
    async (
      userId: string,
      updates: Partial<AppUser>,
    ): Promise<{ success: boolean; error?: string }> => {
      if (!currentUser || currentUser.id !== userId) {
        return { success: false, error: "Only the configured operator profile can be updated." };
      }
      const updatedOperator: AppUser = {
        ...currentUser,
        fullName: updates.fullName?.trim() || currentUser.fullName,
        badgeNumber: updates.badgeNumber?.trim().toUpperCase() || currentUser.badgeNumber,
        department: updates.department?.trim() || currentUser.department,
        role: "admin",
        isActive: true,
      };
      setCurrentUser(updatedOperator);
      return { success: true };
    },
    [currentUser],
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ success: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          success: false,
          message: "Password reset requires a configured Supabase Auth connection.",
        };
      }
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
        if (error) return { success: false, message: error.message };
        return {
          success: true,
          message: `Password reset instructions were requested for ${email}.`,
        };
      } catch (error) {
        return {
          success: false,
          message:
            error instanceof Error ? error.message : "Password reset could not be requested.",
        };
      }
    },
    [],
  );

  const contextValue = useMemo<AuthContextType>(
    () => ({
      currentUser,
      isAuthenticated: Boolean(currentUser?.isActive),
      activeRole,
      login,
      logout,
      hasPermission,
      hasRole,
      updateUser,
      requestPasswordReset,
    }),
    [
      currentUser,
      activeRole,
      login,
      logout,
      hasPermission,
      hasRole,
      updateUser,
      requestPasswordReset,
    ],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
