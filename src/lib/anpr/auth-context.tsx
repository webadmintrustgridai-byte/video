// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Role-Based Access Control & User Authentication Context
// ============================================================================

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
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

export interface AuthContextType {
  currentUser: AppUser | null;
  users: AppUser[];
  isAuthenticated: boolean;
  activeRole: AppRole;
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  switchUser: (userId: string) => void;
  switchRole: (role: AppRole) => void;
  hasPermission: (permission: AppPermission) => boolean;
  hasRole: (roles: AppRole | AppRole[]) => boolean;
  addUser: (userData: {
    email: string;
    fullName: string;
    role: AppRole;
    badgeNumber: string;
    department: string;
  }) => Promise<{ success: boolean; user?: AppUser; error?: string }>;
  updateUser: (userId: string, updates: Partial<AppUser>) => Promise<{ success: boolean; error?: string }>;
  toggleUserActive: (userId: string) => Promise<{ success: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function loadInitialUsers(): AppUser[] {
  if (typeof window === "undefined") return INITIAL_PRECONFIGURED_USERS;
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(INITIAL_PRECONFIGURED_USERS));
      return INITIAL_PRECONFIGURED_USERS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_PRECONFIGURED_USERS;
  } catch {
    return INITIAL_PRECONFIGURED_USERS;
  }
}

