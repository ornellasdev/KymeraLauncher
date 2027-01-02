-- Cargos e permissões nos servidores, no geral e por canal, com banimento, castigo, apelido, modo lento e registro de auditoria.
-- O papel da tabela `membros` passa a ser só dono ou membro: quem era moderador recebe o cargo “Moderador”.

-- O número de cada permissão é a posição dela aqui, e o aplicativo usa a mesma ordem. Novas só entram no fim.
create function public.permissoes(variadic p_nomes text[])
returns bigint language sql immutable set search_path = '' as $$
  select bit_or(1::bigint << (array_position(array[
    'administrador', 'ver_canais', 'gerenciar_canais', 'gerenciar_cargos', 'ver_registro', 'gerenciar_servidor',
    'criar_convite', 'mudar_apelido', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar', 'enviar', 'anexar', 'reagir',
    'gerenciar_mensagens', 'fixar', 'historico', 'sem_modo_lento', 'conectar', 'criar_eventos'], nome) - 1))
  from unnest(p_nomes) nome;
$$;
create function public.todas_as_permissoes()
returns bigint language sql immutable set search_path = '' as $$ select (1::bigint << 21) - 1 $$;
-- As que também dá para mudar em um canal só.
create function public.permissoes_dos_canais()
returns bigint language sql immutable set search_path = '' as $$
  select public.permissoes('ver_canais', 'gerenciar_canais', 'enviar', 'anexar', 'reagir', 'gerenciar_mensagens', 'fixar',
    'historico', 'sem_modo_lento', 'conectar', 'criar_eventos');
$$;

create table public.cargos (
  id bigint generated always as identity primary key,
  servidor uuid not null references public.servidores on delete cascade,
  nome text not null check (length(nome) between 1 and 40),
  cor text check (cor ~ '^#[0-9a-f]{6}$'),
  -- Zero no cargo de todos, e de 1 em diante, sem buracos, nos outros. O mais alto manda nos de baixo.
  posicao int not null check (posicao >= 0),
  permissoes bigint not null default 0,
  -- Quem o tem aparece em um grupo à parte na lista de membros.
  separado boolean not null default false,
  -- `todos` vale para cada membro sem precisar dar. `moderador` é o que os aplicativos até a 0.57.0 dão e tiram.
  padrao text check (padrao in ('todos', 'moderador')),
  check ((padrao is not distinct from 'todos') = (posicao = 0)),
  unique (servidor, padrao)
);
create index cargos_servidor on public.cargos (servidor, posicao);

create table public.cargos_dos_membros (
  cargo bigint not null references public.cargos on delete cascade,
  servidor uuid not null,
  pessoa uuid not null,
  primary key (servidor, pessoa, cargo),
  foreign key (servidor, pessoa) references public.membros on delete cascade
);
create index cargos_dos_membros_cargo on public.cargos_dos_membros (cargo);

-- O que muda em um canal, para um cargo ou uma pessoa. O que não está em nenhum dos dois números vem do servidor.
create table public.permissoes_de_canal (
  id bigint generated always as identity primary key,
  canal bigint not null references public.canais on delete cascade,
  cargo bigint references public.cargos on delete cascade,
  pessoa uuid references public.pessoas on delete cascade,
  permite bigint not null,
  nega bigint not null,
  check (num_nonnulls(cargo, pessoa) = 1),
  check (permite & nega = 0 and permite | nega <> 0),
  unique nulls not distinct (canal, cargo, pessoa)
);
create index permissoes_de_canal_cargo on public.permissoes_de_canal (cargo) where cargo is not null;
create index permissoes_de_canal_pessoa on public.permissoes_de_canal (pessoa) where pessoa is not null;

create table public.banidos (
  servidor uuid not null references public.servidores on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  por uuid references public.pessoas on delete set null,
  motivo text not null default '' check (length(motivo) <= 300),
  em timestamptz not null default now(),
  primary key (servidor, pessoa)
);
create index banidos_pessoa on public.banidos (pessoa);
create index banidos_por on public.banidos (por);

-- O registro de auditoria. Cada linha some depois de 45 dias. Os nomes das pessoas são lidos na hora, e nunca guardados aqui.
create table public.registro (
  id bigint generated always as identity primary key,
  servidor uuid not null references public.servidores on delete cascade,
  -- Nulo quando foi a administração do Kymera, ou a conta não existe mais.
  quem uuid references public.pessoas on delete set null,
  acao text not null,
  pessoa uuid references public.pessoas on delete set null,
  dados jsonb not null default '{}',
  motivo text not null default '' check (length(motivo) <= 300),
  em timestamptz not null default now()
);
create index registro_servidor on public.registro (servidor, id);
create index registro_quem on public.registro (quem);
create index registro_pessoa on public.registro (pessoa);

-- O ícone e o banner. Cada imagem nova ganha um id novo, como as fotos das pessoas.
create table public.imagens_de_servidor (
  id uuid primary key,
  servidor uuid not null references public.servidores on delete cascade,
  qual text not null check (qual in ('icone', 'banner')),
  imagem bytea not null check (octet_length(imagem) <= 204800),
  unique (servidor, qual)
);

alter table public.membros add apelido text check (length(apelido) between 1 and 32), add castigo_ate timestamptz;
alter table public.canais
  add topico text not null default '' check (length(topico) <= 1024),
  add lento int not null default 0 check (lento between 0 and 21600);
alter table public.links_de_convite add de uuid references public.pessoas on delete set null;
create index links_de_convite_de on public.links_de_convite (de);
-- O canal em que a partida foi publicada. Sem chave estrangeira: se ele sumir, só quem foi convidado continua a vê-la.
alter table public.partidas add canal bigint;

alter table public.cargos enable row level security;
alter table public.cargos_dos_membros enable row level security;
alter table public.permissoes_de_canal enable row level security;
alter table public.imagens_de_servidor enable row level security;
alter table public.banidos enable row level security;
alter table public.registro enable row level security;
revoke all on public.cargos, public.cargos_dos_membros, public.permissoes_de_canal, public.banidos, public.registro,
  public.imagens_de_servidor
from public, anon, authenticated;

-- Nos servidores que já existem, os membros continuam sem poder convidar.
insert into public.cargos (servidor, nome, posicao, permissoes, padrao)
select id, 'todos', 0, public.permissoes('ver_canais', 'mudar_apelido', 'enviar', 'anexar', 'reagir', 'historico', 'conectar',
  'criar_eventos'), 'todos' from public.servidores;

-- O cargo de moderador do servidor, criado na primeira vez.
create function public.cargo_de_moderador(p_servidor uuid)
returns bigint language plpgsql set search_path = '' as $$
declare
  v_id bigint;
begin
  select id into v_id from public.cargos where servidor = p_servidor and padrao = 'moderador';
  if v_id is null then
    insert into public.cargos (servidor, nome, cor, posicao, permissoes, separado, padrao)
    values (p_servidor, 'Moderador', '#5cc8ff', (select max(posicao) + 1 from public.cargos where servidor = p_servidor),
      public.permissoes('ver_registro', 'criar_convite', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar',
        'gerenciar_mensagens', 'fixar'), true, 'moderador')
    returning id into v_id;
  end if;
  return v_id;
end $$;

insert into public.cargos_dos_membros (cargo, servidor, pessoa)
select public.cargo_de_moderador(servidor), servidor, pessoa from public.membros where papel = 'moderador';
update public.membros set papel = 'membro' where papel = 'moderador';
alter table public.membros drop constraint membros_papel_check,
  add constraint membros_papel_check check (papel in ('dono', 'membro'));

-- O que os cargos da pessoa somam, sem olhar os canais. Nulo para quem não é do servidor.
create function public.permissoes_no_servidor(p_eu uuid, p_servidor uuid)
returns bigint language sql stable set search_path = '' as $$
  select case
    when m.papel = 'dono' or g.soma & public.permissoes('administrador') <> 0 then public.todas_as_permissoes()
    when m.castigo_ate > now() then g.soma & public.permissoes('ver_canais', 'historico')
    else g.soma end
  from public.membros m
  cross join lateral (
    select coalesce(bit_or(c.permissoes), 0) as soma from public.cargos c
    where c.servidor = p_servidor and (c.padrao = 'todos' or c.id in (
      select cargo from public.cargos_dos_membros where servidor = p_servidor and pessoa = p_eu))) g
  where m.servidor = p_servidor and m.pessoa = p_eu;
$$;

-- Como no Discord: o servidor, depois o que o canal muda para todos, para os cargos da pessoa e para ela.
-- Zero para quem não vê o canal, e nulo para quem não é do servidor.
create function public.permissoes_no_canal(p_eu uuid, p_canal bigint)
returns bigint language sql stable set search_path = '' as $$
  select case
    when m.papel = 'dono' or g.soma & public.permissoes('administrador') <> 0 then public.todas_as_permissoes()
    when f.final & public.permissoes('ver_canais') = 0 then 0
    when m.castigo_ate > now() then f.final & public.permissoes('ver_canais', 'historico')
    else f.final end
  from public.canais c
  join public.membros m on m.servidor = c.servidor and m.pessoa = p_eu
  cross join lateral (
    select array_agg(x.cargo) as meus from public.cargos_dos_membros x
    where x.servidor = c.servidor and x.pessoa = p_eu) d
  cross join lateral (
    select coalesce(bit_or(a.permissoes), 0) as soma from public.cargos a
    where a.servidor = c.servidor and (a.padrao = 'todos' or a.id = any (d.meus))) g
  cross join lateral (
    select
      coalesce(bit_or(p.nega) filter (where a.padrao = 'todos'), 0) as nega_todos,
      coalesce(bit_or(p.permite) filter (where a.padrao = 'todos'), 0) as permite_todos,
      coalesce(bit_or(p.nega) filter (where p.cargo = any (d.meus)), 0) as nega_cargos,
      coalesce(bit_or(p.permite) filter (where p.cargo = any (d.meus)), 0) as permite_cargos,
      coalesce(bit_or(p.nega) filter (where p.pessoa = p_eu), 0) as nega_pessoa,
      coalesce(bit_or(p.permite) filter (where p.pessoa = p_eu), 0) as permite_pessoa
    from public.permissoes_de_canal p left join public.cargos a on a.id = p.cargo
    where p.canal = c.id) o
  cross join lateral (select
    (((((g.soma & ~o.nega_todos) | o.permite_todos) & ~o.nega_cargos) | o.permite_cargos) & ~o.nega_pessoa) | o.permite_pessoa
    as final) f
  where c.id = p_canal;
