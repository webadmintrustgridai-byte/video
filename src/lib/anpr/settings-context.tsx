// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: System Configuration Context & Storage Sync
// ============================================================================

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { explainError } from "./shared-store";
import { getSupabaseClient } from "./supabase-client";
import { auditService } from "./audit-service";
import { DEFAULT_SYSTEM_CONFIG, type SystemConfiguration } from "./settings-types";

const SETTINGS_STORAGE_KEY = "gatewatch_system_settings_v6";

export interface SettingsContextType {
  config: SystemConfiguration;
  updateConfig: (
    updates: Partial<SystemConfiguration>,
    actor?: { userId: string; userName: string; userRole: any },
  ) => Promise<{ success: boolean; error?: string }>;
  resetToDefaults: (actor?: { userId: string; userName: string; userRole: any }) => Promise<void>;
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

/** Saves to the shared database first, when there is one. Returns a message when it was refused. */
async function saveShared(config: SystemConfiguration): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { error } = await supabase
    .from("system_settings")
    .upsert({ id: "global-default", config, updated_at: new Date().toISOString() });
  return error ? explainError(error) : null;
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
          .maybeSingle();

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
      const problem = await saveShared(merged);
      if (problem) return { success: false, error: problem };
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
          previousValue: { ...prev } as Record<string, unknown>,
          newValue: { ...merged } as Record<string, unknown>,
          summary: `System settings updated: ${Object.keys(updates).join(", ")}.`,
        });
      } catch (err) {
        console.warn("Could not record settings audit log", err);
      }

      return { success: true };
    },
    [config, saveConfig],
  );

  const resetToDefaults = useCallback(
    async (actor?: { userId: string; userName: string; userRole: any }) => {
      const problem = await saveShared(DEFAULT_SYSTEM_CONFIG);
      if (problem) {
        toast.error(problem);
        return;
      }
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
          previousValue: { ...config } as Record<string, unknown>,
          newValue: { ...DEFAULT_SYSTEM_CONFIG } as Record<string, unknown>,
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
