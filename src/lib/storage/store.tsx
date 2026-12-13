"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createSeedState } from "../data/seed";
import {
  applyAssignReplacement,
  applyCreateOperator,
  applyEscalateShift,
  applyRecordOutboxMessage,
  applyReportCallout,
  applyRestoreShiftCoverage,
  applySplitShift,
  applyUpdateOperator,
  applyUpdatePolicy,
  loadLocalWorkspaceState,
  saveLocalWorkspaceState,
} from "./local-store";
import {
  CallOutIntent,
  LaborPolicy,
  Operator,
  OutboxMessage,
  ShiftAppState,
} from "./types";

export interface ByokSettings {
  provider: "auto" | "gemini" | "openai" | "anthropic" | "deterministic";
  apiKey: string;
}

interface ShiftStoreContextValue {
  state: ShiftAppState;
  hydrated: boolean;
  storageMode: "supabase" | "local";
  workspaceId: string;
  byok: ByokSettings;
  setByok: (settings: ByokSettings) => void;
  reportCallout: (input: {
    shiftId: string;
    reason: string;
    intent: CallOutIntent;
    actor: string;
  }) => Promise<void>;
  assignReplacement: (input: {
    shiftId: string;
    replacementOperatorId: string;
    managerName: string;
  }) => Promise<void>;
  splitShift: (input: { shiftId: string; managerName: string }) => Promise<void>;
  escalateShift: (input: {
    shiftId: string;
    managerName: string;
    note?: string;
  }) => Promise<void>;
  createOperator: (operator: Operator) => Promise<void>;
  updateOperator: (operator: Operator) => Promise<void>;
  updatePolicy: (policy: LaborPolicy) => Promise<void>;
  recordOutboxMessage: (message: OutboxMessage) => Promise<void>;
  restoreShiftCoverage: (input: {
    shiftId: string;
    managerName: string;
  }) => Promise<void>;
  restoreSeedWorkspace: () => Promise<void>;
}

const ShiftStoreContext = createContext<ShiftStoreContextValue | null>(null);

const WORKSPACE_KEY = "shiftpilot_workspace_id";
const BYOK_SESSION_KEY = "shiftpilot_byok_session";

