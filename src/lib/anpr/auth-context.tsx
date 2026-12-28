import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  APPS_SCRIPT_CHANGED,
  AppsScriptClient,
  isValidAppsScriptUrl,
  readSavedAppsScriptConfig,
} from "./apps-script-client";
import { explainError, loadProfile } from "./shared-store";
import {
  clearSheetSession,
  onSheetSessionEnd,
  readSheetSession,
  saveSheetSession,
  type SheetSession,
  type StaffRow,
} from "./sheet-session";
import { getSupabaseClient } from "./supabase-client";
import {
  type AppPermission,
  type AppRole,
  type AppUser,
  INITIAL_PRECONFIGURED_USERS,
  DEMO_STAFF,
  ROLE_DEFINITIONS,
  STAFF_ROLES,
} from "./auth-types";

const USERS_STORAGE_KEY = "gatewatch_users_v6";
const CURRENT_USER_STORAGE_KEY = "gatewatch_current_user_v6";
const INITIAL_OPERATOR = INITIAL_PRECONFIGURED_USERS[0]!;

/**
 * `no_access` is a real account that an administrator has not switched on; `unavailable` means the
 * database could not be asked.
 */
export type AuthStatus = "loading" | "signed_out" | "no_access" | "unavailable" | "ready";

// Read as soon as the page opens: the Supabase client clears the address once it has used it.
const openedWith = new URLSearchParams(
  typeof window === "undefined" ? "" : window.location.hash.slice(1),
);
const openedFromEmail = ["invite", "recovery"].includes(openedWith.get("type") ?? "");
const openedLinkError = openedWith.has("error")
  ? "This link has expired or was already used. Ask for a new one."
  : null;

type AuthResult = { success: boolean; error?: string };

export interface AuthContextType {
  /** `shared` once a database is connected; `local` is the demo account in this browser. */
  mode: "local" | "shared";
  /** Where staff accounts are kept. */
  provider: "browser" | "sheets" | "supabase";
  /** Browser only: whose screens are shown. It opens as the admin. */
  demoRole?: AppRole;
  chooseDemoRole?: (role: AppRole) => void;
  /** The connected Google Sheet refuses this browser until someone signs in. */
  sheetNeedsSignIn?: boolean;
  /** Google Sheets only: first sign-in, or a forgotten password, with a one-time code. */
  signInWithCode?:
    ((email: string, code: string, password: string) => Promise<AuthResult>) | undefined;
  /** Google Sheets only: asks the administrator for an account. */
  askForAccess?: ((email: string, fullName: string) => Promise<AuthResult>) | undefined;
  status: AuthStatus;
  /** True after an invitation or reset link, until the person has chosen a password. */
  needsPassword: boolean;
  /** Why an invitation or reset link did not work. */
  linkError: string | null;
  /** Checks this account's access again. */
  retry: () => Promise<void>;
  setPassword: (password: string) => Promise<{ success: boolean; error?: string }>;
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

export const AuthContext = createContext<AuthContextType | null>(null);

/** Which app this is. The User app is for clients; the Admin app is for staff. */
export type StaffOrUserApp = "admin" | "user";
const AppContext = createContext<StaffOrUserApp>("admin");
export const useWhichApp = () => useContext(AppContext);

const DEMO_ROLE_KEY = "gatewatch_demo_role_v1";

function readDemoRole(): AppRole {
  if (typeof window === "undefined") return "admin";
  const saved = localStorage.getItem(DEMO_ROLE_KEY);
  return saved && STAFF_ROLES.some((role) => role === saved) ? (saved as AppRole) : "admin";
}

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

export function AuthProvider({
  app = "admin",
  children,
}: {
  app?: StaffOrUserApp;
  children: React.ReactNode;
}) {
  return (
    <AppContext.Provider value={app}>
      <AnyAuthProvider app={app}>{children}</AnyAuthProvider>
    </AppContext.Provider>
  );
}

function AnyAuthProvider({ app, children }: { app: StaffOrUserApp; children: React.ReactNode }) {
  const [client] = useState(getSupabaseClient);
  const sheetUrl = useSyncExternalStore(watchSheetUrl, readSheetUrl, () => "");
  if (client) return <SharedAuthProvider client={client}>{children}</SharedAuthProvider>;
  // Clients cannot sign in to a Google Sheet, so without a database the User app shows samples.
  if (app === "user") return <LocalAuthProvider as="client">{children}</LocalAuthProvider>;
  if (!isValidAppsScriptUrl(sheetUrl)) return <LocalAuthProvider>{children}</LocalAuthProvider>;
  return (
    <SheetAuthProvider key={sheetUrl} url={sheetUrl}>
      {children}
    </SheetAuthProvider>
  );
}

const readSheetUrl = () => readSavedAppsScriptConfig().webAppUrl;
const watchSheetUrl = (onChange: () => void) => {
  window.addEventListener(APPS_SCRIPT_CHANGED, onChange);
  return () => window.removeEventListener(APPS_SCRIPT_CHANGED, onChange);
};

function rolePermits(user: AppUser | null, permission: AppPermission): boolean {
  return Boolean(user?.isActive) && ROLE_DEFINITIONS[user!.role].permissions.includes(permission);
}

function SharedAuthProvider({
  client,
  children,
}: {
  client: SupabaseClient;
  children: React.ReactNode;
}) {
  // undefined until the saved session has been checked.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [needsPassword, setNeedsPassword] = useState(openedFromEmail);

  useEffect(() => {
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setNeedsPassword(true);
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, [client]);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    try {
      const next = await loadProfile(client, userId);
      setProfile(next);
      setStatus(next?.isActive ? "ready" : "no_access");
    } catch {
      // Keep someone working through a dropped connection, but never let them in on one.
      setStatus((current) => (current === "ready" ? current : "unavailable"));
    }
  }, [client, userId]);

