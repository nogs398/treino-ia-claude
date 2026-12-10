"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Dumbbell, History, Home, TrendingUp } from "lucide-react";
import { cn } from "@/lib/format";

const items = [
  { href: "/", label: "Início", icon: Home },
  { href: "/treinos", label: "Treinos", icon: Dumbbell },
  { href: "/assistente", label: "Coach IA", icon: Bot },
  { href: "/evolucao", label: "Evolução", icon: TrendingUp },
  { href: "/historico", label: "Histórico", icon: History },
];

export function BottomNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/sessao/")) return null; // tela de execução usa a tela toda
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 backdrop-blur-lg">
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                className={cn(
                  "flex flex-col items-center gap-1 pt-2.5 pb-1 text-[11px] font-medium",
                  active ? "text-accent" : "text-muted hover:text-text",
                )}
              >
                <Icon size={22} strokeWidth={active ? 2.4 : 1.8} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
