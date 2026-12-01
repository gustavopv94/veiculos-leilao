-- Banco dos USUÁRIOS do site (contas, favoritos, lembretes). Os lotes continuam em JSON no site estático.
-- Como usar: supabase.com → seu projeto → SQL Editor → cole tudo → Run. Pode rodar de novo sem perder dados.
-- Segurança: Row Level Security (RLS) em todas as tabelas: cada usuário só enxerga e grava as próprias linhas.
-- O GitHub Actions (lembretes) usa a service_role key, que ignora o RLS — ela NUNCA vai para o site.

-- ------------------------------------------------------------------ perfis (1 por conta)
create table if not exists public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text not null default '',
  email_avisos  text,                       -- para onde vão os lembretes (padrão: e-mail da conta)
  avisos_ativos boolean not null default true,
  preferencias  jsonb not null default '{}'::jsonb,  -- ex.: % e taxas da calculadora
  criado_em     timestamptz not null default now()
);
alter table public.perfis enable row level security;
drop policy if exists "perfil: dono lê"     on public.perfis;
drop policy if exists "perfil: dono altera" on public.perfis;
create policy "perfil: dono lê"     on public.perfis for select using (auth.uid() = id);
create policy "perfil: dono altera" on public.perfis for update using (auth.uid() = id) with check (auth.uid() = id);

-- cria o perfil sozinho no cadastro
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome, email_avisos)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists ao_cadastrar on auth.users;
create trigger ao_cadastrar after insert on auth.users for each row execute function public.novo_usuario();

-- ------------------------------------------------------------------ favoritos
create table if not exists public.favoritos (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lote_id          text not null,
  lembrar          boolean not null default false,
  antecedencia_min integer not null default 60 check (antecedencia_min between 30 and 10080),
  nota             text not null default '' check (length(nota) <= 500),
  dados            jsonb not null default '{}'::jsonb,  -- cópia do lote (título, link, preço, data…) para quando ele sumir das fontes
  criado_em        timestamptz not null default now(),
  alterado_em      timestamptz not null default now(),
  primary key (user_id, lote_id)
);
create index if not exists favoritos_lembrar on public.favoritos (lembrar) where lembrar;
alter table public.favoritos enable row level security;
drop policy if exists "favoritos: só do dono" on public.favoritos;
create policy "favoritos: só do dono" on public.favoritos for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- limite de favoritos por conta (evita abuso do plano grátis)
create or replace function public.limite_favoritos() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.favoritos where user_id = new.user_id) >= 500 then
    raise exception 'limite de 500 favoritos por conta';
  end if;
  return new;
end $$;
drop trigger if exists favoritos_limite on public.favoritos;
create trigger favoritos_limite before insert on public.favoritos for each row execute function public.limite_favoritos();

-- ------------------------------------------------------------------ buscas salvas (alerta de lotes novos — próxima fase)
create table if not exists public.buscas_salvas (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome         text not null check (length(nome) between 1 and 80),
  filtros      text not null default '',   -- a query string que o site já usa (?marca=…&uf=…)
  avisar_novos boolean not null default false,
  ultimo_aviso timestamptz,
  criado_em    timestamptz not null default now()
);
alter table public.buscas_salvas enable row level security;
drop policy if exists "buscas: só do dono" on public.buscas_salvas;
create policy "buscas: só do dono" on public.buscas_salvas for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ------------------------------------------------------------------ lembretes já enviados (só o GitHub Actions grava)
create table if not exists public.lembretes_enviados (
  user_id    uuid not null references auth.users (id) on delete cascade,
  chave      text not null,               -- lote|data_ref|antecedencia[|conf]
  enviado_em timestamptz not null default now(),
  primary key (user_id, chave)
);
alter table public.lembretes_enviados enable row level security;  -- sem policies: o site não lê nem grava

-- ------------------------------------------------------------------ permissões da API (projetos novos não expõem tabelas sozinhos)
-- O RLS acima continua decidindo QUAIS linhas cada um vê; estes GRANTs só liberam as tabelas na API.
revoke all on public.perfis, public.favoritos, public.buscas_salvas, public.lembretes_enviados from anon;
grant select, update                 on public.perfis        to authenticated;
grant select, insert, update, delete on public.favoritos     to authenticated;
grant select, insert, update, delete on public.buscas_salvas to authenticated;
grant all on public.perfis, public.favoritos, public.buscas_salvas, public.lembretes_enviados to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

-- ------------------------------------------------------------------ excluir a própria conta (LGPD)
create or replace function public.excluir_minha_conta() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  delete from auth.users where id = auth.uid();  -- o "on delete cascade" apaga perfil, favoritos e buscas
end $$;
revoke all on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;