$$;

create function public.pode_no_servidor(p_eu uuid, p_servidor uuid, p_permissao text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.permissoes_no_servidor(p_eu, p_servidor) & public.permissoes(p_permissao) <> 0, false);
$$;
create function public.pode_no_canal(p_eu uuid, p_canal bigint, p_permissao text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.permissoes_no_canal(p_eu, p_canal) & public.permissoes(p_permissao) <> 0, false);
$$;

-- Ninguém mexe em quem está na mesma altura ou acima. Nulo para quem não é do servidor.
create function public.altura_no_servidor(p_pessoa uuid, p_servidor uuid)
returns int language sql stable set search_path = '' as $$
  select case when m.papel = 'dono' then 2147483647 else coalesce((
    select max(c.posicao) from public.cargos_dos_membros x join public.cargos c on c.id = x.cargo
    where x.servidor = p_servidor and x.pessoa = p_pessoa), 0) end
  from public.membros m where m.servidor = p_servidor and m.pessoa = p_pessoa;
$$;

-- O que os aplicativos até a 0.57.0 entendem. Só serve para eles saberem quais botões mostrar.
create function public.papel_para_a_tela(p_pessoa uuid, p_servidor uuid)
returns text language sql stable set search_path = '' as $$
  select case when papel = 'dono' then 'dono'
    when public.pode_no_servidor(p_pessoa, p_servidor, 'gerenciar_mensagens') then 'moderador' else 'membro' end
  from public.membros where servidor = p_servidor and pessoa = p_pessoa;
$$;

-- Alguém do servidor pode não ver este canal. Os avisos dele vão por um caminho que só recebe quem o vê.
create function public.canal_privado(p_canal bigint)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select from public.cargos g join public.canais c on c.servidor = g.servidor
      where c.id = p_canal and g.padrao = 'todos' and g.permissoes & public.permissoes('ver_canais', 'administrador') <> 0)
    or exists (select from public.permissoes_de_canal where canal = p_canal and nega & public.permissoes('ver_canais') <> 0);
$$;

-- Sem poder ver o histórico, a pessoa só lê o que veio depois de ela entrar no servidor.
create function public.le_desde(p_eu uuid, p_canal bigint)
returns bigint language sql stable set search_path = '' as $$
  select case when public.pode_no_canal(p_eu, p_canal, 'historico') then 0 else m.desde end
  from public.canais c join public.membros m on m.servidor = c.servidor and m.pessoa = p_eu where c.id = p_canal;
$$;

create function public.registrar(p_servidor uuid, p_quem uuid, p_acao text, p_pessoa uuid default null, p_dados jsonb default '{}',
  p_motivo text default '')
returns void language plpgsql set search_path = '' as $$
begin
  delete from public.registro where servidor = p_servidor and em < now() - interval '45 days';
  insert into public.registro (servidor, quem, acao, pessoa, dados, motivo)
  values (p_servidor, p_quem, p_acao, p_pessoa, p_dados, coalesce(p_motivo, ''));
end $$;

-- As mudanças entre dois objetos, como { "nome": ["antes", "depois"] }.
create function public.o_que_mudou(p_antes jsonb, p_depois jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(d.key, jsonb_build_array(p_antes -> d.key, d.value)), '{}')
  from jsonb_each(p_depois) d where p_antes -> d.key is distinct from d.value;
$$;

-- Depois de mudar quem pode o quê: troca o canal de avisos, para quem perdeu acesso parar de ouvir, e tira das salas quem não
-- pode mais estar nelas. Devolve o giro de antes, que é onde todos ainda estão ouvindo.
create function public.refazer_acessos(p_servidor uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_giro int;
begin
  update public.servidores set giro = giro + 1 where id = p_servidor returning giro - 1 into v_giro;
  with fora as (
    delete from public.na_voz v using public.canais c
    where c.id = v.canal and c.servidor = p_servidor and not public.pode_no_canal(v.pessoa, c.id, 'conectar')
    returning v.sala
  )
  insert into public.salas_a_avisar select distinct sala from fora on conflict do nothing;
  return jsonb_build_object('giro', v_giro);
end $$;

-- ---------- Cargos ----------

create function public.listar_cargos(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'cor', c.cor, 'posicao', c.posicao,
      'permissoes', c.permissoes, 'separado', c.separado, 'todos', c.posicao = 0) order by c.posicao desc)
    from public.cargos c where c.servidor = p_servidor) end;
$$;

