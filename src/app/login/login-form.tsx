"use client";
import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

export function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, inAction, inPending] = useActionState<AuthState, FormData>(signIn, {});
  const [upState, upAction, upPending] = useActionState<AuthState, FormData>(signUp, {});
  const state = mode === "in" ? inState : upState;
  const pending = inPending || upPending;

  return (
    <div className="card">
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
        {(["in", "up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-lg py-2 font-semibold ${mode === m ? "bg-bg text-text" : "text-muted"}`}
          >
            {m === "in" ? "Entrar" : "Criar conta"}
          </button>
        ))}
      </div>
      <form action={mode === "in" ? inAction : upAction} className="space-y-3">
        {mode === "up" && (
          <div>
            <label className="label" htmlFor="name">Nome</label>
            <input id="name" name="name" className="input" autoComplete="name" />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required className="input" autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Senha</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={mode === "up" ? 8 : undefined}
            className="input"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
          />
        </div>
        {state.error && <p className="text-sm text-down">{state.error}</p>}
        {state.message && <p className="text-sm text-up">{state.message}</p>}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Aguarde..." : mode === "in" ? "Entrar" : "Criar conta"}
        </button>
      </form>
    </div>
  );
}
