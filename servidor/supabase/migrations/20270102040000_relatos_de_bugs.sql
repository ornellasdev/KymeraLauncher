-- Relatos de bugs. Uma IA junta os relatos do mesmo problema e sugere a criticidade. A prioridade vem da criticidade e de
-- quantos relatos o problema tem. Quem confirma, corrige ou descarta um problema é sempre a administração.

create table public.relatos (
  numero bigint generated always as identity primary key,
  -- Nulo quando a conta foi apagada.
  de uuid references public.pessoas on delete set null,
  tela text not null check (length(tela) between 1 and 40),
  texto text not null check (length(texto) between 1 and 2000),
  versao text not null check (length(versao) <= 20),
  sistema text not null check (length(sistema) <= 80),
  criado_em timestamptz not null default now(),
  -- O primeiro relato do mesmo problema. Nulo no próprio primeiro, e é nele que valem os campos abaixo.
  igual_a bigint references public.relatos on delete set null,
  titulo text,
  criticidade text check (criticidade in ('critica', 'alta', 'media', 'baixa')),
  -- A administração escolheu a criticidade, e a IA não muda mais.
  escolhida boolean not null default false,
  situacao text not null default 'novo' check (situacao in ('novo', 'confirmado', 'corrigido', 'descartado')),
  fechado_em timestamptz,
  analise text not null default 'esperando' check (analise in ('esperando', 'analisando', 'pronta', 'falhou')),
  tentativas int not null default 0,
  analise_desde timestamptz,
  check (igual_a <> numero),
  check ((fechado_em is not null) = (situacao in ('corrigido', 'descartado')))
);
create index relatos_de on public.relatos (de, criado_em);
create index relatos_igual_a on public.relatos (igual_a);
create index relatos_a_analisar on public.relatos (numero) where analise in ('esperando', 'analisando');
create index relatos_analise_desde on public.relatos (analise_desde);
create index relatos_fechado_em on public.relatos (fechado_em);

alter table public.relatos enable row level security;
revoke all on table public.relatos from public, anon, authenticated;

create function public.peso_da_criticidade(p_criticidade text)
returns int language sql immutable set search_path = '' as $$
  select case p_criticidade when 'critica' then 8 when 'alta' then 4 when 'media' then 2 when 'baixa' then 1 end;
$$;

-- O peso da criticidade vezes os relatos: um problema crítico é urgente já no primeiro, e um médio, no quarto.
create function public.prioridade_do_problema(p_criticidade text, p_relatos bigint)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_criticidade is null then null
    when public.peso_da_criticidade(p_criticidade) * p_relatos >= 8 then 'urgente'
    when public.peso_da_criticidade(p_criticidade) * p_relatos >= 4 then 'alta'
    when public.peso_da_criticidade(p_criticidade) * p_relatos >= 2 then 'media'
    else 'baixa' end;
$$;

