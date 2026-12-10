import { requireUser } from "@/lib/supabase/server";
import { ChatUI, type ChatAction, type ChatMessage } from "./chat-ui";

export default async function AssistentePage({ searchParams }: PageProps<"/assistente">) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const { data: conversations } = await supabase
    .from("ai_conversations")
    .select("id, title, updated_at")
    .order("updated_at", { ascending: false })
    .limit(30);

  const conversationId = typeof sp.c === "string" ? sp.c : null;
  let messages: ChatMessage[] = [];
  let actions: ChatAction[] = [];
  if (conversationId) {
    const [{ data: m }, { data: a }] = await Promise.all([
      supabase.from("ai_messages").select("id, role, content, created_at").eq("conversation_id", conversationId).order("created_at").limit(300),
      supabase.from("ai_pending_actions").select("id, summary, reason, details, status, result, created_at").eq("conversation_id", conversationId).order("created_at"),
    ]);
    messages = (m ?? []) as ChatMessage[];
    actions = (a ?? []) as ChatAction[];
  }

  return (
    <ChatUI
      key={conversationId ?? "new"}
      conversationId={conversationId}
      conversations={conversations ?? []}
      initialMessages={messages}
      initialActions={actions}
      initialPrompt={typeof sp.q === "string" ? sp.q : undefined}
    />
  );
}
