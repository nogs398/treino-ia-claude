-- =====================================================================
-- Treino IA — schema inicial
-- Princípios:
--   * Todo dado pertence a um usuário (user_id) e é protegido por RLS.
--   * Planejamento (planos/treinos/exercícios) é separado do que foi
--     EXECUTADO (sessões/séries). Editar o plano nunca altera o histórico.
--   * Nada de "delete" no planejamento: itens são arquivados (archived_at).
--   * Toda alteração de planejamento gera um registro em workout_changes
--     (trigger), indicando se veio do usuário ou da IA.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Perfil
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  full_name        text,
  birth_date       date,
  height_cm        numeric(5,1) check (height_cm is null or height_cm between 80 and 260),
  current_weight_kg numeric(5,1) check (current_weight_kg is null or current_weight_kg between 20 and 400),
  sex              text check (sex in ('masculino','feminino','outro')),
  goal             text check (goal in ('hipertrofia','emagrecimento','forca','condicionamento','saude','outro')),
  experience_level text check (experience_level in ('iniciante','intermediario','avancado')),
  days_per_week    smallint check (days_per_week between 1 and 7),
  session_minutes  smallint check (session_minutes between 15 and 240),
  restrictions     text,   -- lesões, limitações, exercícios proibidos
  preferences      text,   -- preferências livres (equipamentos, exercícios favoritos...)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Evolução do peso corporal
create table public.body_weight_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  weight_kg   numeric(5,1) not null check (weight_kg between 20 and 400),
  measured_on date not null default current_date,
  created_at  timestamptz not null default now(),
  unique (user_id, measured_on)
);

-- ---------------------------------------------------------------------
-- Catálogo de exercícios (user_id null = catálogo global, somente leitura)
-- ---------------------------------------------------------------------
create table public.exercises (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users(id) on delete cascade,
  name         text not null,
  muscle_group text not null,
  equipment    text,
  notes        text,
  created_at   timestamptz not null default now()
);
create unique index exercises_unique_name on public.exercises (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

-- ---------------------------------------------------------------------
-- Planejamento
-- ---------------------------------------------------------------------
create table public.workout_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  goal        text,
  notes       text,
  is_active   boolean not null default true,
  started_on  date not null default current_date,
  archived_at timestamptz,
  last_modified_by text not null default 'user' check (last_modified_by in ('user','ai')),
  last_change_reason text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- Apenas um plano ativo por usuário
create unique index one_active_plan_per_user on public.workout_plans (user_id) where is_active and archived_at is null;

create table public.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  plan_id       uuid not null references public.workout_plans(id) on delete cascade,
  name          text not null,            -- "A", "B", "C"...
  title         text,                     -- "Peito e tríceps"
  muscle_groups text[] not null default '{}',
  days_of_week  smallint[] not null default '{}', -- 0=domingo ... 6=sábado
  position      integer not null default 0,
  notes         text,
  archived_at   timestamptz,
  last_modified_by text not null default 'user' check (last_modified_by in ('user','ai')),
  last_change_reason text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index workouts_plan_idx on public.workouts (plan_id, position);

-- Exercício dentro de um treino = as "séries planejadas"
create table public.workout_exercises (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  workout_id     uuid not null references public.workouts(id) on delete cascade,
  exercise_id    uuid not null references public.exercises(id),
  position       integer not null default 0,
  sets           smallint not null default 3 check (sets between 1 and 20),
  reps_min       smallint not null default 8 check (reps_min between 1 and 100),
  reps_max       smallint not null default 12 check (reps_max between 1 and 100),
  rest_seconds   smallint not null default 90 check (rest_seconds between 0 and 900),
  target_load_kg numeric(6,2) check (target_load_kg is null or target_load_kg >= 0),
  technique      text,   -- drop-set, bi-set, cadência...
  notes          text,
  archived_at    timestamptz,
  last_modified_by text not null default 'user' check (last_modified_by in ('user','ai')),
  last_change_reason text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (reps_max >= reps_min)
);
create index workout_exercises_workout_idx on public.workout_exercises (workout_id, position);

-- ---------------------------------------------------------------------
-- Execução (histórico imutável do que foi feito)
-- ---------------------------------------------------------------------
create table public.workout_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  workout_id      uuid references public.workouts(id) on delete set null,
  workout_name    text not null,  -- snapshot: o nome no momento do treino
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  perceived_effort smallint check (perceived_effort between 1 and 10),
  notes           text,
  created_at      timestamptz not null default now()
);
create index workout_sessions_user_idx on public.workout_sessions (user_id, started_at desc);

create table public.set_logs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  session_id          uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id         uuid not null references public.exercises(id),
  workout_exercise_id uuid references public.workout_exercises(id) on delete set null,
  exercise_name       text not null, -- snapshot
  set_number          smallint not null check (set_number between 1 and 50),
  reps                smallint not null check (reps between 0 and 200),
  weight_kg           numeric(6,2) not null default 0 check (weight_kg >= 0),
  rpe                 numeric(3,1) check (rpe is null or rpe between 1 and 10),
  is_warmup           boolean not null default false,
  created_at          timestamptz not null default now(),
  unique (session_id, exercise_id, set_number)
);
create index set_logs_exercise_idx on public.set_logs (user_id, exercise_id, created_at desc);

