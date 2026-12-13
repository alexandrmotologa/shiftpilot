"use client";

import { RotateCcw, Settings, Shield, X } from "lucide-react";
import { useState } from "react";
import { useEscapeClose } from "@/lib/hooks/useEscapeClose";
import { ByokSettings, useShiftStore } from "@/lib/storage/store";

function SettingsModalBody({
  initialProvider,
  initialApiKey,
  onClose,
}: {
  initialProvider: ByokSettings["provider"];
  initialApiKey: string;
  onClose: () => void;
}) {
  const { setByok, storageMode, workspaceId, restoreSeedWorkspace } =
    useShiftStore();
  const [provider, setProvider] = useState<ByokSettings["provider"]>(initialProvider);
  const [apiKey, setApiKey] = useState(initialApiKey);
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setByok({ provider, apiKey: apiKey.trim() });
    setStatusMessage("Session AI parser settings saved.");
  };

  const handleRestore = async () => {
    setRestoring(true);
    setStatusMessage(null);
    try {
      await restoreSeedWorkspace();
      setStatusMessage("Sample 7-day shift roster restored for this session.");
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Unable to restore sample roster."
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#0e1223] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_60px_rgba(0,0,0,0.65)]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <div>
            <h2 id="settings-modal-title" className="text-base font-semibold text-slate-100">
              Workspace &amp; Parser Settings
            </h2>
            <p className="text-xs text-slate-400">
              Optional session BYOK key and persistence telemetry
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 bg-[#090d1a] text-slate-300 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-slate-800 bg-[#090d1a] p-3.5 text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">Persistence Mode</span>
          <span className="font-mono font-medium text-emerald-300">
            {storageMode === "supabase" ? "Supabase Postgres" : "Browser Session Storage"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">Active Workspace ID</span>
          <span className="font-mono text-slate-200">{workspaceId}</span>
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-3.5">
        <div>
          <label htmlFor="ai-provider-select" className="block text-xs font-medium text-slate-300 mb-1.5">
            Call-Out Parser Provider
          </label>
          <select
            id="ai-provider-select"
            value={provider}
            onChange={(e) =>
              setProvider(e.target.value as ByokSettings["provider"])
            }
            className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <option value="auto">Auto (Server Key or Deterministic RO/EN)</option>
            <option value="deterministic">Deterministic RO/EN Parser Only</option>
            <option value="gemini">Google Gemini (BYOK)</option>
            <option value="openai">OpenAI GPT-4o-mini (BYOK)</option>
            <option value="anthropic">Anthropic Claude Haiku (BYOK)</option>
          </select>
        </div>

        <div>
          <label htmlFor="ai-byok-key" className="block text-xs font-medium text-slate-300 mb-1.5">
            Optional Session API Key (held in browser sessionStorage only)
          </label>
          <input
            id="ai-byok-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Leave blank to use server key or deterministic fallback"
            className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={handleRestore}
            disabled={restoring}
            className="min-h-[44px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg border border-slate-700 bg-[#090d1a] px-3.5 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-500 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {restoring ? "Restoring..." : "Restore Sample Roster"}
          </button>

          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Save Settings
          </button>
        </div>
        {statusMessage && (
          <p className="text-xs text-emerald-300" role="status">
            {statusMessage}
          </p>
        )}
      </form>
    </div>
  );
}

export function SettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { byok } = useShiftStore();
  useEscapeClose(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <SettingsModalBody
        key={`${byok.provider}:${byok.apiKey}`}
        initialProvider={byok.provider}
        initialApiKey={byok.apiKey}
        onClose={onClose}
      />
    </div>
  );
}
