-- ============================================================
--  LAS TABLAS DE LAS NOTIFICACIONES
--
--  Se pega entero UNA vez en Supabase, en SQL Editor, y se corre.
--  Volver a correrlo no rompe nada: todo va con IF NOT EXISTS.
--
--  Son dos tablas y hacen dos cosas distintas:
--    avisos       a qué teléfonos mandar (uno por aparato)
--    avisos_cola  qué mandar y qué día
--
--  Lo que NO hay acá es una sola línea de cálculo. El texto del
--  aviso llega ya escrito desde el teléfono, porque quien sabe
--  sumar es src/core/sueldo.js y esa cuenta existe una sola vez.
-- ============================================================

-- ------------------------------------------------------------
--  1. A QUIÉN MANDARLE
-- ------------------------------------------------------------
create table if not exists public.avisos (
  endpoint    text primary key,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  zona        text default 'America/Santiago',
  aparato     text,
  creado      timestamptz not null default now()
);

-- La misma persona puede tener el teléfono y el computador.
create index if not exists avisos_por_usuario on public.avisos (usuario_id);

-- ------------------------------------------------------------
--  2. QUÉ MANDARLE Y CUÁNDO
-- ------------------------------------------------------------
create table if not exists public.avisos_cola (
  clave       text not null,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  fecha       date not null,
  titulo      text not null,
  cuerpo      text not null,
  mandado     timestamptz,          -- null = todavía no sale
  creado      timestamptz not null default now(),

  -- La clave es única POR PERSONA, no en toda la tabla: dos personas
  -- pueden tener las dos el aviso de marzo a tres meses.
  primary key (usuario_id, clave)
);

create index if not exists avisos_cola_pendientes
  on public.avisos_cola (fecha) where mandado is null;

-- ------------------------------------------------------------
--  3. QUE NADIE VEA LO DE OTRO
--
--  Sin esto, cualquiera con la llave anon —que es pública— podría
--  leer las notificaciones de todos. Es lo único que separa tus
--  datos de los de cualquier otra persona.
-- ------------------------------------------------------------
alter table public.avisos      enable row level security;
alter table public.avisos_cola enable row level security;

-- El usuario_id se rellena solo con quien está conectado. Así el
-- teléfono no puede escribir filas a nombre de otro ni por error.
alter table public.avisos      alter column usuario_id set default auth.uid();
alter table public.avisos_cola alter column usuario_id set default auth.uid();

do $$
begin
  if not exists (select 1 from pg_policies
                 where tablename = 'avisos' and policyname = 'lo mio y nada mas') then
    create policy "lo mio y nada mas" on public.avisos
      for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
  end if;

  if not exists (select 1 from pg_policies
                 where tablename = 'avisos_cola' and policyname = 'lo mio y nada mas') then
    create policy "lo mio y nada mas" on public.avisos_cola
      for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
  end if;
end $$;

-- ------------------------------------------------------------
--  4. LA TAREA DIARIA
--
--  Despierta a la función una vez al día. Va a las 12:00 UTC, que en
--  Chile son las 8 o 9 de la mañana según el horario de verano. Una
--  notificación de plata a las tres de la madrugada no la lee nadie
--  y molesta a todos.
--
--  Fíjate que acá NO va ninguna llave. La función se sube con la
--  verificación de token apagada, y no hace falta más: no recibe
--  datos de nadie, solo reparte lo que ya está en la cola, y quien
--  supiera la dirección lo único que lograría es que los avisos de
--  hoy salgan un rato antes. Pedir la llave anon acá habría sido
--  poner una credencial en un archivo por nada.
--
--  Si copias esto desde la app, ya trae la dirección de tu proyecto.
--  Si lo copias de acá, cambia TU-PROYECTO por la tuya.
-- ------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('mandar-avisos')
  where exists (select 1 from cron.job where jobname = 'mandar-avisos');

select cron.schedule(
  'mandar-avisos',
  '0 12 * * *',
  $$
  select net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/mandar-avisos',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body    := '{}'::jsonb
  );
  $$
);

-- ------------------------------------------------------------

--  Para comprobar que quedó todo:
--
--    select tablename, rowsecurity from pg_tables
--     where tablename in ('avisos','avisos_cola');
--
--    select policyname, tablename from pg_policies
--     where tablename in ('avisos','avisos_cola');
--
--    select jobname, schedule from cron.job where jobname = 'mandar-avisos';
-- ------------------------------------------------------------