-- ---------------------------------------------------------------------
-- Histórico de alterações do planejamento (auditoria)
-- ---------------------------------------------------------------------
create table public.workout_changes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  entity_type text not null, -- workout_plans | workouts | workout_exercises
  entity_id   uuid not null,
  action      text not null check (action in ('create','update','archive')),
  source      text not null check (source in ('user','ai')),
  reason      text,
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);
create index workout_changes_user_idx on public.workout_changes (user_id, created_at desc);

create or replace function public.log_workout_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'create';
  elsif new.archived_at is not null and old.archived_at is null then
    v_action := 'archive';
  else
    v_action := 'update';
  end if;

  insert into public.workout_changes (user_id, entity_type, entity_id, action, source, reason, before, after)
  values (
    new.user_id, tg_table_name, new.id, v_action,
    coalesce(new.last_modified_by, 'user'), new.last_change_reason,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    to_jsonb(new)
  );
  return new;
end $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger trg_plans_touch before update on public.workout_plans for each row execute function public.touch_updated_at();
create trigger trg_workouts_touch before update on public.workouts for each row execute function public.touch_updated_at();
create trigger trg_wex_touch before update on public.workout_exercises for each row execute function public.touch_updated_at();
create trigger trg_profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

create trigger trg_plans_log after insert or update on public.workout_plans for each row execute function public.log_workout_change();
create trigger trg_workouts_log after insert or update on public.workouts for each row execute function public.log_workout_change();
create trigger trg_wex_log after insert or update on public.workout_exercises for each row execute function public.log_workout_change();

-- ---------------------------------------------------------------------
-- Assistente IA
-- ---------------------------------------------------------------------
create table public.ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  title      text not null default 'Nova conversa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- content = blocos no formato da Claude API (text, tool_use, tool_result)
create table public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  content         jsonb not null,
  created_at      timestamptz not null default clock_timestamp()
);
create index ai_messages_conv_idx on public.ai_messages (conversation_id, created_at);

-- Alterações propostas pela IA que aguardam aprovação do usuário
create table public.ai_pending_actions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  summary         text not null,
  reason          text,
  operations      jsonb not null,
  details         jsonb,          -- descrição legível de cada operação (para o cartão)
  status          text not null default 'pending' check (status in ('pending','executed','rejected','failed')),
  result          jsonb,
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);

-- Memória de longo prazo do treinador (fatos relevantes entre conversas)
create table public.ai_memories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  content    text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Criação automática de perfil
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.body_weight_logs   enable row level security;
alter table public.exercises          enable row level security;
alter table public.workout_plans      enable row level security;
alter table public.workouts           enable row level security;
alter table public.workout_exercises  enable row level security;
alter table public.workout_sessions   enable row level security;
alter table public.set_logs           enable row level security;
alter table public.workout_changes    enable row level security;
alter table public.ai_conversations   enable row level security;
alter table public.ai_messages        enable row level security;
alter table public.ai_pending_actions enable row level security;
alter table public.ai_memories        enable row level security;

create policy "own profile" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

-- Catálogo: lê globais + próprios; escreve só os próprios
create policy "read exercises" on public.exercises
  for select using (user_id is null or user_id = auth.uid());
create policy "insert own exercises" on public.exercises
  for insert with check (user_id = auth.uid());
create policy "update own exercises" on public.exercises
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Histórico de alterações: somente leitura (inserido pelo trigger)
create policy "read own changes" on public.workout_changes
  for select using (user_id = auth.uid());

-- Demais tabelas: dono tem acesso total
do $$
declare t text;
begin
  foreach t in array array[
    'body_weight_logs','workout_plans','workouts','workout_exercises',
    'workout_sessions','set_logs','ai_conversations','ai_messages',
    'ai_pending_actions','ai_memories'
  ] loop
    execute format(
      'create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Garante que filhos apontem para pais do mesmo usuário
create or replace function public.assert_same_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'workouts' then
    perform 1 from public.workout_plans where id = new.plan_id and user_id = new.user_id;
  elsif tg_table_name = 'workout_exercises' then
    perform 1 from public.workouts where id = new.workout_id and user_id = new.user_id;
  elsif tg_table_name = 'set_logs' then
    perform 1 from public.workout_sessions where id = new.session_id and user_id = new.user_id;
  elsif tg_table_name = 'ai_messages' or tg_table_name = 'ai_pending_actions' then
    perform 1 from public.ai_conversations where id = new.conversation_id and user_id = new.user_id;
  end if;
  if not found then
    raise exception 'Referência inválida para este usuário';
  end if;
  return new;
end $$;

create trigger trg_workouts_owner before insert or update on public.workouts for each row execute function public.assert_same_owner();
create trigger trg_wex_owner before insert or update on public.workout_exercises for each row execute function public.assert_same_owner();
create trigger trg_setlogs_owner before insert or update on public.set_logs for each row execute function public.assert_same_owner();
create trigger trg_msgs_owner before insert or update on public.ai_messages for each row execute function public.assert_same_owner();
create trigger trg_pending_owner before insert or update on public.ai_pending_actions for each row execute function public.assert_same_owner();
