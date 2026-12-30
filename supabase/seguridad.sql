-- ============================================================
--  CANDADOS EXTRA PARA TU SUPABASE
--
--  Se pega entero UNA vez en Supabase → SQL Editor → Run.
--  Correrlo de nuevo no rompe nada. Va DESPUÉS de avisos.sql.
--
--  ANTES de correrlo cambia TU-PROYECTO (está una vez, al final) por el
--  de la dirección de tu Supabase: https://ESTO.supabase.co. Ahí viaja un
--  secreto, así que tiene que ser el tuyo.
--
--  Las reglas RLS ya impiden que alguien lea tus datos. Esto cierra
--  lo que las RLS no cubren: que una cuenta cualquiera abuse de tu
--  proyecto llenándolo de basura o usando tu servidor de avisos.
--  Ver SEGURIDAD.md.
-- ============================================================

-- ------------------------------------------------------------
--  1. TAMAÑOS RAZONABLES
--  Tus datos completos pesan unos cientos de KB. 5 MB es de sobra
--  para una persona y corta a quien quiera usar tu base de bodega.
--  "not valid" = no revisa las filas que ya existen, solo las nuevas.
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'estados_tamano_razonable') then
    alter table public.estados
      add constraint estados_tamano_razonable
      check (pg_column_size(datos) < 5000000) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'avisos_solo_servicios_reales') then
    -- Un "teléfono" tiene que ser un servicio de notificaciones de
    -- verdad. Si no, alguien podría usar tu servidor para mandarle
    -- peticiones a cualquier sitio.
    alter table public.avisos
      add constraint avisos_solo_servicios_reales
      check (endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
             and length(endpoint) < 1000
             and length(p256dh) < 200 and length(auth) < 100
             and coalesce(length(aparato), 0) <= 200
             and coalesce(length(zona), 0) <= 60) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'avisos_cola_textos_cortos') then
    alter table public.avisos_cola
      add constraint avisos_cola_textos_cortos
      check (length(clave) <= 100 and length(titulo) <= 120 and length(cuerpo) <= 500) not valid;
  end if;
end $$;

-- ------------------------------------------------------------
--  2. TOPE POR PERSONA
--  La app escribe dos o tres avisos y uno o dos teléfonos. Si alguien
--  intenta meter cientos, la base dice que no.
-- ------------------------------------------------------------
create or replace function public.tope_por_persona()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cuantos int;
begin
  if tg_table_name = 'avisos' then
    select count(*) into cuantos from public.avisos where usuario_id = new.usuario_id;
    if cuantos >= 10 then
      raise exception 'Demasiados aparatos registrados para esta cuenta.';
    end if;
  else
    select count(*) into cuantos from public.avisos_cola
      where usuario_id = new.usuario_id and mandado is null;
    if cuantos >= 30 then
      raise exception 'Demasiados avisos pendientes para esta cuenta.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists avisos_tope on public.avisos;
create trigger avisos_tope before insert on public.avisos
  for each row execute function public.tope_por_persona();

drop trigger if exists avisos_cola_tope on public.avisos_cola;
create trigger avisos_cola_tope before insert on public.avisos_cola
  for each row execute function public.tope_por_persona();

-- ------------------------------------------------------------
--  3. QUE SOLO TU TAREA DIARIA DESPIERTE A LA FUNCIÓN
--
--  Se crea un secreto al azar y se guarda en la bóveda de Supabase
--  (Vault), no en este archivo. La tarea diaria lo lee de ahí y lo
--  manda en una cabecera.
--
--  DESPUÉS de correr esto:
--    a) Copia el secreto con esta consulta:
--         select decrypted_secret from vault.decrypted_secrets
--          where name = 'cron_secreto';
--    b) Pégalo en Edge Functions → Secrets con el nombre CRON_SECRETO.
--  Mientras no hagas el paso b, todo sigue funcionando igual que antes.
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_secreto') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'cron_secreto',
      'Llave para que solo la tarea diaria despierte a mandar-avisos');
  end if;
end $$;

select cron.schedule(
  'mandar-avisos',
  '0 12 * * *',
  $$
  select net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/mandar-avisos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secreto', (select decrypted_secret from vault.decrypted_secrets
                          where name = 'cron_secreto')),
    body    := '{}'::jsonb
  );
  $$
);

-- ------------------------------------------------------------
--  Para comprobar:
--    select conname from pg_constraint
--     where conname in ('estados_tamano_razonable',
--                       'avisos_solo_servicios_reales',
--                       'avisos_cola_textos_cortos');
--    select tgname from pg_trigger where tgname like '%_tope';
-- ------------------------------------------------------------