  useEffect(() => {
    if (userId === undefined) return;
    setProfile(null);
    if (userId === null) {
      setStatus("signed_out");
      return;
    }
    setStatus("loading");
    void refreshProfile();
    // Picks up a changed role, or an account that was switched off.
    const onFocus = () => void refreshProfile();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [userId, refreshProfile]);

  const currentUser = status === "ready" ? profile : null;
  const value = useMemo<AuthContextType>(
    () => ({
      mode: "shared",
      provider: "supabase",
      status,
      needsPassword,
      linkError: openedLinkError,
      retry: refreshProfile,
      currentUser,
      isAuthenticated: currentUser !== null,
      activeRole: currentUser?.role ?? "security_operator",
      login: async (email, password = "") => {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        return error ? { success: false, error: error.message } : { success: true };
      },
      logout: async () => {
        const { error } = await client.auth.signOut();
        if (error) throw new Error(`Could not sign out: ${error.message}`);
      },
      setPassword: async (password) => {
        const { error } = await client.auth.updateUser({ password });
        if (error) return { success: false, error: error.message };
        setNeedsPassword(false);
        return { success: true };
      },
      hasPermission: (permission) => rolePermits(currentUser, permission),
      hasRole: (roles) =>
        currentUser !== null && (Array.isArray(roles) ? roles : [roles]).includes(currentUser.role),
      updateUser: async (_userId, updates) => {
        const { error } = await client.rpc("update_my_profile", {
          full_name: updates.fullName ?? "",
          badge_number: updates.badgeNumber ?? "",
          department: updates.department ?? "",
        });
        if (error) return { success: false, error: explainError(error) };
        await refreshProfile();
        return { success: true };
      },
      requestPasswordReset: async (email) => {
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        return error
          ? { success: false, message: error.message }
          : { success: true, message: "If this account exists, a reset link is on its way." };
      },
    }),
    [client, status, needsPassword, currentUser, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const SIGN_IN_KEY = "gatewatch_sheet_sign_in_v1";

/** Whether this sheet asked for sign-in last time, so a lost connection does not open the app. */
function rememberedSignIn(url: string): boolean | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SIGN_IN_KEY) ?? "null") as {
      url: string;
      on: boolean;
    } | null;
    return saved?.url === url ? saved.on : null;
  } catch {
    return null;
  }
}