create function public.criar_cargo(p_eu uuid, p_servidor uuid, p_nome text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id bigint;
begin
  perform from public.servidores where id = p_servidor for update;
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_cargos') or public.altura_no_servidor(p_eu, p_servidor) = 0 then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if (select count(*) from public.cargos where servidor = p_servidor) >= 250 then
    return jsonb_build_object('recusa', 'muitos_cargos');
  end if;
  update public.cargos set posicao = posicao + 1 where servidor = p_servidor and posicao > 0;
  insert into public.cargos (servidor, nome, posicao) values (p_servidor, p_nome, 1) returning id into v_id;
  perform public.registrar(p_servidor, p_eu, 'cargo_criado', null, jsonb_build_object('cargo', p_nome));
  return jsonb_build_object('id', v_id);
end $$;

-- O cargo, se a pessoa pode mexer nele. Trava o servidor.
create function public.cargo_que_mexo(p_eu uuid, p_servidor uuid, p_cargo bigint)
returns public.cargos language plpgsql set search_path = '' as $$
declare
  v_cargo public.cargos;
begin
  perform from public.servidores where id = p_servidor for update;
  select * into v_cargo from public.cargos where id = p_cargo and servidor = p_servidor;
  if public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_cargos') and v_cargo.posicao < public.altura_no_servidor(p_eu, p_servidor) then
    return v_cargo;
  end if;
  return null;
end $$;

create function public.mudar_cargo(p_eu uuid, p_servidor uuid, p_cargo bigint, p_nome text, p_cor text, p_permissoes bigint,
  p_separado boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_antes public.cargos := public.cargo_que_mexo(p_eu, p_servidor, p_cargo);
  v_depois public.cargos;
  v_mudou jsonb;
begin
  if v_antes.id is null then return jsonb_build_object('recusa', 'permissao'); end if;
  -- Ninguém dá nem tira uma permissão que não tem.
  if p_permissoes & ~public.todas_as_permissoes() <> 0
    or (v_antes.permissoes # p_permissoes) & ~public.permissoes_no_servidor(p_eu, p_servidor) <> 0 then
    return jsonb_build_object('recusa', 'nao_tem');
  end if;
  update public.cargos set permissoes = p_permissoes,
    nome = case when posicao = 0 then nome else p_nome end,
    cor = case when posicao > 0 then p_cor end,
    separado = posicao > 0 and p_separado
  where id = p_cargo returning * into v_depois;
  v_mudou := public.o_que_mudou(to_jsonb(v_antes), to_jsonb(v_depois));
  if v_mudou <> '{}' then
    perform public.registrar(p_servidor, p_eu, 'cargo_mudou', null, jsonb_build_object('cargo', v_depois.nome, 'mudou', v_mudou));
  end if;
  return public.refazer_acessos(p_servidor);
end $$;

create function public.apagar_cargo(p_eu uuid, p_servidor uuid, p_cargo bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_cargo public.cargos := public.cargo_que_mexo(p_eu, p_servidor, p_cargo);
begin
  if v_cargo.id is null or v_cargo.posicao = 0 then return jsonb_build_object('recusa', 'permissao'); end if;
  delete from public.cargos where id = p_cargo;
  update public.cargos set posicao = posicao - 1 where servidor = p_servidor and posicao > v_cargo.posicao;
  perform public.registrar(p_servidor, p_eu, 'cargo_apagado', null, jsonb_build_object('cargo', v_cargo.nome));
  return public.refazer_acessos(p_servidor);
end $$;

-- `p_ordem` traz todos os cargos, menos o de todos, do mais alto para o mais baixo.
create function public.ordenar_cargos(p_eu uuid, p_servidor uuid, p_ordem bigint[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_altura int;
  v_quantos int := cardinality(p_ordem);
begin
  perform from public.servidores where id = p_servidor for update;
  v_altura := public.altura_no_servidor(p_eu, p_servidor);
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_cargos') then return jsonb_build_object('recusa', 'permissao'); end if;
  if (select array_agg(id order by id) from public.cargos where servidor = p_servidor and posicao > 0)
    is distinct from (select array_agg(id order by id) from unnest(p_ordem) id) then
    return jsonb_build_object('recusa', 'cargos_mudaram');
  end if;
  -- Os que estão na altura da pessoa ou acima ficam onde estão.
  if exists (select from public.cargos where servidor = p_servidor and posicao > 0 and posicao >= v_altura
    and posicao <> v_quantos + 1 - array_position(p_ordem, id)) then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  update public.cargos set posicao = v_quantos + 1 - array_position(p_ordem, id) where servidor = p_servidor and posicao > 0;
  perform public.registrar(p_servidor, p_eu, 'cargos_em_ordem');
  return public.refazer_acessos(p_servidor);
end $$;

-- `p_cargos` são todos os cargos com que a pessoa fica.
create function public.dar_cargos(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_cargos bigint[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_altura int;
  v_ganha bigint[];
  v_perde bigint[];
begin
  perform from public.servidores where id = p_servidor for update;
  if public.papel_no_servidor(p_pessoa, p_servidor) is null then return jsonb_build_object('recusa', 'sumiu'); end if;
  v_altura := public.altura_no_servidor(p_eu, p_servidor);
  select coalesce(array_agg(distinct id), '{}') into v_ganha from unnest(p_cargos) id
  where id not in (select cargo from public.cargos_dos_membros where servidor = p_servidor and pessoa = p_pessoa);
  select coalesce(array_agg(cargo), '{}') into v_perde from public.cargos_dos_membros
  where servidor = p_servidor and pessoa = p_pessoa and cargo <> all (p_cargos);
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_cargos')
    or (select count(*) from public.cargos where id = any (v_ganha || v_perde) and servidor = p_servidor and posicao > 0
      and posicao < v_altura) <> cardinality(v_ganha || v_perde) then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if cardinality(v_ganha || v_perde) > 0 then
    delete from public.cargos_dos_membros where servidor = p_servidor and pessoa = p_pessoa and cargo = any (v_perde);
    insert into public.cargos_dos_membros (cargo, servidor, pessoa) select id, p_servidor, p_pessoa from unnest(v_ganha) id;
    perform public.registrar(p_servidor, p_eu, 'cargos_do_membro', p_pessoa, jsonb_build_object(
      'ganhou', (select coalesce(jsonb_agg(nome order by posicao desc), '[]') from public.cargos where id = any (v_ganha)),
      'perdeu', (select coalesce(jsonb_agg(nome order by posicao desc), '[]') from public.cargos where id = any (v_perde))));
  end if;
  return public.refazer_acessos(p_servidor);
end $$;

-- ---------- Permissões de um canal ----------

create function public.ver_permissoes_do_canal(p_eu uuid, p_canal bigint)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('cargo', o.cargo, 'pessoa', o.pessoa, 'permite', o.permite, 'nega', o.nega) order by o.id)
    from public.permissoes_de_canal o where o.canal = c.id), '[]')
  from public.canais c
  where c.id = p_canal and public.pode_no_canal(p_eu, c.id, 'ver_canais') and public.pode_no_servidor(p_eu, c.servidor, 'gerenciar_cargos');
$$;

-- Com os dois números em zero, o canal volta a seguir o servidor.
create function public.mudar_permissoes_do_canal(p_eu uuid, p_canal bigint, p_cargo bigint, p_pessoa uuid, p_permite bigint, p_nega bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_canal public.canais;
  v_antes public.permissoes_de_canal;
  v_minhas bigint;
begin
  select c.* into v_canal from public.canais c where c.id = p_canal;
  perform from public.servidores where id = v_canal.servidor for update;
  v_minhas := public.permissoes_no_canal(p_eu, p_canal);
  if coalesce(v_minhas, 0) = 0 or not public.pode_no_servidor(p_eu, v_canal.servidor, 'gerenciar_cargos') then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if (p_cargo is not null and not exists (select from public.cargos where id = p_cargo and servidor = v_canal.servidor))
    or (p_pessoa is not null and public.papel_no_servidor(p_pessoa, v_canal.servidor) is null) then
    return jsonb_build_object('recusa', 'sumiu');
  end if;
  select * into v_antes from public.permissoes_de_canal
  where canal = p_canal and cargo is not distinct from p_cargo and pessoa is not distinct from p_pessoa;
  if (p_permite | p_nega) & ~public.permissoes_dos_canais() <> 0 or p_permite & p_nega <> 0
    or ((coalesce(v_antes.permite, 0) # p_permite) | (coalesce(v_antes.nega, 0) # p_nega)) & ~v_minhas <> 0 then
    return jsonb_build_object('recusa', 'nao_tem');
  end if;
  if p_permite | p_nega = 0 then
    delete from public.permissoes_de_canal where id = v_antes.id;
  else
    insert into public.permissoes_de_canal (canal, cargo, pessoa, permite, nega) values (p_canal, p_cargo, p_pessoa, p_permite, p_nega)
    on conflict (canal, cargo, pessoa) do update set permite = excluded.permite, nega = excluded.nega;
  end if;
  perform public.registrar(v_canal.servidor, p_eu, 'permissoes_do_canal', p_pessoa, jsonb_build_object('canal', v_canal.nome,
    'cargo', (select nome from public.cargos where id = p_cargo),
    'permite', jsonb_build_array(coalesce(v_antes.permite, 0), p_permite), 'nega', jsonb_build_array(coalesce(v_antes.nega, 0), p_nega)));
  return public.refazer_acessos(v_canal.servidor) || jsonb_build_object('servidor', v_canal.servidor);
end $$;

-- ---------- Moderação ----------

-- Diz por que a pessoa não pode agir sobre a outra, ou nulo se pode. Trava o servidor.
create function public.recusa_sobre(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_permissao text)
returns text language plpgsql set search_path = '' as $$
begin
  perform from public.servidores where id = p_servidor for update;
  if public.papel_no_servidor(p_pessoa, p_servidor) is null then return 'sumiu'; end if;
  if p_eu = p_pessoa or not public.pode_no_servidor(p_eu, p_servidor, p_permissao)
    or public.altura_no_servidor(p_pessoa, p_servidor) >= public.altura_no_servidor(p_eu, p_servidor) then return 'permissao'; end if;
  return null;
end $$;

create function public.banir_membro(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_motivo text, p_horas int)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_recusa text := public.recusa_sobre(p_eu, p_servidor, p_pessoa, 'banir');
begin
  if v_recusa is not null then return jsonb_build_object('recusa', v_recusa); end if;
  insert into public.banidos (servidor, pessoa, por, motivo) values (p_servidor, p_pessoa, p_eu, p_motivo)
  on conflict (servidor, pessoa) do nothing;
  delete from public.membros where servidor = p_servidor and pessoa = p_pessoa;
  delete from public.permissoes_de_canal o using public.canais c where c.id = o.canal and c.servidor = p_servidor and o.pessoa = p_pessoa;
  delete from public.leituras l using public.canais c where c.id = l.canal and c.servidor = p_servidor and l.pessoa = p_pessoa;
  delete from public.links_de_convite where servidor = p_servidor and (para = p_pessoa or de = p_pessoa);
  delete from public.mensagens_de_canal m using public.canais c
  where c.id = m.canal and c.servidor = p_servidor and m.de = p_pessoa and m.enviada_em > now() - make_interval(hours => p_horas);
  perform public.registrar(p_servidor, p_eu, 'membro_banido', p_pessoa, jsonb_build_object('horas', p_horas), p_motivo);
  return public.refazer_acessos(p_servidor);
end $$;

create function public.desbanir(p_eu uuid, p_servidor uuid, p_pessoa uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not public.pode_no_servidor(p_eu, p_servidor, 'banir') then return false; end if;
  delete from public.banidos where servidor = p_servidor and pessoa = p_pessoa;
  if found then perform public.registrar(p_servidor, p_eu, 'membro_desbanido', p_pessoa); end if;
  return true;
end $$;

create function public.listar_banidos(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.pode_no_servidor(p_eu, p_servidor, 'banir') then coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'motivo', b.motivo, 'em', b.em,
      'por', (select nome from public.pessoas where id = b.por)) order by b.em desc, p.id)
    from public.banidos b join public.pessoas p on p.id = b.pessoa where b.servidor = p_servidor), '[]') end;
$$;

-- De castigo, a pessoa só lê. Com zero minutos, o castigo acaba.
create function public.castigar(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_minutos int, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_recusa text := public.recusa_sobre(p_eu, p_servidor, p_pessoa, 'castigar');
begin
  if v_recusa is not null then return jsonb_build_object('recusa', v_recusa); end if;
  if public.pode_no_servidor(p_pessoa, p_servidor, 'administrador') then return jsonb_build_object('recusa', 'administrador'); end if;
  update public.membros set castigo_ate = case when p_minutos > 0 then now() + make_interval(mins => p_minutos) end
  where servidor = p_servidor and pessoa = p_pessoa;
  perform public.registrar(p_servidor, p_eu, case when p_minutos > 0 then 'castigo' else 'fim_do_castigo' end, p_pessoa,
    case when p_minutos > 0 then jsonb_build_object('minutos', p_minutos) else '{}' end, p_motivo);
  return public.refazer_acessos(p_servidor);
end $$;

-- Nulo tira o apelido.
create function public.mudar_apelido(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_apelido text)
returns text language plpgsql set search_path = '' as $$
declare
  v_recusa text;
  v_antes text;
begin
  if p_eu = p_pessoa then
    if not public.pode_no_servidor(p_eu, p_servidor, 'mudar_apelido')
      and not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_apelidos') then return 'permissao'; end if;
  else
    v_recusa := public.recusa_sobre(p_eu, p_servidor, p_pessoa, 'gerenciar_apelidos');
    if v_recusa is not null then return v_recusa; end if;
  end if;
  select apelido into v_antes from public.membros where servidor = p_servidor and pessoa = p_pessoa for update;
  if v_antes is distinct from p_apelido then
    update public.membros set apelido = p_apelido where servidor = p_servidor and pessoa = p_pessoa;
    perform public.registrar(p_servidor, p_eu, 'apelido', p_pessoa, jsonb_build_object('mudou', jsonb_build_object('apelido',
      jsonb_build_array(v_antes, p_apelido))));
  end if;
  return null;
end $$;

-- 50 por vez, do mais novo para o mais antigo. Nulo para quem não pode ver.
create function public.ver_registro(p_eu uuid, p_servidor uuid, p_antes bigint, p_quem uuid, p_acao text)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.pode_no_servidor(p_eu, p_servidor, 'ver_registro') then coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'acao', r.acao, 'em', r.em, 'dados', r.dados, 'motivo', r.motivo,
      'quem', case when q.id is not null then jsonb_build_object('id', q.id, 'nome', q.nome, 'avatar', q.avatar) end,
      'pessoa', case when p.id is not null then jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar) end) order by r.id desc)
    from (
      select * from public.registro
      where servidor = p_servidor and em > now() - interval '45 days' and (p_antes is null or id < p_antes)
        and (p_quem is null or quem = p_quem) and (p_acao is null or acao = p_acao)
      order by id desc limit 50
    ) r left join public.pessoas q on q.id = r.quem left join public.pessoas p on p.id = r.pessoa), '[]') end;
$$;

-- ---------- O que já existia, agora com as permissões ----------

create or replace function public.criar_servidor(p_eu uuid, p_nome text, p_simbolo text, p_cor text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  -- Dois pedidos ao mesmo tempo não passam do limite.
  perform from public.pessoas where id = p_eu for update;
  if (select count(*) from public.membros where pessoa = p_eu) >= 50 then
    return jsonb_build_object('recusa', 'muitos_servidores');
  end if;
  insert into public.servidores (nome, simbolo, cor) values (p_nome, p_simbolo, p_cor) returning id into v_id;
  insert into public.membros (servidor, pessoa, papel) values (v_id, p_eu, 'dono');
  insert into public.cargos (servidor, nome, posicao, permissoes, padrao) values (v_id, 'todos', 0, public.permissoes('ver_canais',
    'criar_convite', 'mudar_apelido', 'enviar', 'anexar', 'reagir', 'historico', 'conectar', 'criar_eventos'), 'todos');
  insert into public.canais (servidor, tipo, nome) values (v_id, 'texto', 'geral'), (v_id, 'voz', 'Sala da galera');
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.mudar_servidor(p_eu uuid, p_servidor uuid, p_nome text, p_simbolo text, p_cor text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_antes jsonb;
  v_mudou jsonb;
begin
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_servidor') then return null; end if;
  select to_jsonb(s) into v_antes from public.servidores s where id = p_servidor for update;
  update public.servidores set nome = p_nome, simbolo = p_simbolo, cor = p_cor where id = p_servidor;
  v_mudou := public.o_que_mudou(v_antes, jsonb_build_object('nome', p_nome, 'simbolo', p_simbolo, 'cor', p_cor));
  if v_mudou <> '{}' then perform public.registrar(p_servidor, p_eu, 'servidor_mudou', null, jsonb_build_object('mudou', v_mudou)); end if;
  return true;
end $$;

-- Sem a imagem, a de antes sai.
create function public.mudar_imagem_do_servidor(p_eu uuid, p_servidor uuid, p_qual text, p_id uuid, p_imagem text)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_servidor') then return false; end if;
  if p_id is null then
    delete from public.imagens_de_servidor where servidor = p_servidor and qual = p_qual;
  else
    insert into public.imagens_de_servidor (id, servidor, qual, imagem) values (p_id, p_servidor, p_qual, decode(p_imagem, 'base64'))
    on conflict (servidor, qual) do update set id = excluded.id, imagem = excluded.imagem;
  end if;
  perform public.registrar(p_servidor, p_eu, case when p_id is null then 'imagem_tirada' else 'imagem_trocada' end, null,
    jsonb_build_object('qual', p_qual));
  return true;
end $$;

create function public.imagens_do_servidor(p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('icone', max(id::text) filter (where qual = 'icone'), 'banner', max(id::text) filter (where qual = 'banner'))
  from public.imagens_de_servidor where servidor = p_servidor;
$$;

create or replace function public.ver_foto(p_id uuid)
returns text language sql stable set search_path = '' as $$
  select encode(imagem, 'base64') from public.fotos where id = p_id
  union all
  select encode(imagem, 'base64') from public.imagens_de_servidor where id = p_id;
$$;

-- Quem só cria convites vê o sem prazo e os que criou.
create function public.cuida_dos_convites(p_eu uuid, p_servidor uuid)
returns boolean language sql stable set search_path = '' as $$
  select public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_servidor') or public.pode_no_servidor(p_eu, p_servidor, 'expulsar');
$$;

-- Nulo se a pessoa não puder convidar. Com `p_novo`, o convite antigo deixa de valer, e só quem cuida deles o troca.
create or replace function public.ver_convite(p_eu uuid, p_servidor uuid, p_novo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_cuida boolean := public.cuida_dos_convites(p_eu, p_servidor);
begin
  if not v_cuida and not public.pode_no_servidor(p_eu, p_servidor, 'criar_convite') then return null; end if;
  if p_novo is not null then
    if not public.pode_no_servidor(p_eu, p_servidor, 'criar_convite') then return null; end if;
    update public.servidores set convite = p_novo where id = p_servidor and (v_cuida or convite is null);
    if not found then return null; end if;
    perform public.registrar(p_servidor, p_eu, 'convite_criado');
  end if;
  return (select jsonb_build_object('convite', s.convite, 'links', (
      select coalesce(jsonb_agg(jsonb_build_object('codigo', l.codigo, 'venceEm', l.vence_em, 'para', p.nome,
        'de', (select nome from public.pessoas where id = l.de)) order by l.vence_em, l.codigo), '[]')
      from public.links_de_convite l left join public.pessoas p on p.id = l.para
      where l.servidor = s.id and l.vence_em > now() and not l.usado and (v_cuida or l.de = p_eu)))
    from public.servidores s where s.id = p_servidor);
end $$;

create or replace function public.cancelar_convite(p_eu uuid, p_servidor uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not public.cuida_dos_convites(p_eu, p_servidor) then return null; end if;
  update public.servidores set convite = null where id = p_servidor and convite is not null;
  if found then perform public.registrar(p_servidor, p_eu, 'convite_cancelado'); end if;
  return true;
end $$;

create or replace function public.cancelar_link(p_eu uuid, p_servidor uuid, p_codigo text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_cuida boolean := public.cuida_dos_convites(p_eu, p_servidor);
begin
  if not v_cuida and not public.pode_no_servidor(p_eu, p_servidor, 'criar_convite') then return false; end if;
  delete from public.links_de_convite where codigo = p_codigo and servidor = p_servidor and (v_cuida or de = p_eu);
  if found then perform public.registrar(p_servidor, p_eu, 'convite_cancelado'); end if;
  return true;
end $$;

create or replace function public.criar_link(p_eu uuid, p_servidor uuid, p_codigo text, p_horas integer, p_para uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_vence timestamptz := now() + make_interval(hours => p_horas);
begin
  perform from public.servidores where id = p_servidor for update;
  if not public.pode_no_servidor(p_eu, p_servidor, 'criar_convite') then return jsonb_build_object('recusa', 'permissao'); end if;
  if p_para is not null then
    if not public.sao_amigos(p_eu, p_para) then return jsonb_build_object('recusa', 'amigo'); end if;
    if public.papel_no_servidor(p_para, p_servidor) is not null then
      return jsonb_build_object('recusa', 'ja_esta');
    end if;
    if exists (select from public.banidos where servidor = p_servidor and pessoa = p_para) then
      return jsonb_build_object('recusa', 'amigo_banido');
    end if;
  end if;
  -- Quem recebe outro convite fica só com o novo.
  delete from public.links_de_convite where servidor = p_servidor and (vence_em <= now() or para = p_para);
  if (select count(*) from public.links_de_convite where servidor = p_servidor and not usado) >= 50 then
    return jsonb_build_object('recusa', 'muitos_links');
  end if;
  insert into public.links_de_convite (codigo, servidor, para, vence_em, de) values (p_codigo, p_servidor, p_para, v_vence, p_eu);
  perform public.registrar(p_servidor, p_eu, 'convite_criado', p_para, jsonb_build_object('horas', p_horas));
  return jsonb_build_object('codigo', p_codigo, 'venceEm', v_vence);
end $$;

create or replace function public.criar_canal(p_eu uuid, p_servidor uuid, p_tipo text, p_nome text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id bigint;
begin
  perform from public.servidores where id = p_servidor for update;
  if not public.pode_no_servidor(p_eu, p_servidor, 'gerenciar_canais') then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if (select count(*) from public.canais where servidor = p_servidor) >= 30 then
    return jsonb_build_object('recusa', 'muitos_canais');
  end if;
  insert into public.canais (servidor, tipo, nome) values (p_servidor, p_tipo, p_nome) returning id into v_id;
  perform public.registrar(p_servidor, p_eu, 'canal_criado', null, jsonb_build_object('canal', p_nome, 'tipo', p_tipo));
  return jsonb_build_object('id', v_id, 'servidor', p_servidor);
end $$;

-- O que vier nulo fica como está. Devolve o servidor do canal, para avisar quem está nele.
create function public.mudar_canal(p_eu uuid, p_canal bigint, p_nome text, p_topico text, p_lento int)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_antes public.canais;
  v_depois public.canais;
  v_mudou jsonb;
begin
  if not public.pode_no_canal(p_eu, p_canal, 'gerenciar_canais') then return null; end if;
  select * into v_antes from public.canais where id = p_canal for update;
  update public.canais set nome = coalesce(p_nome, nome), topico = coalesce(p_topico, topico), lento = coalesce(p_lento, lento)
  where id = p_canal returning * into v_depois;
  v_mudou := public.o_que_mudou(to_jsonb(v_antes), to_jsonb(v_depois));
  if v_mudou <> '{}' then
    perform public.registrar(v_depois.servidor, p_eu, 'canal_mudou', null, jsonb_build_object('canal', v_depois.nome, 'mudou', v_mudou));
  end if;
  return v_depois.servidor;
end $$;

create or replace function public.renomear_canal(p_eu uuid, p_canal bigint, p_nome text)
returns uuid language sql set search_path = '' as $$
  select public.mudar_canal(p_eu, p_canal, p_nome, null, null);
$$;

create or replace function public.apagar_canal(p_eu uuid, p_canal bigint)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_canal public.canais;
begin
  if not public.pode_no_canal(p_eu, p_canal, 'gerenciar_canais') then return null; end if;
  delete from public.canais where id = p_canal returning * into v_canal;
  if v_canal.id is null then return null; end if;
  perform public.registrar(v_canal.servidor, p_eu, 'canal_apagado', null, jsonb_build_object('canal', v_canal.nome, 'tipo', v_canal.tipo));
  return v_canal.servidor;
end $$;

-- Só o dono passa o servidor adiante, e continua como moderador. Os outros papéis são dos aplicativos até a 0.57.0.
-- `p_do_kymera` diz que foi a administração da plataforma, agindo no lugar do dono.
drop function public.mudar_papel(uuid, uuid, uuid, text);
create function public.mudar_papel(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_papel text, p_do_kymera boolean default false)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_cargo bigint;
begin
  perform from public.servidores where id = p_servidor for update;
  if p_eu = p_pessoa or public.papel_no_servidor(p_eu, p_servidor) is distinct from 'dono'
    or public.papel_no_servidor(p_pessoa, p_servidor) is null then return false; end if;
  if p_papel = 'membro' then
    delete from public.cargos_dos_membros x using public.cargos c
    where c.id = x.cargo and c.padrao = 'moderador' and x.servidor = p_servidor and x.pessoa = p_pessoa returning c.id into v_cargo;
    if v_cargo is not null then
      perform public.registrar(p_servidor, p_eu, 'cargos_do_membro', p_pessoa, jsonb_build_object('ganhou', '[]'::jsonb, 'perdeu',
        (select jsonb_agg(nome) from public.cargos where id = v_cargo)));
      perform public.refazer_acessos(p_servidor);
    end if;
    return true;
  end if;
  v_cargo := public.cargo_de_moderador(p_servidor);
  insert into public.cargos_dos_membros (cargo, servidor, pessoa)
  values (v_cargo, p_servidor, case when p_papel = 'dono' then p_eu else p_pessoa end) on conflict do nothing;
  if p_papel = 'dono' then
    update public.membros set papel = 'membro' where servidor = p_servidor and pessoa = p_eu;
    update public.membros set papel = 'dono', castigo_ate = null where servidor = p_servidor and pessoa = p_pessoa;
    perform public.registrar(p_servidor, case when not p_do_kymera then p_eu end, 'dono_mudou', p_pessoa);
  else
    perform public.registrar(p_servidor, p_eu, 'cargos_do_membro', p_pessoa, jsonb_build_object('perdeu', '[]'::jsonb, 'ganhou',
      (select jsonb_agg(nome) from public.cargos where id = v_cargo)));
  end if;
  return true;
end $$;

-- A própria pessoa sai, e quem pode expulsar tira quem está abaixo. O dono não sai sem passar o servidor adiante.
-- Os aplicativos até a 0.57.0 prometem que expulsar cancela os convites. Nos outros, quem não deve voltar é banido.
drop function public.remover_membro(uuid, uuid, uuid);
create function public.remover_membro(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_convites boolean default true,
  p_motivo text default '', p_do_kymera boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_recusa text;
begin
  perform from public.servidores where id = p_servidor for update;
  if public.papel_no_servidor(p_eu, p_servidor) is null or public.papel_no_servidor(p_pessoa, p_servidor) is null then
    return jsonb_build_object('recusa', 'sumiu');
  end if;
  if public.papel_no_servidor(p_pessoa, p_servidor) = 'dono' then return jsonb_build_object('recusa', 'dono'); end if;
  if p_eu <> p_pessoa then
    v_recusa := public.recusa_sobre(p_eu, p_servidor, p_pessoa, 'expulsar');
    if v_recusa is not null then return jsonb_build_object('recusa', v_recusa); end if;
    if p_convites then
      update public.servidores set convite = null where id = p_servidor;
      delete from public.links_de_convite where servidor = p_servidor;
    end if;
    perform public.registrar(p_servidor, case when not p_do_kymera then p_eu end, 'membro_expulso', p_pessoa, '{}', p_motivo);
  end if;
  delete from public.membros where servidor = p_servidor and pessoa = p_pessoa;
  delete from public.permissoes_de_canal o using public.canais c where c.id = o.canal and c.servidor = p_servidor and o.pessoa = p_pessoa;
  delete from public.leituras l using public.canais c
  where c.id = l.canal and c.servidor = p_servidor and l.pessoa = p_pessoa;
  return public.refazer_acessos(p_servidor);
end $$;

create or replace function public.le_o_canal(p_eu uuid, p_canal bigint)
returns boolean language sql stable set search_path = '' as $$
  select public.pode_no_canal(p_eu, p_canal, 'ver_canais');
$$;

create or replace function public.ler_canal(p_eu uuid, p_canal bigint, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.id)
    from (
      select * from public.mensagens_de_canal
      where canal = p_canal and (p_antes is null or id < p_antes) and id > (select public.le_desde(p_eu, p_canal))
      order by id desc limit 50
    ) m), '[]')) end;
$$;

create or replace function public.buscar_no_canal(p_eu uuid, p_canal bigint, p_busca text)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.id desc)
    from (
      select * from public.mensagens_de_canal
      where canal = p_canal and id > (select public.le_desde(p_eu, p_canal))
        and position(public.sem_acento(p_busca) in public.sem_acento(texto)) > 0
      order by id desc limit 50
    ) m), '[]')) end;
$$;

create or replace function public.ver_fixadas(p_eu uuid, p_canal bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.fixada_em desc, m.id desc)
    from public.mensagens_de_canal m
    where canal = p_canal and fixada_em is not null and id > (select public.le_desde(p_eu, p_canal))), '[]')) end;
$$;

create or replace function public.marcar_canal_lido(p_eu uuid, p_canal bigint, p_ate bigint)
returns void language sql set search_path = '' as $$
  insert into public.leituras (canal, pessoa, lida)
  select c.id, p_eu, m.ate from public.canais c
  cross join lateral (select max(id) as ate from public.mensagens_de_canal where canal = c.id and id <= p_ate) m
  where c.id = p_canal and m.ate is not null and public.le_o_canal(p_eu, c.id)
  on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
$$;

-- Onde a mensagem está, para avisar quem vê o canal. Nulo se a pessoa não puder ler.
create or replace function public.lugar_da_mensagem(p_eu uuid, p_id bigint)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro, 'privado', public.canal_privado(c.id))
  from public.mensagens_de_canal m
  join public.canais c on c.id = m.canal
  join public.servidores s on s.id = c.servidor
  where m.id = p_id and public.le_o_canal(p_eu, c.id) and m.id > public.le_desde(p_eu, c.id);
