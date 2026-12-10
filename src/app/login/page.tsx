import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-8">
        <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-2xl font-black text-accent-ink">T</div>
        <h1 className="text-3xl font-bold tracking-tight">Treino IA</h1>
        <p className="mt-1 text-muted">Seus treinos, sua evolução e um personal trainer que conhece seu histórico.</p>
      </div>
      <LoginForm />
    </main>
  );
}
