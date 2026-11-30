// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: System Configuration Context & Storage Sync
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
import { auditService } from "./audit-service";
import {
  DEFAULT_SYSTEM_CONFIG,
  type SystemConfiguration,
} from "./settings-types";

const SETTINGS_STORAGE_KEY = "gatewatch_system_settings_v6";

export interface SettingsContextType {
  config: SystemConfiguration;
  updateConfig: (
    updates: Partial<SystemConfiguration>,
    actor?: { userId: string; userName: string; userRole: any },
  ) => Promise<{ success: boolean; error?: string }>;
  resetToDefaults: (
    actor?: { userId: string; userName: string; userRole: any },
  ) => Promise<void>;
  exportSettingsJson: () => string;
  importSettingsJson: (
    jsonStr: string,
    actor?: { userId: string; userName: string; userRole: any },
  ) => Promise<{ success: boolean; error?: string }>;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

function loadInitialSettings(): SystemConfiguration {
  if (typeof window === "undefined") return DEFAULT_SYSTEM_CONFIG;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(DEFAULT_SYSTEM_CONFIG));
      return DEFAULT_SYSTEM_CONFIG;
    }
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SYSTEM_CONFIG, ...parsed };
  } catch {
    return DEFAULT_SYSTEM_CONFIG;
  }
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SystemConfiguration>(loadInitialSettings);

  const saveConfig = useCallback((updated: SystemConfiguration) => {
    setConfig(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to persist settings to localStorage", e);
      }
    }
  }, []);

  // Supabase table sync if available
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    async function loadRemoteSettings() {
      try {
        const { data, error } = await supabase!
          .from("system_settings")
          .select("config")
          .order("updated_at", { ascending: false })
          .limit(1)
          .single();

        if (data?.config && !error) {
          setConfig((prev) => ({ ...prev, ...data.config }));
        }
      } catch {
        // Fall back to local
      }
    }
    loadRemoteSettings();
  }, []);

  const updateConfig = useCallback(
    async (
      updates: Partial<SystemConfiguration>,
      actor?: { userId: string; userName: string; userRole: any },
    ): Promise<{ success: boolean; error?: string }> => {
      const prev = config;
      const merged: SystemConfiguration = { ...prev, ...updates };
      saveConfig(merged);

      // Record immutable audit event
      try {
        await auditService.log({
          userId: actor?.userId || "usr-admin-01",
          userName: actor?.userName || "System Administrator",
          userRole: actor?.userRole || "admin",
          action: "SETTINGS_UPDATE",
          category: "SETTINGS",
          entity: "SYSTEM_SETTINGS",
          entityId: "CONFIG-GLOBAL",
          previousValue: updates,
          newValue: merged,
          summary: `System settings updated: ${Object.keys(updates).join(", ")}.`,
        });
      } catch (err) {
        console.warn("Could not record settings audit log", err);
      }

      // Synchronize with Supabase if online
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          await supabase.from("system_settings").upsert({
            id: "global-default",
            config: merged,
            updated_at: new Date().toISOString(),
          });
        } catch {
          // ignore remote sync error
        }
      }

      return { success: true };
    },
    [config, saveConfig],
  );

  const resetToDefaults = useCallback(
    async (actor?: { userId: string; userName: string; userRole: any }) => {
      saveConfig(DEFAULT_SYSTEM_CONFIG);
      try {
        await auditService.log({
          userId: actor?.userId || "usr-admin-01",
          userName: actor?.userName || "System Administrator",
          userRole: actor?.userRole || "admin",
          action: "SETTINGS_UPDATE",
          category: "SETTINGS",
          entity: "SYSTEM_SETTINGS",
          entityId: "CONFIG-GLOBAL",
          previousValue: config,
          newValue: DEFAULT_SYSTEM_CONFIG,
          summary: "System configuration reverted to factory defaults.",
        });
      } catch {
        // Ignore
      }
    },
    [config, saveConfig],
  );

  const exportSettingsJson = useCallback((): string => {
    return JSON.stringify(config, null, 2);
  }, [config]);

  const importSettingsJson = useCallback(
    async (
      jsonStr: string,
      actor?: { userId: string; userName: string; userRole: any },
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        const parsed = JSON.parse(jsonStr);
        if (typeof parsed !== "object" || parsed === null) {
          return { success: false, error: "Invalid JSON format." };
        }
        await updateConfig(parsed, actor);
        return { success: true };
      } catch (e: any) {
        return { success: false, error: e?.message || "Failed to parse JSON configuration." };
      }
    },
    [updateConfig],
  );

  const contextValue = useMemo<SettingsContextType>(
    () => ({
      config,
      updateConfig,
      resetToDefaults,
      exportSettingsJson,
      importSettingsJson,
    }),
    [config, updateConfig, resetToDefaults, exportSettingsJson, importSettingsJson],
  );

  return <SettingsContext.Provider value={contextValue}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextType {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return context;
}