$$;

create or replace function public.reagir_no_canal(p_eu uuid, p_id bigint, p_emoji text, p_por boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
begin
  if v_lugar is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if p_por and not public.pode_no_canal(p_eu, (v_lugar->>'canal')::bigint, 'reagir') then return jsonb_build_object('recusa', 'permissao'); end if;
  if not public.reagir(p_eu, p_id, null, p_emoji, p_por) then return jsonb_build_object('recusa', 'muitas_reacoes'); end if;
  return v_lugar;
end $$;

-- Até 50 por canal.
create or replace function public.fixar_no_canal(p_eu uuid, p_id bigint, p_fixar boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
  v_canal bigint := (v_lugar->>'canal')::bigint;
  v_de uuid;
begin
  if v_lugar is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not public.pode_no_canal(p_eu, v_canal, 'fixar') then return jsonb_build_object('recusa', 'permissao'); end if;
  if p_fixar and (select count(*) from public.mensagens_de_canal
      where canal = v_canal and fixada_em is not null and id <> p_id) >= 50 then
    return jsonb_build_object('recusa', 'muitas_fixadas');
  end if;
  update public.mensagens_de_canal set fixada_em = case when p_fixar then now() end
  where id = p_id and (fixada_em is null) = p_fixar returning de into v_de;
  if found then
    perform public.registrar((v_lugar->>'servidor')::uuid, p_eu, case when p_fixar then 'mensagem_fixada' else 'mensagem_solta' end, v_de,
      jsonb_build_object('canal', (select nome from public.canais where id = v_canal)));
  end if;
  return v_lugar;
end $$;

-- Quem escreveu apaga, e quem gerencia as mensagens apaga qualquer uma. O registro diz de quem era, nunca o texto.
create or replace function public.apagar_do_canal(p_eu uuid, p_id bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
  v_de uuid;
begin
  if v_lugar is null then return null; end if;
  delete from public.mensagens_de_canal
  where id = p_id and (de = p_eu or public.pode_no_canal(p_eu, canal, 'gerenciar_mensagens')) returning de into v_de;
  if v_de is null then return null; end if;
  if v_de <> p_eu then
    perform public.registrar((v_lugar->>'servidor')::uuid, p_eu, 'mensagem_apagada', v_de,
      jsonb_build_object('canal', (select nome from public.canais where id = (v_lugar->>'canal')::bigint)));
  end if;
  return v_lugar;
end $$;

-- Com um apelido no lugar do nome, o selo não aparece: ele confirma só o nome da conta.
create function public.cara_no_servidor(p public.pessoas, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'nome', coalesce(a.apelido, p.nome), 'avatar', p.avatar,
    'verificacao', case when a.apelido is null then public.selo_da_pessoa(p) end)
  from (select 1) um left join public.membros a on a.servidor = p_servidor and a.pessoa = p.id;
$$;

create or replace function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', public.cara_no_servidor(p, c.servidor),
    'reacoes', public.ver_reacoes(p_eu, m.id, null)) || public.ver_anexos(m.imagens, m.gif, m.id, null)
    || case when public.bloqueou(p_eu, m.de) then '{"bloqueada": true}'::jsonb else '{}' end
  from public.pessoas p join public.canais c on c.id = m.canal where p.id = m.de;
$$;

create or replace function public.ver_sala(p_sala text)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'quando', public.entrada_na_voz(clock_timestamp()),
    'pessoas', coalesce(jsonb_agg(public.cara_no_servidor(p, c.servidor) || jsonb_build_object(
      'entrou', public.entrada_na_voz(v.entrou_em), 'mudo', v.mudo, 'surdo', v.surdo, 'tela', v.tela, 'camera', v.camera)
      order by v.entrou_em, p.id), '[]'))
  from public.na_voz v join public.pessoas p on p.id = v.pessoa left join public.canais c on c.id = v.canal
  where v.sala = p_sala;
$$;

create or replace function public.ouvintes_da_sala(p_sala text)
returns jsonb language sql stable set search_path = '' as $$
  select case when p_sala like 'canal %' then (
    select jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro, 'privado', public.canal_privado(c.id))
    from public.canais c join public.servidores s on s.id = c.servidor
    where c.id = split_part(p_sala, ' ', 2)::bigint)
  else jsonb_build_object('amigos', to_jsonb(string_to_array(p_sala, ' '))) end;
