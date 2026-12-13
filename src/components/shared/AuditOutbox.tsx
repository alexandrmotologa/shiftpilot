"use client";

import { BellRing, CheckCircle2, Clock, Mail, MessageSquare, Webhook } from "lucide-react";
import { useState } from "react";
import { useShiftStore } from "@/lib/storage/store";
import { OutboxMessage } from "@/lib/storage/types";

function ChannelIcon({ channel }: { channel: OutboxMessage["channel"] }) {
  if (channel === "email") return <Mail className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />;
  if (channel === "sms") return <BellRing className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />;
  if (channel === "webhook") return <Webhook className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
  return <MessageSquare className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
}

export function AuditOutbox() {
  const { state, recordOutboxMessage } = useShiftStore();
  const [webhookUrl, setWebhookUrl] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleTestWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatching(true);
    setFeedback(null);

    const latestOutbox = state.outbox[0];
    const subject = latestOutbox?.subject ?? "ShiftPilot Coverage Digest";
    const body =
      latestOutbox?.body ??
      "Operational roster verification triggered from ShiftPilot Outbox.";

    try {
      const res = await fetch("/api/webhooks/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim() || undefined,
          subject,
          body,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        delivered?: boolean;
        mode?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Webhook dispatch failed.");
      }

      await recordOutboxMessage({
        id: `out-${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        channel: "webhook",
        recipient: webhookUrl.trim() || "Configured Server Webhook",
        subject,
        body,
        status: data.delivered ? "sent" : "queued",
      });

      setFeedback({
        type: "ok",
        text:
          data.message ||
          (data.delivered
            ? "Webhook payload delivered cleanly."
            : "Logged to outbox queue."),
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to dispatch webhook.",
      });
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Audit Trail (7 cols) */}
      <section className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Compliance Audit Trail</h2>
            <p className="text-xs text-slate-400">
              Immutable decision log across intake, rest-gap validation, and sign-offs
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {state.auditLog.length} events
          </span>
        </div>

        <ul className="mt-4 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
          {state.auditLog.map((event) => (
            <li
              key={event.id}
              className="rounded-xl border border-slate-800/80 bg-[#090d1a] px-3.5 py-2.5 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-200">{event.actor}</span>
                <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-400">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {new Date(event.createdAt).toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "UTC",
                  })}{" "}
                  UTC
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{event.summary}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Integration Outbox (5 cols) */}
      <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0e1223] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Notification Outbox</h2>
              <p className="text-xs text-slate-400">
                Slack, email, SMS, and SSRF-checked webhook delivery queue
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {state.outbox.length} messages
            </span>
          </div>

          <ul className="mt-4 space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
            {state.outbox.map((msg) => (
              <li
                key={msg.id}
                className="rounded-xl border border-slate-800/80 bg-[#090d1a] px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 truncate">
                    <ChannelIcon channel={msg.channel} />
                    {msg.recipient}
                  </span>
                  <span
                    className={`whitespace-nowrap flex-shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] ${
                      msg.status === "sent"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : msg.status === "failed"
                        ? "bg-red-500/15 text-red-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {msg.status === "sent"
                      ? "Delivered"
                      : msg.status === "failed"
                      ? "Failed"
                      : "Queued"}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-200">{msg.subject}</p>
                <p className="mt-0.5 text-xs text-slate-400 line-clamp-2">{msg.body}</p>
              </li>
            ))}
          </ul>
        </div>

        <form onSubmit={handleTestWebhook} className="border-t border-slate-800/80 pt-3 space-y-2">
          <label htmlFor="outbox-webhook-url" className="block text-xs font-medium text-slate-300">
            Dispatch latest alert to external webhook (optional)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="outbox-webhook-url"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.example.com/shiftpilot"
              className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#090d1a] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            />
            <button
              type="submit"
              disabled={dispatching}
              className="min-h-[44px] whitespace-nowrap flex-shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 active:scale-[0.98] transition disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {dispatching ? "Sending..." : "Dispatch Webhook"}
            </button>
          </div>
          {feedback && (
            <p
              className={`flex items-center gap-1.5 text-xs ${
                feedback.type === "ok" ? "text-emerald-300" : "text-red-300"
              }`}
              role="status"
            >
              {feedback.type === "ok" && <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />}
              {feedback.text}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
