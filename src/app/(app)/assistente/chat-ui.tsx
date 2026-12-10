"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Bot, Check, Database, History, Loader2, Plus, X } from "lucide-react";
import { cn } from "@/lib/format";

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: unknown };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: Block[];
  created_at: string;
}

export interface ChatAction {
  id: string;
  summary: string;
  reason: string | null;
  details: string[] | null;
  status: "pending" | "executed" | "rejected" | "failed";
  result: { applied?: string[]; error?: string | null } | null;
  created_at: string;
}

const SYSTEM_PREFIX = "[Sistema]";

const TOOL_LABEL: Record<string, string> = {
  get_profile: "Consultou seu perfil",
  get_active_plan: "Consultou seu plano de treino",
  search_exercises: "Pesquisou exercícios",
  get_exercise_progress: "Analisou seu histórico de cargas",
  get_training_frequency: "Analisou sua frequência",
  list_recent_sessions: "Consultou seus últimos treinos",
  save_memory: "Anotou uma informação sobre você",
  propose_changes: "Preparou uma proposta de alteração",
};

const SUGGESTIONS = [
  "Monte um treino ABC com foco em hipertrofia, considerando minha disponibilidade",
  "Estou evoluindo no supino?",
  "Quero trocar a cadeira extensora por outro exercício",
  "Quero adicionar panturrilha no treino de pernas",
  "Sinto que meu treino de peito está leve. Quero aumentar a intensidade",
  "Como foi minha frequência nas últimas semanas?",
];