$$;

-- `cargos` e `permissoes` faltam nos servidores mais antigos do Kymera. Só vêm os canais que a pessoa vê.
create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.selo_do_servidor(s) is not distinct from 'oficial', 'selo', public.selo_do_servidor(s),
    'papel', public.papel_para_a_tela(p_eu, s.id), 'giro', s.giro,
    'permissoes', public.permissoes_no_servidor(p_eu, s.id), 'altura', public.altura_no_servidor(p_eu, s.id),
    'castigoAte', case when m.castigo_ate > now() and m.papel <> 'dono' then m.castigo_ate end,
    'canais', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'novas', n.novas,
        'silenciado', coalesce(l.silenciado, false), 'topico', c.topico, 'lento', c.lento,
        'permissoes', c.minhas, 'privado', public.canal_privado(c.id),
        'ultima', coalesce((select max(id) from public.mensagens_de_canal where canal = c.id), 0))
        || case when c.tipo = 'voz' then public.ver_sala('canal ' || c.id) else '{}' end order by c.id), '[]')
      from (select x.*, public.permissoes_no_canal(p_eu, x.id) as minhas from public.canais x where x.servidor = s.id) c
      left join public.leituras l on l.canal = c.id and l.pessoa = p_eu
      cross join lateral (
        select count(*) as novas from (
          select from public.mensagens_de_canal
          where canal = c.id and id > greatest(m.desde, coalesce(l.lida, 0)) and de <> p_eu
            and de not in (select para from public.bloqueios where de = p_eu) limit 100) x) n
      where c.minhas & public.permissoes('ver_canais') <> 0)
  ) || public.imagens_do_servidor(s.id) order by m.entrou_em, s.id), '[]')
  from public.membros m join public.servidores s on s.id = m.servidor
  where m.pessoa = p_eu;