const toUser = (staff: StaffRow): AppUser => ({
  id: staff.id,
  email: staff.email,
  fullName: staff.full_name,
  role: staff.role,
  badgeNumber: staff.badge_number,
  department: staff.department,
  isActive: staff.status === "active",
  lastLoginAt: staff.last_sign_in_at,
  createdAt: staff.created_at ?? "",
});

/** Messages from the script are written for people; network ones are not. */
export function explainSheetError(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  return !text || /fetch|HTTP|abort|JSON|token/i.test(text)
    ? "Google Sheets did not answer. Check the connection and try again"
    : text;
}

/**
 * Staff kept in the STAFF tab of the Google Sheet. The Apps Script checks the session and role on
 * every request; hiding screens here is only for convenience.
 */
function SheetAuthProvider({ url, children }: { url: string; children: React.ReactNode }) {
  const [client] = useState(() => new AppsScriptClient({ webAppUrl: url, apiKey: "" }));
  const [on, setOn] = useState(() => rememberedSignIn(url));
  const [contact, setContact] = useState<"asking" | "ok" | "failed">("asking");
  const [session, setSession] = useState<SheetSession | null>(() => readSheetSession(url));

  const check = useCallback(async () => {
    try {
      const { data } = await client.records<{ on: boolean }>("signInStatus", {});
      const next = Boolean(data?.on);
      localStorage.setItem(SIGN_IN_KEY, JSON.stringify({ url, on: next }));
      setOn(next);
      setContact("ok");
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      // A script from before sign-in existed does not know the question.
      const older = /Unknown POST action|Invalid API Key/.test(text);
      setOn((current) => (older ? false : (current ?? false)));
      setContact(older ? "ok" : "failed");
    }
  }, [client, url]);

  useEffect(() => void check(), [check]);
  useEffect(() => onSheetSessionEnd(() => setSession(null)), []);

  const keep = useCallback(
    (next: Omit<SheetSession, "url">) => {
      const saved = { ...next, url };
      saveSheetSession(saved);
      setSession(saved);
    },
    [url],
  );

  // Picks up a changed role, or an account that was switched off. Without a connection the person
  // keeps working with what is on this device until the session runs out.
  const refresh = useCallback(async () => {
    await check();
    const current = readSheetSession(url);
    if (!current) {
      setSession(null);
      return;
    }
    try {
      const { data } = await client.records<{ staff: StaffRow }>("mySession", {});
      if (data) keep({ ...current, staff: data.staff });
    } catch {
      // A refusal has already signed the person out.
    }
  }, [check, client, keep, url]);

  const signedIn = session !== null;
  useEffect(() => {
    if (!on || !signedIn) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [on, signedIn, refresh]);

  const until = session?.until;
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(clearSheetSession, Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);

  const value = useMemo<AuthContextType>(() => {
    const user = session ? toUser(session.staff) : null;
    const attempt = async (run: () => Promise<unknown>): Promise<AuthResult> => {
      try {
        await run();
        return { success: true };
      } catch (error) {
        return { success: false, error: explainSheetError(error) };
      }
    };
    const signIn = (body: Record<string, unknown>) =>
      attempt(async () => {
        const { data } = await client.records<Omit<SheetSession, "url">>("signIn", body);
        if (!data) throw new Error("Could not sign in");
        keep(data);
      });
    return {
      mode: "shared",
      provider: "sheets",
      status: user
        ? "ready"
        : on === null || contact === "asking"
          ? "loading"
          : contact === "ok"
            ? "signed_out"
            : "unavailable",
      needsPassword: false,
      linkError: null,
      retry: refresh,
      currentUser: user,
      isAuthenticated: user !== null,
      activeRole: user?.role ?? "security_operator",
      login: (email, password = "") => signIn({ email, password }),
      signInWithCode: (email, code, password) => signIn({ email, code, password }),
      askForAccess: (email, fullName) =>
        attempt(() => client.records("askForAccess", { email, full_name: fullName })),
      logout: async () => {
        await client.records("signOut", {}).catch(() => undefined);
        clearSheetSession();
      },
      setPassword: async () => ({ success: false, error: "Use a one-time code" }),
      hasPermission: (permission) => rolePermits(user, permission),
      hasRole: (roles) =>
        user !== null && (Array.isArray(roles) ? roles : [roles]).includes(user.role),
      updateUser: (_userId, updates) =>
        attempt(async () => {
          const { data } = await client.records<{ staff: StaffRow }>("updateMyProfile", {
            changes: {
              full_name: updates.fullName,
              badge_number: updates.badgeNumber,
              department: updates.department,
            },
          });
          if (data && session) keep({ ...session, staff: data.staff });
        }),
      requestPasswordReset: async () => ({
        success: false,
        message: "Ask your administrator for a new one-time code",
      }),
    };
  }, [client, session, on, contact, refresh, keep]);

  const { login, signInWithCode, askForAccess } = value;
  const sheet = useMemo(
    () => (on ? { sheetNeedsSignIn: true, login, signInWithCode, askForAccess } : undefined),
    [on, login, signInWithCode, askForAccess],
  );

  // The app opens without asking anyone to sign in. That is safe only because the script itself
  // refuses every request without a session, so nothing from the sheet is shown or saved here.
  if (on === false || !session) {
    return <LocalAuthProvider sheet={sheet}>{children}</LocalAuthProvider>;
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** The demo account used while no database is connected. It is not a security control. */
function LocalAuthProvider({
  as,
  sheet,
  children,
}: {
  as?: "client";
  sheet?: Partial<AuthContextType> | undefined;
  children: React.ReactNode;
}) {
  const [admin, setAdmin] = useState<AppUser>(loadInitialOperator);
  const [chosenRole, setDemoRole] = useState<AppRole>(readDemoRole);
  const demoRole = as ?? chosenRole;
  const currentUser = demoRole !== "admin" ? DEMO_STAFF[demoRole] : admin;

  useEffect(() => {
    localStorage.setItem(CURRENT_USER_STORAGE_KEY, admin.id);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify([admin]));
  }, [admin]);

  const chooseDemoRole = useCallback((role: AppRole) => {
    localStorage.setItem(DEMO_ROLE_KEY, role);
    setDemoRole(role);
  }, []);

  const activeRole: AppRole = currentUser.role;

  const hasPermission = useCallback(
    (permission: AppPermission) => rolePermits(currentUser, permission),
    [currentUser],
  );

  const hasRole = useCallback(
    (roles: AppRole | AppRole[]): boolean => {
      return (Array.isArray(roles) ? roles : [roles]).includes(currentUser.role);
    },
    [currentUser],
  );

  const login = useCallback(
    async (email: string): Promise<{ success: boolean; error?: string }> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail !== admin.email.toLowerCase()) {
        return {
          success: false,
          error: `The configured operator account (${admin.email}) is the only account available.`,
        };
      }

      setAdmin({ ...admin, lastLoginAt: new Date().toISOString() });
      chooseDemoRole("admin");
      return { success: true };
    },
    [admin, chooseDemoRole],
  );

  const logout = useCallback(async () => {
    localStorage.removeItem(DEMO_ROLE_KEY);
    setDemoRole("admin");
  }, []);

  const updateUser = useCallback(
    async (
      userId: string,
      updates: Partial<AppUser>,
    ): Promise<{ success: boolean; error?: string }> => {
      if (currentUser.id !== userId || currentUser.role !== "admin") {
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
      setAdmin(updatedOperator);
      return { success: true };
    },
    [currentUser],
  );

  const requestPasswordReset = useCallback(
    async () => ({
      success: false,
      message: "Password reset requires a connected database.",
    }),
    [],
  );

  const contextValue = useMemo<AuthContextType>(
    () => ({
      mode: "local",
      provider: "browser",
      status: "ready",
      needsPassword: false,
      linkError: null,
      retry: async () => {},
      setPassword: async () => ({ success: false, error: "No database is connected." }),
      currentUser,
      isAuthenticated: currentUser.isActive,
      demoRole,
      chooseDemoRole,
      activeRole,
      login,
      logout,
      hasPermission,
      hasRole,
      updateUser,
      requestPasswordReset,
      ...sheet,
    }),
    [
      sheet,
      currentUser,
      demoRole,
      chooseDemoRole,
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