export function ChatUI({
  conversationId: initialId,
  conversations,
  initialMessages,
  initialActions,
  initialPrompt,
}: {
  conversationId: string | null;
  conversations: { id: string; title: string; updated_at: string }[];
  initialMessages: ChatMessage[];
  initialActions: ChatAction[];
  initialPrompt?: string;
}) {
  const router = useRouter();
  const [conversationId, setConversationId] = useState(initialId);
  const [messages, setMessages] = useState(initialMessages);
  const [actions, setActions] = useState(initialActions);
  const [input, setInput] = useState(initialPrompt ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, actions.length, loading]);

  // Linha do tempo: cada cartão de proposta aparece logo após a explicação da IA que o acompanha
  const timeline = useMemo(() => {
    type Item = { kind: "msg"; msg: ChatMessage } | { kind: "action"; action: ChatAction };
    const items: Item[] = messages.map((m) => ({ kind: "msg", msg: m }));
    for (const a of [...actions].sort((x, y) => x.created_at.localeCompare(y.created_at))) {
      const hasText = (m: ChatMessage) => m.role === "assistant" && m.content.some((b) => b.type === "text");
      let idx = items.findIndex((it) => it.kind === "msg" && it.msg.created_at >= a.created_at && hasText(it.msg));
      if (idx === -1) idx = items.findLastIndex((it) => it.kind === "msg" && it.msg.created_at <= a.created_at);
      items.splice(idx + 1, 0, { kind: "action", action: a });
    }
    return items;
  }, [messages, actions]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || loading) return;
    setError(null);
    setInput("");
    setLoading(true);
    const tempId = `tmp-${crypto.randomUUID()}`;
    setMessages((m) => [...m, { id: tempId, role: "user", content: [{ type: "text", text: message }], created_at: new Date().toISOString() }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message }),
      });
      const data = await res.json();
      if (data.conversationId && data.conversationId !== conversationId) {
        setConversationId(data.conversationId);
        window.history.replaceState(null, "", `/assistente?c=${data.conversationId}`);
      }
      setMessages((m) => [...m.filter((x) => x.id !== tempId), ...((data.messages ?? []) as ChatMessage[])]);
      setActions((a) => [...a, ...((data.pendingActions ?? []) as ChatAction[])]);
      if (!res.ok) setError(data.error ?? "Algo deu errado.");
    } catch {
      setError("Sem conexão. Tente novamente.");
      setMessages((m) => m.filter((x) => x.id !== tempId));
      setInput(message);
    } finally {
      setLoading(false);
    }
  }

  async function decide(id: string, decision: "approve" | "reject") {
    setActions((a) => a.map((x) => (x.id === id ? { ...x, status: decision === "approve" ? "executed" : "rejected" } : x)));
    const res = await fetch(`/api/chat/actions/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json();
    if (data.action) setActions((a) => a.map((x) => (x.id === id ? { ...x, ...data.action } : x)));
    if (data.note)
      setMessages((m) => [...m, { id: `note-${id}`, role: "user", content: [{ type: "text", text: data.note }], created_at: new Date().toISOString() }]);
    else if (!res.ok) setError(data.error ?? "Não foi possível concluir.");
    router.refresh();
  }

  const empty = timeline.length === 0;

  return (
    <div className="-mt-5 flex min-h-[calc(100dvh-8.5rem)] flex-col">
      <div className="sticky top-12 z-20 -mx-4 flex items-center gap-2 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-lg">
        <Bot className="text-accent" size={20} />
        <p className="flex-1 truncate font-semibold">
          {conversations.find((c) => c.id === conversationId)?.title ?? "Coach IA"}
        </p>
        <button onClick={() => setShowHistory(true)} className="btn-ghost px-2.5 py-1.5" aria-label="Conversas anteriores">
          <History size={16} />
        </button>
        <Link href="/assistente" className="btn-ghost px-2.5 py-1.5" aria-label="Nova conversa">
          <Plus size={16} />
        </Link>
      </div>

      <div className="flex-1 space-y-3 py-4">
        {empty && (
          <div className="pt-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              <Bot size={28} />
            </div>
            <h1 className="text-xl font-bold">Seu personal trainer</h1>
            <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
              Conheço seu perfil, seus treinos e seu histórico. Posso montar, ajustar e analisar — e só altero algo com sua aprovação.
            </p>
            <div className="mt-5 grid gap-2 text-left">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="card p-3 text-sm hover:border-accent/50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {timeline.map((item) =>
          item.kind === "action" ? (
            <ActionCard key={item.action.id} action={item.action} onDecide={decide} />
          ) : (
            <MessageView key={item.msg.id} msg={item.msg} />
          ),
        )}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Loader2 size={16} className="animate-spin" /> Analisando seus dados...
          </div>
        )}
        {error && <p className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{error}</p>}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] -mx-4 border-t border-line bg-bg/95 px-4 py-2 backdrop-blur-lg"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px";
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder="Pergunte ou peça uma alteração..."
            className="input max-h-36 resize-none"
          />
          <button className="btn-primary h-11 w-11 shrink-0 p-0" disabled={loading || !input.trim()} aria-label="Enviar">
            <ArrowUp size={20} />
          </button>
        </div>
      </form>

      {showHistory && (
        <div className="fixed inset-0 z-50 bg-black/60" onClick={() => setShowHistory(false)}>
          <div className="safe-bottom absolute inset-x-0 bottom-0 max-h-[75dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Conversas</h2>
              <button onClick={() => setShowHistory(false)} className="p-1 text-muted"><X size={20} /></button>
            </div>
            <ul className="divide-y divide-line">
              {conversations.map((c) => (
                <li key={c.id}>
                  <Link href={`/assistente?c=${c.id}`} onClick={() => setShowHistory(false)} className={cn("block py-3", c.id === conversationId && "text-accent")}>
                    <p className="truncate">{c.title}</p>
                    <p className="text-xs text-muted">{new Date(c.updated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>
                  </Link>
                </li>
              ))}
              {conversations.length === 0 && <li className="py-3 text-sm text-muted">Nenhuma conversa ainda.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function MessageView({ msg }: { msg: ChatMessage }) {
  const texts = msg.content.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text");
  const tools = msg.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");

  if (msg.role === "user") {
    if (texts.length === 0) return null; // tool_result
    return (
      <>
        {texts.map((t, i) =>
          t.text.startsWith(SYSTEM_PREFIX) ? (
            <p key={i} className="mx-auto max-w-[90%] text-center text-xs text-muted">
              {t.text.slice(SYSTEM_PREFIX.length).trim()}
            </p>
          ) : (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-accent-ink">{t.text}</div>
            </div>
          ),
        )}
      </>
    );
  }

  return (
    <div className="space-y-2">
      {texts.map((t, i) => (
        <div key={i} className="prose-chat max-w-[95%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{t.text}</ReactMarkdown>
        </div>
      ))}
      {tools.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tools.map((t) => (
            <span key={t.id} className="chip">
              <Database size={11} /> {TOOL_LABEL[t.name] ?? t.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ActionCard({ action, onDecide }: { action: ChatAction; onDecide: (id: string, d: "approve" | "reject") => void }) {
  const [busy, setBusy] = useState(false);
  const status = action.status;
  return (
    <div
      className={cn(
        "card border-2",
        status === "pending" && "border-accent/60",
        status === "executed" && "border-up/40",
        (status === "rejected" || status === "failed") && "border-line opacity-80",
      )}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-accent">
        {status === "pending" ? "Proposta — aguardando sua aprovação" : status === "executed" ? "Aplicado" : status === "rejected" ? "Rejeitado" : "Falhou"}
      </p>
      <p className="mt-1 font-semibold">{action.summary}</p>
      {action.reason && <p className="mt-1 text-sm text-muted">{action.reason}</p>}
      {action.details && action.details.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {action.details.map((d, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>{d}</span>
            </li>
          ))}
        </ul>
      )}
      {status === "failed" && action.result?.error && <p className="mt-2 text-sm text-down">{action.result.error}</p>}
      {status === "pending" && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            className="btn-ghost"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onDecide(action.id, "reject");
            }}
          >
            <X size={16} /> Rejeitar
          </button>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onDecide(action.id, "approve");
            }}
          >
            <Check size={16} /> Aprovar
          </button>
        </div>
      )}
    </div>
  );
}