$$;

create or replace function public.listar_membros(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(public.cara_no_servidor(p, p_servidor) || jsonb_build_object(
      'papel', public.papel_para_a_tela(p.id, p_servidor), 'apelido', m.apelido, 'conta', p.nome, 'cargos', g.ids, 'entrouEm', m.entrou_em,
      'castigoAte', case when m.castigo_ate > now() and (v.castiga or p.id = p_eu) then m.castigo_ate end,
      'estado', case when s.no_celular then 'online' when s.presente then p.estado else 'offline' end,
      'jogo', case
        when s.presente and p.jogo is not null then jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam)
        when s.no_celular then jsonb_build_object('nome', p.celular_jogo, 'appId', null, 'noCelular', true) end
    ) || case when b.meu then '{"bloqueada": true}'::jsonb else '{}' end
    order by m.papel = 'dono' desc, g.maior desc, lower(coalesce(m.apelido, p.nome)), p.id)
    from public.membros m
    join public.pessoas p on p.id = m.pessoa
    cross join (select public.pode_no_servidor(p_eu, p_servidor, 'castigar') as castiga) v
    cross join lateral (
      select coalesce(jsonb_agg(c.id order by c.posicao desc), '[]') as ids, coalesce(max(c.posicao), 0) as maior
      from public.cargos_dos_membros x join public.cargos c on c.id = x.cargo
      where x.servidor = p_servidor and x.pessoa = p.id) g
    cross join lateral (select public.bloqueou(p_eu, p.id) as meu, public.bloqueou(p.id, p_eu) as dela) b
    cross join lateral (select
      not b.meu and not b.dela and coalesce(p.visto_em > now() - interval '7 minutes', false) as presente,
      not b.meu and not b.dela and coalesce(p.celular_em > now() - interval '7 minutes', false) as no_celular) s
    where m.servidor = p_servidor) end;
$$;

create or replace function public.pode_ver_partida(p_eu uuid, p public.partidas)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.participantes where partida = p.codigo and pessoa = p_eu)
    or case when p.canal is null then coalesce(public.papel_no_servidor(p_eu, p.servidor) is not null, false)
      else public.le_o_canal(p_eu, p.canal) end;
$$;

-- O servidor continua quando o dono apaga a conta: passa para quem tem o cargo mais alto e, entre iguais, está há mais tempo.
-- Vazio, ele some.
create or replace function public.suceder_dono() returns trigger language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_novo uuid;
begin
  for v_servidor in select servidor from public.membros where pessoa = old.id and papel = 'dono' loop
    select pessoa into v_novo from public.membros where servidor = v_servidor and pessoa <> old.id
    order by public.altura_no_servidor(pessoa, servidor) desc, entrou_em, pessoa limit 1;
    if v_novo is null then
      delete from public.servidores where id = v_servidor;
    else
      delete from public.membros where servidor = v_servidor and pessoa = old.id;
      update public.membros set papel = 'dono', castigo_ate = null where servidor = v_servidor and pessoa = v_novo;
    end if;
  end loop;
  return old;
end $$;

-- Ao juntar contas, os cargos somam, e o castigo e o banimento de uma passam a valer para a que fica.
create or replace function public.juntar_servidores() returns trigger language plpgsql set search_path = '' as $$
declare
  v record;
  v_cargos bigint[];
begin
  for v in select * from public.membros where pessoa = old.pessoa loop
    select array_agg(cargo) into v_cargos from public.cargos_dos_membros where servidor = v.servidor and pessoa = old.pessoa;
    delete from public.membros where servidor = v.servidor and pessoa = old.pessoa;
    insert into public.membros (servidor, pessoa, papel, desde, entrou_em, apelido, castigo_ate)
    values (v.servidor, new.pessoa, v.papel, v.desde, v.entrou_em, v.apelido, v.castigo_ate)
    -- Vale o papel mais alto dos dois.
    on conflict (servidor, pessoa) do update set
      papel = case when 'dono' in (membros.papel, excluded.papel) then 'dono' else 'membro' end,
      desde = least(membros.desde, excluded.desde),
      entrou_em = least(membros.entrou_em, excluded.entrou_em),
      apelido = coalesce(membros.apelido, excluded.apelido),
      castigo_ate = greatest(membros.castigo_ate, excluded.castigo_ate);
    insert into public.cargos_dos_membros (cargo, servidor, pessoa) select id, v.servidor, new.pessoa from unnest(v_cargos) id
    on conflict do nothing;
  end loop;
  insert into public.permissoes_de_canal (canal, pessoa, permite, nega)
  select canal, new.pessoa, permite, nega from public.permissoes_de_canal where pessoa = old.pessoa
  on conflict (canal, cargo, pessoa) do nothing;
  delete from public.permissoes_de_canal where pessoa = old.pessoa;
  insert into public.banidos (servidor, pessoa, por, motivo, em)
  select servidor, new.pessoa, por, motivo, em from public.banidos b
  where pessoa = old.pessoa and public.papel_no_servidor(new.pessoa, b.servidor) is null
  on conflict do nothing;
  update public.registro set quem = new.pessoa where quem = old.pessoa;
  update public.registro set pessoa = new.pessoa where pessoa = old.pessoa;
  update public.links_de_convite set de = new.pessoa where de = old.pessoa;
  update public.mensagens_de_canal set de = new.pessoa where de = old.pessoa;
  insert into public.leituras (canal, pessoa, lida, silenciado)
  select canal, new.pessoa, lida, silenciado from public.leituras where pessoa = old.pessoa
  on conflict (canal, pessoa) do update set
    lida = greatest(leituras.lida, excluded.lida),
    silenciado = leituras.silenciado or excluded.silenciado;
  delete from public.leituras where pessoa = old.pessoa;
  return null;
end $$;

