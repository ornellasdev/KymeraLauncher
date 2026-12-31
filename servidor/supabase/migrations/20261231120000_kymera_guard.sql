-- Kymera Guard: o Kymera do celular faz o papel do aplicativo autenticador e também aprova um login com um toque.
-- Ele é um `meio` 'app' como os outros, então as versões antigas pedem o código e continuam entrando.
alter table public.duas_etapas
  -- Muda a cada celular. É por ele que o celular sabe que a chave guardada nele ainda vale.
  add guard uuid,
  add aparelho text check (length(aparelho) between 1 and 60),
  add check (guard is null or meio = 'app'),
  add check ((guard is null) = (aparelho is null));

-- Logins que esperam a resposta do celular. Somem quando a verificação muda ou é desligada.
create table public.pedidos_de_entrada (
  id uuid primary key default gen_random_uuid(),
  pessoa uuid not null references public.duas_etapas on delete cascade,
  -- O número que aparece em quem está entrando, e os que o celular mostra para a pessoa escolher.
  numero smallint not null check (numero between 10 and 99),
  opcoes smallint[] not null check (numero = any (opcoes)),
  de text check (de in ('computador', 'celular')),
  situacao text not null default 'esperando' check (situacao in ('esperando', 'aprovado', 'recusado', 'usado')),
  criado_em timestamptz not null default now()
);
create index pedidos_de_entrada_pessoa on public.pedidos_de_entrada (pessoa, criado_em);
alter table public.pedidos_de_entrada enable row level security;
revoke all on public.pedidos_de_entrada from public, anon, authenticated;

create or replace function public.ver_etapas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'meio', e.meio, 'email', e.email, 'chave', e.chave, 'guard', e.guard, 'aparelho', e.aparelho,
    'reservas', (select count(*) from public.codigos_reserva where pessoa = p_eu),
    'dono', exists (select from public.membros where pessoa = p_eu and papel = 'dono')
  )
  from (select p_eu as id) eu left join public.duas_etapas e on e.pessoa = eu.id;
$$;

-- Como antes, e agora também com o celular do Kymera Guard. Quem chama sem os dois últimos continua funcionando.
drop function public.ligar_etapas(uuid, text, text, text, bigint, text[], boolean);
create function public.ligar_etapas(p_eu uuid, p_meio text, p_email text, p_chave text, p_passo bigint, p_reservas text[], p_trocar boolean,
  p_guard uuid default null, p_aparelho text default null)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.pessoas where id = p_eu for update;
  if not p_trocar and exists (select from public.duas_etapas where pessoa = p_eu) then return false; end if;
  delete from public.duas_etapas where pessoa = p_eu;
  insert into public.duas_etapas (pessoa, meio, email, chave, ultimo_passo, guard, aparelho)
  values (p_eu, p_meio, p_email, p_chave, p_passo, p_guard, p_aparelho);
  insert into public.codigos_reserva (pessoa, resumo) select p_eu, unnest(p_reservas);
  return true;
end $$;

-- Nulo depois de 5 pedidos em 10 minutos, para ninguém encher o celular de avisos. O código continua valendo.
create function public.pedir_entrada(p_eu uuid, p_numero int, p_opcoes int[], p_de text)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  perform from public.duas_etapas where pessoa = p_eu and guard is not null for update;
  if not found then return null; end if;
  delete from public.pedidos_de_entrada where pessoa = p_eu and criado_em < now() - interval '10 minutes';
  if (select count(*) from public.pedidos_de_entrada where pessoa = p_eu) >= 5 then return null; end if;
  insert into public.pedidos_de_entrada (pessoa, numero, opcoes, de) values (p_eu, p_numero, p_opcoes, p_de) returning id into v_id;
  return v_id;
end $$;

-- Os que esperam a resposta. O número certo fica de fora, porque quem o sabe é quem está vendo a tela do login.
create function public.ver_pedidos_de_entrada(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'opcoes', opcoes, 'de', de, 'em', criado_em) order by criado_em desc), '[]')
  from public.pedidos_de_entrada
  where pessoa = p_eu and situacao = 'esperando' and criado_em > now() - interval '10 minutes';
$$;

-- `p_numero` nulo recusa. Um número errado também, porque a pessoa está vendo outra tela.
create function public.responder_entrada(p_eu uuid, p_pedido uuid, p_numero int)
returns text language sql set search_path = '' as $$
  update public.pedidos_de_entrada set situacao = case when numero = p_numero then 'aprovado' else 'recusado' end
  where id = p_pedido and pessoa = p_eu and situacao = 'esperando' and criado_em > now() - interval '10 minutes'
  returning situacao;
$$;

-- Como está o pedido. Um aprovado só é entregue uma vez, e só com `p_usar`.
create function public.conferir_entrada(p_eu uuid, p_pedido uuid, p_usar boolean)
returns text language plpgsql set search_path = '' as $$
declare
  v_situacao text;
begin
  select situacao into v_situacao from public.pedidos_de_entrada
  where id = p_pedido and pessoa = p_eu and criado_em > now() - interval '10 minutes' for update;
  if v_situacao = 'aprovado' and p_usar then
    update public.pedidos_de_entrada set situacao = 'usado' where id = p_pedido;
  end if;
  return coalesce(v_situacao, 'usado');
end $$;

-- A pessoa entrou com o código, então o celular não precisa mais perguntar.
create function public.encerrar_entrada(p_eu uuid, p_pedido uuid)
returns void language sql set search_path = '' as $$
  update public.pedidos_de_entrada set situacao = 'usado' where id = p_pedido and pessoa = p_eu;
$$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.ver_etapas(uuid),
  public.ligar_etapas(uuid, text, text, text, bigint, text[], boolean, uuid, text),
  public.pedir_entrada(uuid, int, int[], text),
  public.ver_pedidos_de_entrada(uuid),
  public.responder_entrada(uuid, uuid, int),
  public.conferir_entrada(uuid, uuid, boolean),
  public.encerrar_entrada(uuid, uuid)
from public, anon, authenticated;
