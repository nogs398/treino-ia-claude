# Treino IA — Arquitetura

Plataforma de gestão de treinos de musculação com um personal trainer virtual (Claude) que lê e altera os dados do usuário através de ferramentas controladas pelo backend.

## 1. Visão geral

```
┌──────────────────────────┐        ┌───────────────────────────────┐
│  Navegador (mobile-first) │        │          Vercel (Next.js)      │
│                          │  HTTPS │                               │
│  Páginas React (App      │───────▶│  Server Components  ─────────┐│
│  Router) + componentes   │        │  Server Actions (CRUD)  ─────┤│
│  cliente (execução, chat)│◀───────│  Route Handler /api/chat ──┐ ││
└──────────────────────────┘        │      │                     │ ││
                                    │      ▼                     │ ││
                                    │  Claude API (tool use)     │ ││
                                    │  ANTHROPIC_API_KEY só aqui │ ││
                                    └────────────────────────────┼─┼┘
                                                                 ▼ ▼
                                    ┌───────────────────────────────┐
                                    │ Supabase                      │
                                    │  Auth (sessão via cookies)    │
                                    │  Postgres + RLS (por usuário) │
                                    │  Triggers de auditoria        │
                                    └───────────────────────────────┘
```

* **Frontend:** Next.js 16 (App Router) + TypeScript + Tailwind CSS 4, Recharts para gráficos.
* **Backend:** Server Components / Server Actions / Route Handlers do próprio Next.js, rodando na Vercel.
* **Dados e auth:** Supabase (Postgres + Auth). O app usa **sempre a sessão do usuário** (chave anon + cookie). Nenhuma rota usa a service role — o RLS é a barreira final de permissão, inclusive para a IA.
* **IA:** Claude API chamada exclusivamente no servidor (`/api/chat`). A chave nunca vai para o navegador.

## 2. Modelo de dados

| Tabela | Papel |
|---|---|
| `profiles` | Idade (data de nascimento), altura, peso, objetivo, experiência, dias/semana, tempo por sessão, restrições, preferências |
| `body_weight_logs` | Evolução do peso corporal (1 registro por dia) |
| `exercises` | Catálogo. `user_id null` = catálogo global (seed); usuário/IA podem criar exercícios próprios |
| `workout_plans` | Plano de treino (ex.: "ABC Hipertrofia"). Um ativo por usuário |
| `workouts` | Treinos do plano (A, B, C…), grupos musculares, dias da semana, ordem |
| `workout_exercises` | **Séries planejadas**: exercício no treino com ordem, séries, faixa de repetições, descanso, carga alvo, técnica e observações |
| `workout_sessions` | Sessão realizada (snapshot do nome do treino, início/fim, esforço percebido) |
| `set_logs` | Cada série executada: repetições, carga, RPE, aquecimento. Snapshot do nome do exercício |
| `workout_changes` | Auditoria automática (trigger) de toda alteração no planejamento: antes/depois, origem (`user`/`ai`) e motivo |
| `ai_conversations`, `ai_messages` | Conversas com a IA; mensagens guardadas no formato de blocos da Claude API (texto, tool_use, tool_result) |
| `ai_pending_actions` | Alterações propostas pela IA aguardando aprovação |
| `ai_memories` | Memória de longo prazo do treinador (fatos relevantes entre conversas) |

### Como o histórico é preservado

1. **Planejamento ≠ execução.** As séries executadas (`set_logs`) referenciam o *exercício do catálogo*, não a linha do treino. Trocar, editar ou remover um exercício do treino não toca no histórico.
2. **Nada é apagado no planejamento.** Remoções viram `archived_at`. Treinos e planos antigos continuam consultáveis.
3. **Snapshots.** Sessões guardam o nome do treino e as séries o nome do exercício no momento da execução.
4. **Auditoria.** Triggers gravam antes/depois de toda alteração em `workout_changes`. As colunas `last_modified_by` e `last_change_reason` informam se a mudança veio da IA e por quê.

### Segurança (RLS)

* Todas as tabelas têm RLS ativo; a política padrão é `user_id = auth.uid()`.
* Catálogo global é somente leitura; `workout_changes` é somente leitura (só o trigger escreve).
* Trigger `assert_same_owner` impede que um registro filho aponte para um pai de outro usuário (ex.: inserir exercício em treino alheio).

## 3. Fluxo da IA