create or replace function public.aceitar_convite(p_eu uuid, p_convite text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor public.servidores;
begin
  perform from public.pessoas where id = p_eu for update;
  -- A trava também impede que duas pessoas ocupem a última vaga.
  select s.* into v_servidor from public.servidores s
  where s.id = (select a.servidor from public.achar_convite(p_eu, p_convite) a) for update;
  -- Enquanto a trava não vinha, alguém pode ter cancelado o convite.
  if not exists (select from public.achar_convite(p_eu, p_convite) a where a.servidor = v_servidor.id) then
    return jsonb_build_object('recusa', 'convite');
  end if;
  if public.papel_no_servidor(p_eu, v_servidor.id) is not null then
    return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
  end if;
  if exists (select from public.banidos where servidor = v_servidor.id and pessoa = p_eu) then
    return jsonb_build_object('recusa', 'banido');
  end if;
  if (select count(*) from public.membros where pessoa = p_eu) >= 50 then
    return jsonb_build_object('recusa', 'muitos_servidores');
  end if;
  if (select count(*) from public.membros where servidor = v_servidor.id) >= 250 then
    return jsonb_build_object('recusa', 'lotado');
  end if;
  insert into public.membros (servidor, pessoa, desde) values (v_servidor.id, p_eu, coalesce((
    select max(m.id) from public.mensagens_de_canal m join public.canais c on c.id = m.canal
    where c.servidor = v_servidor.id), 0));
  update public.links_de_convite set usado = true where servidor = v_servidor.id and para = p_eu;
  return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
end $$;

create or replace function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid, p_imagens uuid[] DEFAULT '{}'::uuid[], p_gif jsonb DEFAULT NULL::jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
  v_onde bigint;
  v_posso bigint := public.permissoes_no_canal(p_eu, p_canal);
  v_lento int;
begin
  -- A trava faz os números das mensagens do canal aparecerem em ordem para quem lê.
  select servidor into v_servidor from public.canais
  where id = p_canal and public.le_o_canal(p_eu, id) for update;
  if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
  select id, canal into v_id, v_onde from public.mensagens_de_canal where de = p_eu and chave = p_chave;
  if v_id is null then
    if v_posso & public.permissoes('enviar') = 0 then
      return jsonb_build_object('recusa', case when exists (select from public.membros
        where servidor = v_servidor and pessoa = p_eu and castigo_ate > now()) then 'castigo' else 'nao_envia' end);
    end if;
    if (cardinality(p_imagens) > 0 or p_gif is not null) and v_posso & public.permissoes('anexar') = 0 then
      return jsonb_build_object('recusa', 'nao_anexa');
    end if;
    select lento into v_lento from public.canais where id = p_canal;
    if v_lento > 0 and v_posso & public.permissoes('sem_modo_lento') = 0 and exists (select from public.mensagens_de_canal
        where canal = p_canal and de = p_eu and enviada_em > now() - make_interval(secs => v_lento)) then
      return jsonb_build_object('recusa', 'lento');
    end if;
    if (select count(*) from public.mensagens_de_canal
        where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
      return jsonb_build_object('recusa', 'limite');
    end if;
    if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
    insert into public.mensagens_de_canal (canal, de, texto, chave, imagens, gif)
    values (p_canal, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif)
    on conflict (de, chave) do nothing
    returning id into v_id;
    if v_id is null then
      -- Chegou ao mesmo tempo por outro caminho. As imagens ficam com a mensagem que entrou primeiro.
      select id, canal into v_id, v_onde from public.mensagens_de_canal where de = p_eu and chave = p_chave;
    else
      v_onde := p_canal;
      update public.imagens set de_canal = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
      insert into public.leituras (canal, pessoa, lida) values (p_canal, p_eu, v_id)
      on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
    end if;
  end if;
  -- A mesma chave em outro canal não é a mesma mensagem.
  if v_onde is distinct from p_canal then return jsonb_build_object('recusa', 'canal'); end if;
  return jsonb_build_object('id', v_id, 'servidor', v_servidor, 'privado', public.canal_privado(p_canal),
    'giro', (select giro from public.servidores where id = v_servidor));
end $$;

create or replace function public.entrar_na_voz(p_eu uuid, p_canal bigint, p_amigo uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean, p_camera boolean DEFAULT NULL::boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_sala text;
  v_antes text;
begin
  if p_canal is not null then
    if not exists (select from public.canais c where c.id = p_canal and c.tipo = 'voz'
      and public.le_o_canal(p_eu, c.id)) then
      return jsonb_build_object('recusa', 'canal');
    end if;
    if not public.pode_no_canal(p_eu, p_canal, 'conectar') then return jsonb_build_object('recusa', 'permissao'); end if;
    v_sala := 'canal ' || p_canal;
  else
    if not public.sao_amigos(p_eu, p_amigo) then return jsonb_build_object('recusa', 'amigo'); end if;
    v_sala := public.sala_de_amigos(p_eu, p_amigo);
  end if;
  -- Duas entradas ao mesmo tempo não passam do limite.
  perform pg_advisory_xact_lock(hashtextextended(v_sala, 0));
  delete from public.na_voz where sala = v_sala and visto_em < now() - interval '150 seconds';
  if (select count(*) from public.na_voz where sala = v_sala and pessoa <> p_eu) >= 8 then
    return jsonb_build_object('recusa', 'lotada');
  end if;
  delete from public.na_voz where pessoa = p_eu returning sala into v_antes;
  insert into public.na_voz (pessoa, canal, amigo, sala, bilhete, mudo, surdo, camera, entrou_em)
  values (p_eu, p_canal, p_amigo, v_sala, p_bilhete, p_mudo, p_surdo, p_camera, clock_timestamp());
  return jsonb_build_object('sala', v_sala, 'antes', case when v_antes <> v_sala then v_antes end);
end $$;

create or replace function public.denunciar(p_eu uuid, p_tipo text, p_alvo text, p_motivo text, p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_acusada uuid;
  v_copia jsonb;
begin
  if p_tipo = 'conversa' then
    select m.de, jsonb_build_object('texto', m.texto, 'gif', m.gif, 'imagens', m.imagens, 'em', m.enviada_em)
    into v_acusada, v_copia
    from public.mensagens m join public.conversas c on c.id = m.conversa
    where m.id = p_alvo::bigint and p_eu in (c.a, c.b);
  elsif p_tipo = 'canal' then
    select m.de, jsonb_build_object('texto', m.texto, 'gif', m.gif, 'imagens', m.imagens, 'em', m.enviada_em,
      'canal', c.nome, 'servidor', s.nome)
    into v_acusada, v_copia
    from public.mensagens_de_canal m join public.canais c on c.id = m.canal join public.servidores s on s.id = c.servidor
    where m.id = p_alvo::bigint and public.lugar_da_mensagem(p_eu, m.id) is not null;
  elsif p_tipo = 'analise' then
    select pessoa, jsonb_build_object('texto', texto, 'jogo', jogo::text, 'recomenda', recomenda, 'em', coalesce(mudou_em, criada_em))
    into v_acusada, v_copia from public.analises where id = p_alvo::bigint;
  elsif p_tipo = 'backlog' then
    -- Só quem consegue ler o registro.
    select r.pessoa, jsonb_build_object('texto', r.texto, 'registro', r.jogo, 'em', r.criado_em)
    into v_acusada, v_copia from public.backlog r
    where r.id = p_alvo::bigint and (r.pessoa = p_eu or public.le_o_backlog(p_eu, r.pessoa));
  elsif p_tipo = 'pessoa' then
    -- A descrição e as redes só vão se quem denuncia as vê.
    select p.id, jsonb_build_object('texto', case when public.sao_amigos(p_eu, p.id) then p.descricao else '' end,
      'redes', case when p.redes_para = 'todos' or (p.redes_para = 'amigos' and public.sao_amigos(p_eu, p.id)) then p.redes else '{}' end,
      -- O Postgres quebra o base64 em linhas.
      'foto', (select replace(encode(imagem, 'base64'), chr(10), '') from public.fotos where pessoa = p.id))
    into v_acusada, v_copia from public.pessoas p where p.id = p_alvo::uuid;
  else
    select m.pessoa, jsonb_build_object('servidor', s.nome, 'simbolo', s.simbolo, 'cor', s.cor,
      'foto', (select replace(encode(imagem, 'base64'), chr(10), '') from public.imagens_de_servidor where servidor = s.id and qual = 'icone'),
      'banner', (select replace(encode(imagem, 'base64'), chr(10), '') from public.imagens_de_servidor where servidor = s.id and qual = 'banner'))
    into v_acusada, v_copia
    from public.servidores s join public.membros m on m.servidor = s.id and m.papel = 'dono'
    where s.id = p_alvo::uuid and public.papel_no_servidor(p_eu, s.id) is not null;
  end if;
  if v_acusada is null then return jsonb_build_object('recusa', 'sumiu'); end if;
  if v_acusada = p_eu then return jsonb_build_object('recusa', 'propria'); end if;

  -- Dois pedidos ao mesmo tempo não passam do limite nem viram duas denúncias.
  perform from public.pessoas where id = p_eu for no key update;
  select id into v_id from public.denuncias where de = p_eu and tipo = p_tipo and alvo = lower(p_alvo) and aberta;
  if v_id is not null then return jsonb_build_object('id', v_id, 'imagens', '[]'::jsonb); end if;
  if (select count(*) from public.denuncias where de = p_eu and criada_em > now() - interval '1 day') >= 20 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.denuncias (de, acusada, tipo, alvo, motivo, texto, copia)
  values (p_eu, v_acusada, p_tipo, lower(p_alvo), p_motivo, p_texto,
    v_copia || jsonb_build_object('nome', (select nome from public.pessoas where id = v_acusada)))
  returning id into v_id;
  -- O plano grátis guarda 1 GB. Com 200 MB de cópias, as novas denúncias vão sem as imagens, e a administração vê isso.
  if p_tipo in ('conversa', 'canal') and (select coalesce(sum(bytes), 0) from public.imagens_denunciadas) < 200 * 1024 * 1024 then
    insert into public.imagens_denunciadas (denuncia, imagem, ordem, largura, altura, bytes)
    select v_id, id, ordem, largura, altura, bytes from public.imagens
    where (p_tipo = 'canal' and de_canal = p_alvo::bigint) or (p_tipo = 'conversa' and de_conversa = p_alvo::bigint);
  end if;
  return jsonb_build_object('id', v_id, 'imagens', (
    select coalesce(jsonb_agg(imagem), '[]') from public.imagens_denunciadas where denuncia = v_id));
end $$;

create or replace function public.criar_partida(p_eu uuid, p_codigo text, p_nome text, p_jogo text, p_jogo_steam text, p_quando timestamp with time zone, p_vagas integer, p_canal bigint, p_voz bigint, p_lembrar boolean, p_convidados uuid[], p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_envio jsonb;
  v_no_canal jsonb;
  v_amigo uuid;
  v_recusa text;
begin
  -- Dois pedidos ao mesmo tempo não passam do limite.
  perform from public.pessoas where id = p_eu for update;
  if p_quando < now() - interval '1 hour' or p_quando > now() + interval '90 days' then
    return jsonb_build_object('recusa', 'quando');
  end if;
  if (select count(*) from public.partidas where dono = p_eu and quando > now()) >= 20 then
    return jsonb_build_object('recusa', 'muitas_partidas');
  end if;
  if p_canal is not null then
    select servidor into v_servidor from public.canais
    where id = p_canal and tipo = 'texto' and public.le_o_canal(p_eu, id);
    if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
    if not public.pode_no_canal(p_eu, p_canal, 'criar_eventos') then return jsonb_build_object('recusa', 'permissao'); end if;
  end if;
  if p_voz is not null and not exists (
    select from public.canais where id = p_voz and tipo = 'voz' and servidor = v_servidor and public.le_o_canal(p_eu, id)
  ) then return jsonb_build_object('recusa', 'voz'); end if;

  begin
    insert into public.partidas (codigo, dono, nome, jogo, jogo_steam, quando, vagas, servidor, canal, voz, lembrar)
    values (p_codigo, p_eu, p_nome, p_jogo, p_jogo_steam, p_quando, p_vagas, v_servidor, p_canal, p_voz, p_lembrar);
    insert into public.participantes (partida, pessoa, entrou_em) values (p_codigo, p_eu, now());
    if p_canal is not null then
      v_no_canal := public.enviar_no_canal(p_eu, p_canal, p_texto, gen_random_uuid());
      v_recusa := v_no_canal ->> 'recusa';
      if v_recusa is not null then raise exception using errcode = 'KY001'; end if;
    end if;
    -- Sempre na mesma ordem, para dois convites cruzados não travarem um ao outro.
    for v_amigo in select distinct id from unnest(p_convidados) id order by id loop
      v_envio := public.enviar_mensagem(p_eu, v_amigo, p_texto, gen_random_uuid());
      v_recusa := v_envio ->> 'recusa';
      if v_recusa is not null then raise exception using errcode = 'KY001'; end if;
      insert into public.participantes (partida, pessoa) values (p_codigo, v_amigo);
    end loop;
  exception when sqlstate 'KY001' then
    return jsonb_build_object('recusa', v_recusa);
  end;
  return jsonb_build_object('mensagem', v_no_canal -> 'id', 'privado', v_no_canal -> 'privado');
end $$;

create or replace function public.descrever_partida(p_eu uuid, p public.partidas)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'codigo', p.codigo, 'nome', p.nome, 'jogo', jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam),
    'quando', p.quando, 'vagas', p.vagas, 'lembrar', p.lembrar, 'servidor', p.servidor, 'minha', p.dono = p_eu,
    'dono', (select nome from public.pessoas where id = p.dono),
    'vai', exists (select from public.participantes where partida = p.codigo and pessoa = p_eu and entrou_em is not null),
    'voz', (select jsonb_build_object('canal', c.id, 'nome', c.nome) from public.canais c
      where c.id = p.voz and public.le_o_canal(p_eu, c.id)),
    'pessoas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nome', q.nome, 'avatar', q.avatar, 'verificacao', public.selo_da_pessoa(q))
        order by t.entrou_em, q.id), '[]')
      from public.participantes t join public.pessoas q on q.id = t.pessoa
      where t.partida = p.codigo and t.entrou_em is not null));
