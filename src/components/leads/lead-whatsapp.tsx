"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Loader2, MessageCircle, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Panel, Pill } from "@/components/ui/primitives";
import { crmFetch } from "@/lib/api/crm-fetch";
import { fmtDateTime } from "@/lib/format";

type Message = { id: string; direction: "inbound" | "outbound"; author: "customer" | "mia" | "human"; text: string | null; type: string; at: string | null };
type Channel = { connected: boolean; agentMode: "off" | "lead_only" | "mia"; miaActive: boolean; miaPausedUntil: string | null; canReply: boolean };

const AUTHOR = {
  customer: { label: "Cliente", icon: UserRound },
  mia: { label: "MIA", icon: Bot },
  human: { label: "Ejecutivo", icon: UserRound },
};

/**
 * Conversación de WhatsApp del lead: lo que escribió el cliente, lo que respondió MIA y lo que
 * respondieron los ejecutivos. Responder desde aquí pausa a MIA con este cliente.
 */
export function LeadWhatsApp({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const url = `/api/crm/leads/${encodeURIComponent(leadId)}/whatsapp`;

  const load = useCallback(async () => {
    try {
      const response = await crmFetch(url, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "No pudimos cargar la conversación");
      setMessages(data.messages ?? []);
      setChannel(data.channel ?? null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos cargar la conversación");
    }
  }, [url]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const tick = async () => {
      if (document.visibilityState === "visible") await load();
      if (alive) timer = setTimeout(tick, 10000);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const response = await crmFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: body }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "No pudimos enviar el mensaje");
      setText("");
      toast.success(channel?.miaActive ? "Mensaje enviado. MIA queda en pausa con este cliente." : "Mensaje enviado.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No pudimos enviar el mensaje");
    } finally {
      setSending(false);
    }
  }

  const status = !channel?.connected ? (
    <Pill>WhatsApp sin conectar</Pill>
  ) : channel.miaActive ? (
    channel.miaPausedUntil ? (
      <Pill variant="warn">MIA en pausa hasta {fmtDateTime(channel.miaPausedUntil)}</Pill>
    ) : (
      <Pill variant="success">MIA atiende</Pill>
    )
  ) : (
    <Pill variant="info">{channel.agentMode === "lead_only" ? "Atienden tus ejecutivos" : "Sin respuesta automática"}</Pill>
  );

  return (
    <Panel title="Conversación de WhatsApp" subtitle="Cliente, MIA y ejecutivos en un solo hilo" action={status}>
      <div className="max-h-[480px] space-y-2 overflow-y-auto px-4 py-4">
        {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
        {!error && !messages.length ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-[var(--muted-foreground)]">
            <MessageCircle className="h-6 w-6" />
            Aún no hay mensajes de WhatsApp con este cliente.
          </div>
        ) : null}
        {messages.map((m) => {
          const who = AUTHOR[m.author] ?? AUTHOR.customer;
          const Icon = who.icon;
          const mine = m.direction === "outbound";
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                  m.author === "mia" ? "bg-[var(--accent)]" : mine ? "bg-[#e7edff]" : "bg-[var(--muted)]"
                }`}
              >
                <p className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase text-[var(--muted-foreground)]">
                  <Icon className="h-3 w-3" /> {who.label} · {m.at ? fmtDateTime(m.at) : ""}
                </p>
                <p className="whitespace-pre-line">{m.text || (m.type !== "text" ? `[${m.type}]` : "")}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {canWrite && channel?.canReply ? (
        <div className="flex items-end gap-2 border-t border-[var(--border)] px-4 py-3">
          <textarea
            className="min-h-[44px] flex-1 resize-y rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
            placeholder={channel.miaActive ? "Responde tú: MIA se pausa con este cliente" : "Escribe tu respuesta"}
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            disabled={sending || !text.trim()}
            onClick={() => void send()}
            className="inline-flex h-11 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-4 text-sm font-medium text-white disabled:opacity-60"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar
          </button>
        </div>
      ) : null}
    </Panel>
  );
}