```
Usuário ──"troca a cadeira extensora"──▶ POST /api/chat
   1. Autentica (cookie Supabase) e carrega/cria a conversa
   2. Monta o system prompt: regras do treinador + perfil + memórias + resumo do plano ativo + data atual
   3. Loop de ferramentas (até 8 rodadas):
        Claude ──tool_use──▶ executor (lib/ai/tools.ts) ──▶ Supabase (com RLS do usuário)
        Claude ◀─tool_result─┘
   4. Ferramentas de leitura executam direto.
      Ferramenta de escrita (propose_changes) NÃO altera nada:
        valida com Zod ─▶ grava em ai_pending_actions ─▶ responde "aguardando aprovação"
   5. Salva todas as mensagens e devolve a resposta + cartões de aprovação
Usuário toca "Aprovar" ──▶ POST /api/chat/actions/{id}
   6. Backend revalida e executa as operações (marcadas como origem "ai" + motivo)
   7. Registra o resultado na conversa, para a IA saber o que foi aplicado
```

A confirmação é **garantida pelo backend**, não só pelo prompt: a IA não tem nenhuma ferramenta que altere o treino sem passar por um cartão de aprovação. A única escrita direta é `save_memory` (anotações do treinador), que é inofensiva.

### Ferramentas da IA

| Ferramenta | Tipo | O que faz |
|---|---|---|
| `get_profile` | leitura | Perfil, idade calculada, último peso |
| `get_active_plan` | leitura | Plano ativo com treinos e exercícios (ids, séries, reps, descanso, carga) |
| `search_exercises` | leitura | Busca no catálogo por nome/grupo muscular |
| `get_exercise_history` | leitura | Sessões de um exercício com todas as séries |
| `get_exercise_progress` | leitura | Métricas calculadas: última carga, melhor desempenho, 1RM estimado, tendência, comparação com a sessão anterior |
| `get_training_frequency` | leitura | Sessões por semana, dias desde o último treino, distribuição por treino |
| `list_recent_sessions` | leitura | Últimas sessões com resumo |
| `save_memory` | escrita leve | Guarda um fato duradouro (lesão, preferência, contexto) |
| `propose_changes` | **proposta** | Conjunto de operações que só é aplicado após aprovação |

Operações aceitas em `propose_changes`: `create_plan`, `add_workout`, `update_workout`, `archive_workout`, `add_exercise`, `update_exercise`, `replace_exercise`, `remove_exercise`, `reorder_exercises`, `update_profile`.

### Contexto entre conversas

* Cada conversa fica salva e pode ser retomada (últimas ~40 mensagens vão para o modelo).
* O system prompt sempre inclui perfil, memórias e resumo do plano ativo — por isso uma conversa nova já "conhece" o usuário.
* A IA usa `save_memory` para registrar fatos que devem sobreviver entre conversas.

## 4. Progressão de cargas

Calculada em `src/lib/progress.ts`, usada pela tela de evolução, pela execução e pela IA:

* **Por sessão:** carga máxima (top set), repetições na carga máxima, volume (Σ reps × kg), 1RM estimado (Epley) — séries de aquecimento são ignoradas.
* **Comparação com a sessão anterior:** `carga ↑`, `carga ↓`, `mais reps com a mesma carga`, `menos reps`, `manteve`.
* **Recordes:** maior carga, melhor 1RM estimado, maior volume.
* **Tendência:** variação do 1RM estimado em 4 e 12 semanas.

## 5. Telas

| Rota | Conteúdo |
|---|---|
| `/` (Início) | Treinos no mês, frequência semanal, último e próximo treino, peso corporal, exercícios com maior progressão, comparativo 30 dias × 30 dias anteriores |
| `/treinos` | Plano ativo, treinos A/B/C com dias e grupos; criar plano/treino |
| `/treinos/[id]` | Edição completa do treino: dados, exercícios, ordem, séries, reps, descanso, carga, observações |
| `/treinar/[id]` → `/sessao/[id]` | Execução: cada exercício com as séries, último desempenho, registro série a série, cronômetro de descanso |
| `/evolucao` | Gráfico por exercício (carga máxima e 1RM estimado), recordes, tabela de sessões; peso corporal |
| `/historico`, `/historico/[id]` | Sessões realizadas e detalhes |
| `/assistente` | Chat com a IA, conversas anteriores, cartões de aprovação |
| `/perfil` | Dados pessoais e registro de peso |

## 6. Etapas de desenvolvimento

1. **Fundação** — projeto, Supabase Auth, proxy de sessão, schema + RLS + seed. ✅
2. **Planejamento** — CRUD de planos, treinos e exercícios; perfil. ✅
3. **Execução** — sessão de treino, registro de séries, cronômetro, histórico. ✅
4. **Evolução** — métricas de progressão, gráficos, dashboard. ✅
5. **IA** — chat, ferramentas de leitura, propostas com aprovação, memória. ✅
6. **Próximos passos sugeridos** — streaming das respostas da IA, PWA (instalar no celular / modo offline durante o treino), testes automatizados (Vitest + Playwright), operações da IA em transação via função SQL, exportação de dados.