$$;

create or replace function public.listar_partidas(p_eu uuid)
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.partidas where quando < now() - interval '7 days';
  return (
    select coalesce(jsonb_agg(public.descrever_partida(p_eu, p) order by p.quando, p.codigo), '[]')
    from public.partidas p
    where p.quando > now() - interval '6 hours' and p.codigo in (
      select partida from public.participantes where pessoa = p_eu
      union
      select q.codigo from public.partidas q join public.membros m on m.servidor = q.servidor
      where m.pessoa = p_eu and public.pode_ver_partida(p_eu, q)));
end $$;

create or replace function public.admin_denuncia(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select public.mostrar_denuncia(d) || jsonb_build_object('foto', d.copia->'foto', 'banner', d.copia->'banner', 'imagens', (
    select coalesce(jsonb_agg(jsonb_build_object('id', imagem, 'largura', largura, 'altura', altura, 'copiada', copiada) order by ordem), '[]')
    from public.imagens_denunciadas where denuncia = d.id))
  from public.denuncias d where d.id = p_id;
$$;

create or replace function public.espiar_convite(p_eu uuid, p_convite text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.selo_do_servidor(s) is not distinct from 'oficial', 'selo', public.selo_do_servidor(s),
    'venceEm', a.vence_em,
    'pessoas', (select count(*) from public.membros where servidor = s.id),
    'dentro', public.papel_no_servidor(p_eu, s.id) is not null) || public.imagens_do_servidor(s.id)
  from public.achar_convite(p_eu, p_convite) a join public.servidores s on s.id = a.servidor;
$$;

create or replace function public.mostrar_denuncia(d public.denuncias)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'tipo', d.tipo, 'motivo', d.motivo, 'texto', d.texto, 'criadaEm', d.criada_em, 'aberta', d.aberta,
    'copia', d.copia - 'foto' - 'banner', 'decisao', d.decisao, 'explicacao', d.explicacao, 'dias', d.dias, 'laudo', d.laudo, 'decididaEm', d.decidida_em,
    'contestacao', d.contestacao, 'contestadaPor', d.contestada_por,
    'de', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p))
      from public.pessoas p where p.id = d.de),
    'acusada', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p),
      'suspensa', public.esta_suspensa(p), 'suspensaAte', case when public.esta_suspensa(p) then p.suspensa_ate end)
      from public.pessoas p where p.id = d.acusada),
    -- Ajuda a ver quem repete, e quantas pessoas reclamaram da mesma coisa.
    'mesmoAlvo', (select count(*) from public.denuncias where tipo = d.tipo and alvo = d.alvo and id <> d.id),
    'jaPunida', (select count(distinct (tipo, alvo)) from public.denuncias
      where acusada = d.acusada and decisao <> 'manter' and (tipo, alvo) <> (d.tipo, d.alvo)));
$$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.permissoes(text[]),
  public.todas_as_permissoes(),
  public.permissoes_dos_canais(),
  public.cargo_de_moderador(uuid),
  public.permissoes_no_servidor(uuid, uuid),
  public.permissoes_no_canal(uuid, bigint),
  public.pode_no_servidor(uuid, uuid, text),
  public.pode_no_canal(uuid, bigint, text),
  public.altura_no_servidor(uuid, uuid),
  public.papel_para_a_tela(uuid, uuid),
  public.canal_privado(bigint),
  public.le_desde(uuid, bigint),
  public.registrar(uuid, uuid, text, uuid, jsonb, text),
  public.o_que_mudou(jsonb, jsonb),
  public.refazer_acessos(uuid),
  public.listar_cargos(uuid, uuid),
  public.criar_cargo(uuid, uuid, text),
  public.cargo_que_mexo(uuid, uuid, bigint),
  public.mudar_cargo(uuid, uuid, bigint, text, text, bigint, boolean),
  public.apagar_cargo(uuid, uuid, bigint),
  public.ordenar_cargos(uuid, uuid, bigint[]),
  public.dar_cargos(uuid, uuid, uuid, bigint[]),
  public.ver_permissoes_do_canal(uuid, bigint),
  public.mudar_permissoes_do_canal(uuid, bigint, bigint, uuid, bigint, bigint),
  public.recusa_sobre(uuid, uuid, uuid, text),
  public.banir_membro(uuid, uuid, uuid, text, int),
  public.desbanir(uuid, uuid, uuid),
  public.listar_banidos(uuid, uuid),
  public.castigar(uuid, uuid, uuid, int, text),
  public.mudar_apelido(uuid, uuid, uuid, text),
  public.ver_registro(uuid, uuid, bigint, uuid, text),
  public.mudar_imagem_do_servidor(uuid, uuid, text, uuid, text),
  public.imagens_do_servidor(uuid),
  public.cuida_dos_convites(uuid, uuid),
  public.mudar_canal(uuid, bigint, text, text, int),
  public.mudar_papel(uuid, uuid, uuid, text, boolean),
  public.remover_membro(uuid, uuid, uuid, boolean, text, boolean),
  public.cara_no_servidor(public.pessoas, uuid)
from public, anon, authenticated;