function loadInitialCurrentUser(allUsers: AppUser[]): AppUser {
  if (typeof window === "undefined") return allUsers[0]!;
  try {
    const savedId = localStorage.getItem(CURRENT_USER_STORAGE_KEY);
    if (savedId) {
      const match = allUsers.find((u) => u.id === savedId && u.isActive);
      if (match) return match;
    }
  } catch {
    // Ignore storage parse error
  }
  // Default to primary administrator
  return allUsers[0]!;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<AppUser[]>(loadInitialUsers);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(() =>
    loadInitialCurrentUser(users),
  );

  // Sync users list to localStorage
  const saveUsers = useCallback((updated: AppUser[]) => {
    setUsers(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to persist users to localStorage", e);
      }
    }
  }, []);

  // Sync current user to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (currentUser) {
      localStorage.setItem(CURRENT_USER_STORAGE_KEY, currentUser.id);
    } else {
      localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
    }
  }, [currentUser]);

  // Supabase Auth listener integration
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const userEmail = session.user.email || "";
        const roleFromMeta = (session.user.user_metadata?.["role"] as AppRole) || "security_operator";
        const fullName =
          session.user.user_metadata?.["full_name"] ||
          userEmail.split("@")[0]?.replace(".", " ") ||
          "Authorized User";

        setUsers((prev) => {
          const existing = prev.find((u) => u.email.toLowerCase() === userEmail.toLowerCase());
          if (existing) {
            const updated = {
              ...existing,
              lastLoginAt: new Date().toISOString(),
            };
            setCurrentUser(updated);
            return prev.map((u) => (u.id === existing.id ? updated : u));
          } else {
            const newUser: AppUser = {
              id: session.user.id,
              email: userEmail,
              fullName,
              role: roleFromMeta,
              badgeNumber: `EXT-${Math.floor(1000 + Math.random() * 9000)}`,
              department: "Security Operations",
              isActive: true,
              lastLoginAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            };
            setCurrentUser(newUser);
            return [...prev, newUser];
          }
        });
      } else if (event === "SIGNED_OUT") {
        // Fallback to local admin in offline test environments
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const activeRole: AppRole = currentUser?.role || "security_operator";

  const hasPermission = useCallback(
    (permission: AppPermission): boolean => {
      if (!currentUser || !currentUser.isActive) return false;
      const roleDef = ROLE_DEFINITIONS[currentUser.role];
      if (!roleDef) return false;
      return roleDef.permissions.includes(permission);
    },
    [currentUser],
  );

  const hasRole = useCallback(
    (roles: AppRole | AppRole[]): boolean => {
      if (!currentUser || !currentUser.isActive) return false;
      const allowed = Array.isArray(roles) ? roles : [roles];
      return allowed.includes(currentUser.role);
    },
    [currentUser],
  );

  const login = useCallback(
    async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
      const normalizedEmail = email.trim().toLowerCase();
      const supabase = getSupabaseClient();

      if (supabase && password) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });
          if (error) {
            return { success: false, error: error.message };
          }
          if (data.user) {
            const matched = users.find((u) => u.email.toLowerCase() === normalizedEmail);
            if (matched) {
              if (!matched.isActive) {
                return { success: false, error: "This account has been deactivated. Contact Administrator." };
              }
              const loggedIn = { ...matched, lastLoginAt: new Date().toISOString() };
              setCurrentUser(loggedIn);
              saveUsers(users.map((u) => (u.id === matched.id ? loggedIn : u)));
              return { success: true };
            }
          }
        } catch (_err) {
          // Fall through to local auth
        }
      }

      // Local / Offline authentication match
      const matched = users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!matched) {
        return {
          success: false,
          error: `User with email "${email}" not found. Available test accounts: admin@gatewatch.internal, supervisor@gatewatch.internal, operator@gatewatch.internal`,
        };
      }
      if (!matched.isActive) {
        return {
          success: false,
          error: "Account has been deactivated. Please contact your system administrator.",
        };
      }

      const updatedUser = {
        ...matched,
        lastLoginAt: new Date().toISOString(),
      };
      setCurrentUser(updatedUser);
      saveUsers(users.map((u) => (u.id === matched.id ? updatedUser : u)));
      return { success: true };
    },
    [users, saveUsers],
  );

  const logout = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
    }
    // In local app, switch to deactivated or keep session state
    setCurrentUser(null);
  }, []);

  const switchUser = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId);
      if (target && target.isActive) {
        const updated = { ...target, lastLoginAt: new Date().toISOString() };
        setCurrentUser(updated);
        saveUsers(users.map((u) => (u.id === target.id ? updated : u)));
      }
    },
    [users, saveUsers],
  );

  const switchRole = useCallback(
    (role: AppRole) => {
      const target = users.find((u) => u.role === role && u.isActive) || users.find((u) => u.role === role);
      if (target) {
        switchUser(target.id);
      } else if (currentUser) {
        const updated: AppUser = { ...currentUser, role };
        setCurrentUser(updated);
        saveUsers(users.map((u) => (u.id === currentUser.id ? updated : u)));
      }
    },
    [users, currentUser, switchUser, saveUsers],
  );

  const addUser = useCallback(
    async (userData: {
      email: string;
      fullName: string;
      role: AppRole;
      badgeNumber: string;
      department: string;
    }): Promise<{ success: boolean; user?: AppUser; error?: string }> => {
      if (!hasPermission("users:manage")) {
        return { success: false, error: "Unauthorized: Administrator permissions required." };
      }
      const existing = users.find((u) => u.email.toLowerCase() === userData.email.trim().toLowerCase());
      if (existing) {
        return { success: false, error: "A user with this email address already exists." };
      }

      const newUser: AppUser = {
        id: `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        email: userData.email.trim().toLowerCase(),
        fullName: userData.fullName.trim(),
        role: userData.role,
        badgeNumber: userData.badgeNumber.trim().toUpperCase(),
        department: userData.department.trim(),
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      const next = [...users, newUser];
      saveUsers(next);
      return { success: true, user: newUser };
    },
    [hasPermission, users, saveUsers],
  );

  const updateUser = useCallback(
    async (
      userId: string,
      updates: Partial<AppUser>,
    ): Promise<{ success: boolean; error?: string }> => {
      if (!hasPermission("users:manage") && currentUser?.id !== userId) {
        return { success: false, error: "Unauthorized: Insufficient permissions." };
      }
      const target = users.find((u) => u.id === userId);
      if (!target) return { success: false, error: "User not found." };

      const updated = { ...target, ...updates };
      const next = users.map((u) => (u.id === userId ? updated : u));
      saveUsers(next);
      if (currentUser?.id === userId) {
        setCurrentUser(updated);
      }
      return { success: true };
    },
    [hasPermission, currentUser, users, saveUsers],
  );

  const toggleUserActive = useCallback(
    async (userId: string): Promise<{ success: boolean; error?: string }> => {
      if (!hasPermission("users:manage")) {
        return { success: false, error: "Unauthorized: Administrator permissions required." };
      }
      if (currentUser?.id === userId) {
        return { success: false, error: "Cannot deactivate your own active session." };
      }
      const target = users.find((u) => u.id === userId);
      if (!target) return { success: false, error: "User not found." };

      const updated = { ...target, isActive: !target.isActive };
      const next = users.map((u) => (u.id === userId ? updated : u));
      saveUsers(next);
      return { success: true };
    },
    [hasPermission, currentUser, users, saveUsers],
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ success: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
          if (error) {
            return { success: false, message: error.message };
          }
        } catch {
          // Fall through to local response
        }
      }
      return {
        success: true,
        message: `Password reset instructions dispatched to ${email}. Check inbox or operator security terminal.`,
      };
    },
    [],
  );

  const contextValue = useMemo<AuthContextType>(
    () => ({
      currentUser,
      users,
      isAuthenticated: Boolean(currentUser && currentUser.isActive),
      activeRole,
      login,
      logout,
      switchUser,
      switchRole,
      hasPermission,
      hasRole,
      addUser,
      updateUser,
      toggleUserActive,
      requestPasswordReset,
    }),
    [
      currentUser,
      users,
      activeRole,
      login,
      logout,
      switchUser,
      switchRole,
      hasPermission,
      hasRole,
      addUser,
      updateUser,
      toggleUserActive,
      requestPasswordReset,
    ],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