function getOrCreateWorkspaceId(): string {
  if (typeof window === "undefined") return "default";
  try {
    const existing = window.localStorage.getItem(WORKSPACE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,32}$/.test(existing)) {
      return existing;
    }
    const created = `ws-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(WORKSPACE_KEY, created);
    return created;
  } catch {
    return "default";
  }
}

export function ShiftStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ShiftAppState>(() => createSeedState());
  const [hydrated, setHydrated] = useState(false);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [workspaceId, setWorkspaceId] = useState("default");
  const [byok, setByokState] = useState<ByokSettings>({
    provider: "auto",
    apiKey: "",
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const wsId = getOrCreateWorkspaceId();
      let loadedByok: ByokSettings | null = null;
      try {
        const savedByok = window.sessionStorage.getItem(BYOK_SESSION_KEY);
        if (savedByok) {
          const parsed = JSON.parse(savedByok) as Partial<ByokSettings>;
          loadedByok = {
            provider: parsed.provider ?? "auto",
            apiKey: parsed.apiKey ?? "",
          };
        }
      } catch {
        // ignore session storage errors
      }

      try {
        const res = await fetch(`/api/workspace?workspaceId=${encodeURIComponent(wsId)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as {
            mode: "supabase" | "local";
            state?: ShiftAppState;
          };
          if (!cancelled && data.mode === "supabase" && data.state) {
            setWorkspaceId(wsId);
            if (loadedByok) setByokState(loadedByok);
            setStorageMode("supabase");
            setState(data.state);
            setHydrated(true);
            return;
          }
        }
      } catch {
        // Fallback to localStorage below
      }

      if (!cancelled) {
        const local = loadLocalWorkspaceState(wsId);
        setWorkspaceId(wsId);
        if (loadedByok) setByokState(loadedByok);
        setStorageMode("local");
        setState(local);
        setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setByok = useCallback((settings: ByokSettings) => {
    setByokState(settings);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(BYOK_SESSION_KEY, JSON.stringify(settings));
      } catch {
        // ignore
      }
    }
  }, []);

  const runMutation = useCallback(
    async (
      localTransform: (prev: ShiftAppState) => ShiftAppState,
      remotePayload: Record<string, unknown>
    ) => {
      const optimisticNext = localTransform(state);

      if (storageMode === "supabase") {
        const res = await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId,
            mutation: remotePayload,
          }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || "Failed to persist workspace change.");
        }
        const payload = (await res.json()) as { state: ShiftAppState };
        setState(payload.state);
        return;
      }

      saveLocalWorkspaceState(workspaceId, optimisticNext);
      setState(optimisticNext);
    },
    [state, storageMode, workspaceId]
  );

  const reportCallout = useCallback(
    async (input: {
      shiftId: string;
      reason: string;
      intent: CallOutIntent;
      actor: string;
    }) => {
      await runMutation(
        (prev) => applyReportCallout(prev, input),
        { type: "report_callout", ...input }
      );
    },
    [runMutation]
  );

  const assignReplacement = useCallback(
    async (input: {
      shiftId: string;
      replacementOperatorId: string;
      managerName: string;
    }) => {
      await runMutation(
        (prev) => applyAssignReplacement(prev, input),
        { type: "assign_replacement", ...input }
      );
    },
    [runMutation]
  );

  const splitShift = useCallback(
    async (input: { shiftId: string; managerName: string }) => {
      await runMutation(
        (prev) => applySplitShift(prev, input),
        { type: "split_shift", ...input }
      );
    },
    [runMutation]
  );

  const escalateShift = useCallback(
    async (input: { shiftId: string; managerName: string; note?: string }) => {
      await runMutation(
        (prev) => applyEscalateShift(prev, input),
        { type: "escalate_shift", ...input }
      );
    },
    [runMutation]
  );

  const createOperator = useCallback(
    async (operator: Operator) => {
      await runMutation(
        (prev) => applyCreateOperator(prev, operator),
        { type: "create_operator", operator }
      );
    },
    [runMutation]
  );

  const updateOperator = useCallback(
    async (operator: Operator) => {
      await runMutation(
        (prev) => applyUpdateOperator(prev, operator),
        { type: "update_operator", operator }
      );
    },
    [runMutation]
  );

  const updatePolicy = useCallback(
    async (policy: LaborPolicy) => {
      await runMutation(
        (prev) => applyUpdatePolicy(prev, policy),
        { type: "update_policy", policy }
      );
    },
    [runMutation]
  );

  const recordOutboxMessage = useCallback(
    async (message: OutboxMessage) => {
      await runMutation(
        (prev) => applyRecordOutboxMessage(prev, message),
        { type: "record_outbox", message }
      );
    },
    [runMutation]
  );

  const restoreShiftCoverage = useCallback(
    async (input: { shiftId: string; managerName: string }) => {
      await runMutation(
        (prev) => applyRestoreShiftCoverage(prev, input),
        { type: "restore_shift_coverage", ...input }
      );
    },
    [runMutation]
  );

  const restoreSeedWorkspace = useCallback(async () => {
    await runMutation(() => createSeedState(), { type: "reset_workspace" });
  }, [runMutation]);

  return (
    <ShiftStoreContext.Provider
      value={{
        state,
        hydrated,
        storageMode,
        workspaceId,
        byok,
        setByok,
        reportCallout,
        assignReplacement,
        splitShift,
        escalateShift,
        createOperator,
        updateOperator,
        updatePolicy,
        recordOutboxMessage,
        restoreShiftCoverage,
        restoreSeedWorkspace,
      }}
    >
      {children}
    </ShiftStoreContext.Provider>
  );
}

export function useShiftStore(): ShiftStoreContextValue {
  const ctx = useContext(ShiftStoreContext);
  if (!ctx) {
    throw new Error("useShiftStore must be used inside ShiftStoreProvider.");
  }
  return ctx;
}
