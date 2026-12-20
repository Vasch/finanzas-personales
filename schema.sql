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

-- Saldos reales informados por el propietario, para cuadrar la app con el banco
create table if not exists public.saldos_banco (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  fuente text not null,            -- misma fuente que movimientos (p. ej. 'Débito')
  fecha date not null,             -- día del saldo; los movimientos de ese día se dan por incluidos
  capturado_en timestamptz,
  saldo bigint not null,
  nota text,
  created_at timestamptz default now()
);
create index if not exists saldos_banco_user_fuente_fecha on public.saldos_banco(user_id, fuente, fecha);
alter table public.saldos_banco enable row level security;
revoke all on public.saldos_banco from public, anon;
grant select, insert, update, delete on public.saldos_banco to authenticated;
grant usage, select on sequence public.saldos_banco_id_seq to authenticated;
drop policy if exists saldos_solo_dueno on public.saldos_banco;
create policy saldos_solo_dueno on public.saldos_banco for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

-- Mercado Pago (ver supabase/functions/mercadopago). El token vive en un esquema no expuesto a la API.
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
create table if not exists privado.mp_conexion (user_id uuid primary key references auth.users(id) on delete cascade, access_token text not null, mp_user_id text, conectado_en timestamptz default now(), ultimo_reporte_pedido timestamptz);
create table if not exists privado.mp_archivos (user_id uuid references auth.users(id) on delete cascade, file_name text, importado_en timestamptz default now(), filas int, primary key (user_id, file_name));
create table if not exists privado.config (k text primary key, v text not null); -- 'cron': clave aleatoria que usa pg_cron
create table if not exists public.integraciones (user_id uuid not null references auth.users(id) on delete cascade, proveedor text not null, conectado boolean not null default false, ultimo_sync timestamptz, ultimo_error text, detalle text, primary key (user_id, proveedor));
alter table public.integraciones enable row level security;
create policy integraciones_lee_dueno on public.integraciones for select to authenticated using ((select auth.uid())=user_id);
create table if not exists public.mp_reporte (user_id uuid not null references auth.users(id) on delete cascade, source_id text not null, tipo text not null, fecha timestamptz, descripcion text, monto_bruto numeric, monto_neto numeric, datos jsonb, archivo text, creado timestamptz default now(), primary key (user_id, source_id, tipo));
alter table public.mp_reporte enable row level security;
create policy mp_reporte_lee_dueno on public.mp_reporte for select to authenticated using ((select auth.uid())=user_id);
-- pg_cron 'mercadopago-sync' (minuto 17 de cada hora): net.http_post a la función con {action:'cron', key: privado.config['cron']}

-- Inversiones: foto por instrumento y fecha (la app usa la más reciente)
create table if not exists public.inversiones (id bigserial primary key, user_id uuid not null references auth.users(id) on delete cascade default auth.uid(), fecha date not null, cuenta text not null, tipo text not null, instrumento text not null, nombre text, cantidad numeric, costo bigint, valor bigint, nota text, created_at timestamptz default now());
alter table public.inversiones enable row level security;
create policy inversiones_solo_dueno on public.inversiones for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

-- Deudas (universitarias u otras): estado y saldo; los pagos salen de movimientos por categoria
create table if not exists public.deudas (id bigserial primary key, user_id uuid not null references auth.users(id) on delete cascade default auth.uid(), grupo text not null default 'Universitarias', nombre text not null, categoria text not null, estado text not null, saldo bigint, saldo_fecha date, cuota_anual bigint, cuota_anual_anio int, fecha_cierre date, respaldo text, nota text, orden int default 0, updated_at timestamptz default now());
alter table public.deudas enable row level security;
create policy deudas_solo_dueno on public.deudas for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
alter table public.deudas add column if not exists cuotas_restantes int, add column if not exists cuotas_pagadas int, add column if not exists cuota_unidad text, add column if not exists cuota_en_unidad numeric, add column if not exists saldo_en_unidad numeric, add column if not exists proximo_vencimiento date, add column if not exists ultimo_vencimiento date;
create table if not exists public.deuda_pagos (id bigserial primary key, user_id uuid not null references auth.users(id) on delete cascade default auth.uid(), categoria text not null, fecha date not null, monto bigint not null, descripcion text, fuente text, nota text, created_at timestamptz default now()); alter table public.deuda_pagos enable row level security; create policy deuda_pagos_solo_dueno on public.deuda_pagos for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id); alter table public.deudas add column if not exists inicio int, add column if not exists cuotas_totales int, add column if not exists monto_original_unidad numeric;
create table if not exists public.metas (user_id uuid not null references auth.users(id) on delete cascade default auth.uid(), clave text not null, valor bigint not null, updated_at timestamptz default now(), primary key (user_id, clave)); alter table public.metas enable row level security; create policy metas_solo_dueno on public.metas for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
