-- Esquema para finanzas-personales (Supabase / Postgres)
-- Refleja el esquema en producción (dic 2026). Ejecutar en Supabase → SQL Editor de un proyecto nuevo.
-- user_id se llena solo con auth.uid(), así ningún insert queda huérfano.

create table if not exists public.movimientos (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha       date not null,
  descripcion text not null,
  cargo       numeric(14,0) not null default 0,
  abono       numeric(14,0) not null default 0,
  fuente      text,                -- 'Débito' | 'TC'
  hash        text not null,
  categoria   text,
  tipo        text,                -- Necesario | Prescindible | Ingreso | Movimiento interno | Excluir | Sin clasificar
  mes         text,
  origen      text not null default 'cartola',   -- 'cartola' | 'email'
  ref         text,                              -- id del correo de Gmail (origen email)
  moneda      text not null default 'CLP',
  monto_original numeric,                        -- monto en la moneda original (compras en USD)
  created_at  timestamptz not null default now()
);
create unique index if not exists idx_movs_hash on public.movimientos (hash);
create unique index if not exists idx_movs_ref on public.movimientos (ref);
create index if not exists movimientos_user_fecha_idx on public.movimientos (user_id, fecha desc);

create table if not exists public.diccionario (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  codigo      text not null,
  significado text,
  categoria   text not null,
  tipo        text not null,
  created_at  timestamptz not null default now(),
  unique (codigo, user_id)         -- requerido por el upsert onConflict 'codigo,user_id'
);

create table if not exists public.presupuestos (
  id                bigint generated always as identity primary key,
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  categoria         text not null,
  limite_mensual    bigint not null,
  alerta_porcentaje int not null default 80 check (alerta_porcentaje between 1 and 100),
  created_at        timestamptz not null default now()
);

create table if not exists public.archivos_subidos (
  id                      bigint generated always as identity primary key,
  user_id                 uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre                  text,
  movimientos_agregados   int,
  movimientos_duplicados  int,
  created_at              timestamptz not null default now()
);

-- Row Level Security: cada usuario solo ve y modifica sus filas.
-- Imprescindible porque la clave publishable está en el repo público.
do $$
declare t text;
begin
  foreach t in array array['movimientos','diccionario','presupuestos','archivos_subidos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "solo_dueno" on public.%I', t);
    execute format(
      'create policy "solo_dueno" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Alias de comercios, independientes de movimientos y clasificación.
create table if not exists public.comercios_homologados (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 descripcion_normalizada text not null check (length(descripcion_normalizada) between 1 and 1000),
 nombre_homologado text not null check (length(trim(nombre_homologado)) between 1 and 100),
 primary key(user_id, descripcion_normalizada)
);
alter table public.comercios_homologados enable row level security;
revoke all on public.comercios_homologados from public, anon;
grant select, insert, update, delete on public.comercios_homologados to authenticated;
drop policy if exists comercios_solo_dueno on public.comercios_homologados;
create policy comercios_solo_dueno on public.comercios_homologados for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

-- Condiciones del crédito hipotecario (una fila por usuario), tomadas de la comunicación trimestral del banco.
-- La pestaña Departamento cuenta los dividendos pagados desde fecha_ref con los movimientos reales.
create table if not exists public.credito_hipotecario (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  precio_uf numeric, pie_uf numeric, monto_credito_uf numeric,
  plazo_cuotas int not null, primera_cuota date not null, dia_pago int,
  dividendo_uf numeric not null, cuotas_pagadas_ref int not null, fecha_ref date not null,
  saldo_uf_ref numeric, caev numeric, tasa_tipo text, fuente text,
  updated_at timestamptz default now()
);
alter table public.credito_hipotecario enable row level security;
revoke all on public.credito_hipotecario from public, anon;
grant select, insert, update, delete on public.credito_hipotecario to authenticated;
drop policy if exists credito_solo_dueno on public.credito_hipotecario;
create policy credito_solo_dueno on public.credito_hipotecario for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