-- Responde o número, ou a recusa.
create function public.relatar(p_eu uuid, p_tela text, p_texto text, p_versao text, p_sistema text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_numero bigint;
begin
  -- Dois pedidos ao mesmo tempo não passam do limite nem viram dois relatos.
  perform from public.pessoas where id = p_eu for no key update;
  select numero into v_numero from public.relatos
  where de = p_eu and tela = p_tela and texto = p_texto and criado_em > now() - interval '1 day' limit 1;
  if v_numero is not null then return jsonb_build_object('numero', v_numero); end if;
  if (select count(*) from public.relatos where de = p_eu and criado_em > now() - interval '1 day') >= 10 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.relatos (de, tela, texto, versao, sistema) values (p_eu, p_tela, p_texto, p_versao, p_sistema)
  returning numero into v_numero;
  return jsonb_build_object('numero', v_numero);
end $$;

-- Passa um problema inteiro para dentro de outro, que precisa estar aberto.
create function public.juntar_problemas(p_numero bigint, p_com bigint)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_de public.relatos;
  v_com public.relatos;
begin
  -- Sempre na mesma ordem, para dois pedidos não se travarem.
  perform from public.relatos where numero in (p_numero, p_com) order by numero for update;
  select * into v_de from public.relatos where numero = p_numero and igual_a is null and fechado_em is null;
  select * into v_com from public.relatos where numero = p_com and numero <> p_numero and igual_a is null and fechado_em is null;
  if v_de.numero is null or v_com.numero is null then return false; end if;
  update public.relatos set igual_a = p_com, situacao = v_com.situacao where numero = p_numero or igual_a = p_numero;
  -- Um relato a mais pode mostrar que o problema é mais grave, e nunca menos.
  if not v_com.escolhida and public.peso_da_criticidade(v_de.criticidade) > coalesce(public.peso_da_criticidade(v_com.criticidade), 0) then
    update public.relatos set criticidade = v_de.criticidade where numero = p_com;
  end if;
  return true;
end $$;

-- Separa o próximo relato para a IA, sem dizer de quem ele é. Nulo se não houver nenhum, se a IA já estiver com outro ou
-- se o limite do dia acabou. Um de cada vez, senão dois relatos novos do mesmo problema não se encontram.
-- `vez` identifica esta tentativa: a resposta de uma que demorou demais é ignorada.
create function public.pegar_relato()
returns jsonb language plpgsql set search_path = '' as $$
declare
  r public.relatos;
begin
  perform pg_advisory_xact_lock(hashtextextended('pegar relato', 0));
  -- O servidor parou no meio destas.
  update public.relatos set analise = case when tentativas < 3 then 'esperando' else 'falhou' end
  where analise = 'analisando' and analise_desde < now() - interval '2 minutes';
  if exists (select from public.relatos where analise = 'analisando') then return null; end if;
  if (select coalesce(sum(tentativas), 0) from public.relatos where analise_desde > now() - interval '1 day') >= 150 then
    return null;
  end if;
  select * into r from public.relatos
  where analise = 'esperando' and (analise_desde is null or analise_desde < now() - interval '10 minutes')
  order by numero limit 1 for update;
  if r.numero is null then return null; end if;
  update public.relatos set analise = 'analisando', tentativas = tentativas + 1, analise_desde = clock_timestamp()
  where numero = r.numero returning * into r;
  return jsonb_build_object(
    'numero', r.numero, 'vez', r.analise_desde, 'tela', r.tela, 'texto', r.texto,
    -- Quem a administração já juntou a outro não muda de lugar.
    'outros', case when r.igual_a is not null or r.fechado_em is not null then '[]' else (
      select coalesce(jsonb_agg(jsonb_build_object('numero', o.numero, 'tela', o.tela, 'titulo', o.titulo, 'texto', left(o.texto, 200)) order by o.numero), '[]')
      from (select * from public.relatos
        where numero <> r.numero and igual_a is null and fechado_em is null and analise = 'pronta'
        order by numero desc limit 100) o) end);
end $$;

create function public.guardar_analise(p_numero bigint, p_vez timestamptz, p_titulo text, p_criticidade text, p_igual_a bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.relatos set
    analise = 'pronta', titulo = p_titulo, criticidade = case when escolhida then criticidade else p_criticidade end
  where numero = p_numero and analise = 'analisando' and analise_desde = p_vez;
  if not found then return false; end if;
  -- Um número inventado, ou de um problema que fechou agora, não junta nada.
  if p_igual_a is not null then perform public.juntar_problemas(p_numero, p_igual_a); end if;
  return true;
end $$;

-- `p_conta` é se a tentativa conta. Não conta quando a culpa não é do relato, como no fim da cota grátis.
create function public.adiar_analise(p_numero bigint, p_vez timestamptz, p_conta boolean)
returns void language sql set search_path = '' as $$
  update public.relatos set
    tentativas = case when p_conta then tentativas else tentativas - 1 end,
    analise = case when p_conta and tentativas >= 3 then 'falhou' else 'esperando' end
  where numero = p_numero and analise = 'analisando' and analise_desde = p_vez;
$$;

-- Só quem administra usa o que vem abaixo. O servidor confere o papel antes de chamar.

-- Um problema por linha. Os abertos começam pelos de maior prioridade, e um que a IA ainda não leu conta como médio. Os
-- fechados começam pelos mais novos, e saem do banco depois de 180 dias.
create function public.admin_problemas(p_fechados boolean, p_criticidade text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.relatos where fechado_em < now() - interval '180 days';
  return (
    with problemas as (
      select r.*, q.relatos, q.ultimo, coalesce(public.peso_da_criticidade(r.criticidade), 2) as peso
      from public.relatos r
      cross join lateral (select count(*) as relatos, max(i.criado_em) as ultimo from public.relatos i
        where i.numero = r.numero or i.igual_a = r.numero) q
      where r.igual_a is null and (r.fechado_em is not null) = p_fechados and (p_criticidade is null or r.criticidade = p_criticidade)
    ), na_ordem as (
      select *, row_number() over (order by fechado_em desc, peso * relatos desc, peso desc, numero) as lugar from problemas
    )
    select jsonb_build_object('total', count(*), 'problemas', coalesce(jsonb_agg(jsonb_build_object(
      'numero', numero, 'titulo', titulo, 'texto', left(texto, 200), 'tela', tela, 'situacao', situacao,
      'criticidade', criticidade, 'prioridade', public.prioridade_do_problema(criticidade, relatos),
      'relatos', relatos, 'ultimo', ultimo, 'analise', analise) order by lugar) filter (where lugar <= 100), '[]'))
    from na_ordem);
end $$;

-- Os relatos de um problema, do mais novo para o mais antigo. Nulo se ele não existir mais ou se foi juntado a outro.
create function public.admin_problema(p_numero bigint)
returns jsonb language sql stable set search_path = '' as $$
  select (select jsonb_agg(jsonb_build_object(
      'numero', i.numero, 'tela', i.tela, 'texto', i.texto, 'versao', i.versao, 'sistema', i.sistema, 'criadoEm', i.criado_em,
      'de', (select jsonb_build_object('id', p.id, 'nome', p.nome) from public.pessoas p where p.id = i.de)) order by i.numero desc)
    from (select * from public.relatos where numero = r.numero or igual_a = r.numero order by numero desc limit 100) i)
  from public.relatos r where r.numero = p_numero and r.igual_a is null;
$$;

-- Sem `p_criticidade`, ela continua como está.
create function public.admin_mudar_problema(p_numero bigint, p_situacao text, p_criticidade text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.relatos set escolhida = escolhida or p_criticidade is not null, criticidade = coalesce(p_criticidade, criticidade)
  where numero = p_numero and igual_a is null;
  if not found then return false; end if;
  update public.relatos set
    situacao = p_situacao,
    fechado_em = case when p_situacao in ('corrigido', 'descartado') then coalesce(fechado_em, now()) end
  where numero = p_numero or igual_a = p_numero;
  return true;
end $$;

-- Tira um relato do problema em que a IA o pôs. Ele volta a ser um problema próprio.
create function public.admin_separar_relato(p_numero bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.relatos set igual_a = null where numero = p_numero and igual_a is not null;
  return found;
end $$;

create function public.admin_analisar_relato(p_numero bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.relatos set analise = 'esperando', tentativas = 0, analise_desde = null where numero = p_numero and analise = 'falhou';
  return found;
end $$;

-- Como antes, e agora com os problemas que a administração ainda não olhou.
create or replace function public.admin_resumo()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pessoas', (select count(*) from public.pessoas),
    'servidores', (select count(*) from public.servidores),
    'assinantes', (select count(*) from public.assinaturas a join public.pessoas p on p.id = a.pessoa
      where not p.administra and (a.ate is null or a.ate > now())),
    'suspensas', (select count(*) from public.pessoas p where public.esta_suspensa(p)),
    'denuncias', (select count(*) from public.denuncias where aberta),
    'bugs', (select count(*) from public.relatos where situacao = 'novo' and igual_a is null),
    'verificadas', (select count(*) from public.pessoas where verificacao is not null)
      + (select count(*) from public.servidores where oficial_como is not null));
$$;

create function public.passar_relatos() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.relatos set de = new.pessoa where de = old.pessoa;
  return null;
end $$;
create trigger passar_relatos after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.passar_relatos();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.peso_da_criticidade(text),
  public.prioridade_do_problema(text, bigint),
  public.relatar(uuid, text, text, text, text),
  public.juntar_problemas(bigint, bigint),
  public.pegar_relato(),
  public.guardar_analise(bigint, timestamptz, text, text, bigint),
  public.adiar_analise(bigint, timestamptz, boolean),
  public.admin_problemas(boolean, text),
  public.admin_problema(bigint),
  public.admin_mudar_problema(bigint, text, text),
  public.admin_separar_relato(bigint),
  public.admin_analisar_relato(bigint),
  public.admin_resumo(),
  public.passar_relatos()
from public, anon, authenticated;
