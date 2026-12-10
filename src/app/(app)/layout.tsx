import Link from "next/link";
import { UserRound } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { requireUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireUser();
  return (
    <div className="min-h-dvh pb-24">
      <div className="sticky top-0 z-30 border-b border-line/60 bg-bg/85 backdrop-blur-lg">
        <div className="mx-auto flex h-12 max-w-2xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-sm font-black text-accent-ink">T</span>
            Treino IA
          </Link>
          <Link href="/perfil" aria-label="Perfil" className="rounded-full border border-line p-1.5 text-muted hover:text-text">
            <UserRound size={18} />
          </Link>
        </div>
      </div>
      <main className="mx-auto max-w-2xl px-4 pt-5">{children}</main>
      <BottomNav />
    </div>
  );
}
