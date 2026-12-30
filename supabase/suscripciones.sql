-- ============================================================
--  LA SUSCRIPCIÓN DEL ÁREA NEGOCIO
--
--  Se pega entero UNA vez en Supabase → SQL Editor → Run.
--  Correrlo de nuevo no rompe nada. Los pasos están en PAGOS.md.
--
--  Una fila por persona, y solo con lo del cobro: hasta cuándo está
--  pagado y qué suscripción de Mercado Pago le corresponde. Acá NO
--  entra nada del negocio de nadie: ni ventas, ni gastos, ni clientes.
--  Tampoco tarjetas: esas las ve solo Mercado Pago.
-- ============================================================

create table if not exists public.suscripciones (
  -- "restrict" a propósito: si se pudiera borrar la cuenta con la
  -- suscripción andando, Mercado Pago le seguiría cobrando a alguien
  -- que ya no podemos encontrar. Primero se cancela, después se borra.
  usuario_id       uuid primary key references auth.users (id) on delete restrict,
  prueba_hasta     date not null,
  preapproval_id   text,          -- el número de la suscripción en Mercado Pago
  estado           text,          -- pending, authorized, paused o cancelled
  correo_pago      text,          -- el correo de su cuenta de Mercado Pago
  monto            int,           -- pesos enteros
  autorizada_desde date,          -- el día que puso la tarjeta
  pagado_hasta     date,          -- lo mueve SOLO un cobro aprobado, o su devolución
  creada           timestamptz not null default now(),
  actualizada      timestamptz not null default now()
);

create unique index if not exists suscripciones_por_preapproval
  on public.suscripciones (preapproval_id);

-- ------------------------------------------------------------
--  NADIE ENTRA DIRECTO
--
--  RLS encendida y SIN ninguna regla: con la llave pública no se puede
--  leer ni escribir nada. Si una persona pudiera escribir su propia
--  fila, se pondría "pagado hasta 2099". La única que toca esta tabla
--  es la función `suscripcion`, que le pregunta a Mercado Pago.
-- ------------------------------------------------------------
alter table public.suscripciones enable row level security;
revoke all on public.suscripciones from anon, authenticated;

-- ------------------------------------------------------------
--  Para mirar quién está al día:
--    select u.email, s.estado, s.pagado_hasta, s.prueba_hasta
--      from public.suscripciones s join auth.users u on u.id = s.usuario_id
--     order by s.actualizada desc;
--
--  Para regalarle el uso a alguien (un cliente de la asesoría):
--    update public.suscripciones set prueba_hasta = '2027-12-31'
--     where usuario_id = (select id from auth.users where email = 'su@correo.cl');
-- ------------------------------------------------------------
