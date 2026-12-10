# Treino IA

Gestão de treinos de musculação com um personal trainer virtual (Claude) que conhece seu histórico, analisa sua evolução e altera seus treinos — sempre com sua aprovação.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, RLS) · Claude API · Vercel

A arquitetura completa (modelo de dados, fluxo da IA, ferramentas, segurança e etapas) está em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Funcionalidades

- **Início:** próximo treino (pelo dia da semana ou rodízio), treinos no mês, média semanal × meta, último treino, peso corporal, frequência em 8 semanas, comparativo 30 × 30 dias, exercícios com maior progressão.
- **Meus treinos:** plano ativo com treinos A/B/C…, dias da semana e grupos musculares; edição completa de exercícios (séries, faixa de reps, descanso, carga, técnica, observações, ordem); planos anteriores guardados e reativáveis; histórico de alterações (você × IA).
- **Execução:** registro série a série com a carga pré-preenchida da última vez, comparação instantânea (↑ ↓ =), cronômetro de descanso com vibração, séries extras, esforço percebido e notas ao finalizar.
- **Evolução:** gráfico de carga máxima e 1RM estimado por exercício, recordes, tendência em 4 e 12 semanas, tabela de sessões e gráfico de peso corporal.
- **Histórico:** sessões agrupadas por mês, detalhe de cada sessão com a comparação de cada exercício com a sessão anterior.
- **Coach IA:** chat com o Claude, que consulta o banco por ferramentas, propõe alterações em cartões de **Aprovar / Rejeitar**, guarda memórias entre conversas e retoma conversas antigas.
- **Perfil:** idade, altura, peso, objetivo, experiência, dias e tempo disponíveis, restrições, preferências, registro de peso e o que a IA lembra sobre você.

## Como rodar

### 1. Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. No **SQL Editor**, rode em ordem:
   - `supabase/migrations/0001_init.sql` (tabelas, triggers e RLS)
   - `supabase/migrations/0002_seed_exercises.sql` (catálogo com ~57 exercícios)

   Ou, com a CLI: `supabase link --project-ref <ref>` e `supabase db push`.
3. Em **Authentication → URL Configuration**, defina a *Site URL* (ex.: `https://seu-app.vercel.app`) e adicione `https://seu-app.vercel.app/auth/callback` e `http://localhost:3000/auth/callback` às *Redirect URLs*.
4. (Opcional, uso pessoal) Em **Authentication → Providers → Email**, desative *Confirm email* para entrar direto após criar a conta.

### 2. Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

| Variável | Onde encontrar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys (publishable ou anon) |
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com) — fica só no servidor |
| `ANTHROPIC_MODEL` | Opcional. Padrão `claude-sonnet-5-5` |

### 3. Local

```bash
npm install
npm run dev
```

Abra http://localhost:3000, crie sua conta e preencha o perfil.

### 4. Deploy na Vercel

1. Suba o projeto para um repositório no GitHub.
2. Na Vercel: **Add New → Project**, importe o repositório (framework Next.js detectado automaticamente).
3. Cadastre as mesmas variáveis de ambiente em *Settings → Environment Variables*.
4. Deploy. Atualize a *Site URL* / *Redirect URLs* no Supabase com o domínio final.

> A rota `/api/chat` usa `maxDuration = 120` s, para dar tempo ao ciclo de ferramentas da IA. Com Fluid Compute (padrão na Vercel) isso funciona em todos os planos.

## Estrutura

```
supabase/migrations/      schema, RLS, triggers de auditoria, seed
docs/ARQUITETURA.md       planejamento completo
src/proxy.ts              renovação da sessão e proteção das rotas
src/lib/
  supabase/               clientes server/browser
  data.ts                 consultas (plano ativo, histórico, frequência...)
  progress.ts             cálculos de progressão (1RM, comparações, tendência)
  plan-ops.ts             escrita no planejamento (usada pelas telas e pela IA)
  ai/
    tools.ts              ferramentas da IA (definições + executor)
    operations.ts         operações propostas (validação Zod + execução)
    system-prompt.ts      regras do personal trainer + contexto do usuário
    conversation.ts       histórico das conversas
src/app/
  (app)/                  telas autenticadas
  api/chat/               loop da IA e aprovação de propostas
  login/, auth/callback/  autenticação
```

## Segurança

- A chave da Claude API só existe no servidor; o navegador fala apenas com `/api/chat`.
- Todas as consultas usam a sessão do usuário — RLS em todas as tabelas, sem service role.
- Triggers impedem referências cruzadas entre usuários e registram toda alteração de planejamento.
- A IA não tem nenhuma ferramenta que altere treinos diretamente: tudo passa por uma proposta validada e pela sua aprovação.

## Próximos passos sugeridos

- Respostas da IA em streaming.
- PWA com modo offline na execução do treino (fila de séries para sincronizar depois).
- Testes automatizados (Vitest para `progress.ts`, Playwright para os fluxos principais).
- Executar as propostas da IA em uma única transação (função SQL `rpc`).
