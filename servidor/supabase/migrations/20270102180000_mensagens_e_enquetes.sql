-- Editar e responder mensagens, mencionar pessoas, cargos e todos, apagar várias de uma vez e fazer enquetes.

-- ---------- Permissões novas ----------

create or replace function public.permissoes(variadic p_nomes text[])
returns bigint language sql immutable set search_path = '' as $$
  select bit_or(1::bigint << (array_position(array[
    'administrador', 'ver_canais', 'gerenciar_canais', 'gerenciar_cargos', 'ver_registro', 'gerenciar_servidor',
    'criar_convite', 'mudar_apelido', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar', 'enviar', 'anexar', 'reagir',
    'gerenciar_mensagens', 'fixar', 'historico', 'sem_modo_lento', 'conectar', 'criar_eventos',
    'mencionar_todos', 'criar_enquetes'], nome) - 1))
  from unnest(p_nomes) nome;
$$;

create or replace function public.todas_as_permissoes()
returns bigint language sql immutable set search_path = '' as $$ select (1::bigint << 23) - 1 $$;

create or replace function public.permissoes_dos_canais()
returns bigint language sql immutable set search_path = '' as $$
  select public.permissoes('ver_canais', 'gerenciar_canais', 'enviar', 'anexar', 'reagir', 'gerenciar_mensagens', 'fixar',
    'historico', 'sem_modo_lento', 'conectar', 'criar_eventos', 'mencionar_todos', 'criar_enquetes');
$$;

-- Quem já podia escrever também faz enquetes. Chamar todos de uma vez, nos servidores que já existem, só para quem o dono escolher.
update public.cargos set permissoes = permissoes | public.permissoes('criar_enquetes') where padrao = 'todos';
-- Qualquer pessoa pode chamar este cargo em uma mensagem.
alter table public.cargos add mencionavel boolean not null default false;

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
    'criar_convite', 'mudar_apelido', 'enviar', 'anexar', 'reagir', 'historico', 'conectar', 'criar_eventos',
    'mencionar_todos', 'criar_enquetes'), 'todos');
  insert into public.canais (servidor, tipo, nome) values (v_id, 'texto', 'geral'), (v_id, 'voz', 'Sala da galera');
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.listar_cargos(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'cor', c.cor, 'posicao', c.posicao,
      'permissoes', c.permissoes, 'separado', c.separado, 'mencionavel', c.mencionavel, 'todos', c.posicao = 0) order by c.posicao desc)
    from public.cargos c where c.servidor = p_servidor) end;
$$;

-- Sem `p_mencionavel`, que os aplicativos até a 0.58.0 não mandam, o cargo fica como estava.
drop function public.mudar_cargo(uuid, uuid, bigint, text, text, bigint, boolean);

create function public.mudar_cargo(p_eu uuid, p_servidor uuid, p_cargo bigint, p_nome text, p_cor text, p_permissoes bigint,
  p_separado boolean, p_mencionavel boolean default null)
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
    separado = posicao > 0 and p_separado,
    mencionavel = posicao > 0 and coalesce(p_mencionavel, mencionavel)
  where id = p_cargo returning * into v_depois;
  v_mudou := public.o_que_mudou(to_jsonb(v_antes), to_jsonb(v_depois));
  if v_mudou <> '{}' then
    perform public.registrar(p_servidor, p_eu, 'cargo_mudou', null, jsonb_build_object('cargo', v_depois.nome, 'mudou', v_mudou));
  end if;
  return public.refazer_acessos(p_servidor);
end $$;

-- ---------- Tabelas ----------

-- O que cada pessoa silenciou no servidor, como no Discord: @everyone e @here, e as menções aos cargos dela.
alter table public.membros add sem_todos boolean not null default false, add sem_cargos boolean not null default false;

alter table public.mensagens
  add editada_em timestamptz,
  -- A mensagem respondida. Sem chave estrangeira: se ela sumir, a resposta continua, e a tela diz que a original foi apagada.
  add resposta bigint;
alter table public.mensagens_de_canal
  add editada_em timestamptz,
  add resposta bigint,
  -- O @everyone ou o @here, quando quem escreveu podia usar.
  add a_todos text check (a_todos in ('todos', 'online'));

-- Cada pessoa que uma mensagem chamou, pelo nome, pelo cargo, por @everyone, por @here ou por uma resposta.
-- Uma menção que a pessoa silenciou no servidor não entra aqui.
-- No texto, uma pessoa é <@id> e um cargo é <@&id>, como no Discord.
create table public.mencoes (
  mensagem bigint not null references public.mensagens_de_canal on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  primary key (pessoa, mensagem)
);
create index mencoes_mensagem on public.mencoes (mensagem);

-- A pergunta é o texto da mensagem, para a busca e os aplicativos mais antigos.
create table public.enquetes (
  mensagem bigint primary key references public.mensagens_de_canal on delete cascade,
  -- Uma lista de { texto, emoji }. O voto guarda a posição, a partir de zero.
  opcoes jsonb not null check (jsonb_typeof(opcoes) = 'array' and jsonb_array_length(opcoes) between 2 and 10),
  varias boolean not null,
  acaba_em timestamptz not null
);
create table public.votos (
  mensagem bigint not null references public.enquetes on delete cascade,
  opcao smallint not null check (opcao between 0 and 9),
  pessoa uuid not null references public.pessoas on delete cascade,
  em timestamptz not null default now(),
  primary key (mensagem, pessoa, opcao)
);
create index votos_pessoa on public.votos (pessoa);

alter table public.mencoes enable row level security;
alter table public.enquetes enable row level security;
alter table public.votos enable row level security;
revoke all on public.mencoes, public.enquetes, public.votos from public, anon, authenticated;

-- ---------- Ler ----------

-- Os ids das pessoas e dos cargos que o texto cita.
create function public.pessoas_no_texto(p_texto text)
returns text[] language sql immutable set search_path = '' as $$
  select array(select distinct r[1] from regexp_matches(p_texto, '<@([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})>', 'g') r);
$$;
create function public.cargos_no_texto(p_texto text)
returns text[] language sql immutable set search_path = '' as $$
  select array(select distinct r[1] from regexp_matches(p_texto, '<@&([0-9]{1,16})>', 'g') r);
$$;

-- Os nomes de quem o texto cita. Quem não está no servidor fica de fora.
create function public.citados(p_servidor uuid, p_texto text)
returns jsonb language sql stable set search_path = '' as $$
  select case when position('<@' in p_texto) = 0 then '{}'::jsonb else jsonb_build_object('citados', jsonb_build_object(
    'pessoas', (select coalesce(jsonb_object_agg(p.id, coalesce(m.apelido, p.nome)), '{}')
      from public.membros m join public.pessoas p on p.id = m.pessoa
      where m.servidor = p_servidor and m.pessoa::text = any (public.pessoas_no_texto(p_texto))),
    'cargos', (select coalesce(jsonb_object_agg(c.id, jsonb_build_object('nome', c.nome, 'cor', c.cor)), '{}')
      from public.cargos c where c.servidor = p_servidor and c.posicao > 0 and c.id::text = any (public.cargos_no_texto(p_texto))))) end;
$$;

-- O texto com os nomes no lugar dos ids, para onde só cabe texto: as notificações e as denúncias.
create function public.texto_corrido(p_servidor uuid, p_texto text)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_citados jsonb := public.citados(p_servidor, p_texto) -> 'citados';
  v_id text;
begin
  for v_id in select unnest(public.pessoas_no_texto(p_texto)) loop
    p_texto := replace(p_texto, '<@' || v_id || '>', '@' || coalesce(v_citados -> 'pessoas' ->> v_id, '?'));
  end loop;
  for v_id in select unnest(public.cargos_no_texto(p_texto)) loop
    p_texto := replace(p_texto, '<@&' || v_id || '>', '@' || coalesce(v_citados -> 'cargos' -> v_id ->> 'nome', '?'));
  end loop;
  return p_texto;
end $$;

-- O começo de uma mensagem respondida, sem partir uma menção no meio.
create function public.comeco(p_texto text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(left(p_texto, 200), '<@[^>]*$', '');
$$;
create function public.tipo_do_anexo(p_imagens smallint, p_gif jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_imagens > 0 then '{"anexo": "imagem"}'::jsonb when p_gif is not null then '{"anexo": "gif"}' else '{}' end;
$$;

create function public.ver_enquete(p_eu uuid, p_id bigint)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select jsonb_build_object('enquete', jsonb_build_object(
    'varias', e.varias, 'acabaEm', e.acaba_em, 'acabou', e.acaba_em <= now(),
    'pessoas', (select count(distinct pessoa) from public.votos where mensagem = e.mensagem),
    'opcoes', (select jsonb_agg(jsonb_build_object('texto', o.valor ->> 'texto', 'emoji', o.valor ->> 'emoji',
        'votos', v.quantos, 'minha', v.meu) order by o.ordem)
      from jsonb_array_elements(e.opcoes) with ordinality o (valor, ordem)
      cross join lateral (select count(*) as quantos, coalesce(bool_or(pessoa = p_eu), false) as meu
        from public.votos where mensagem = e.mensagem and opcao = o.ordem - 1) v)))
    from public.enquetes e where e.mensagem = p_id), '{}');
$$;

create or replace function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', public.cara_no_servidor(p, c.servidor),
    'reacoes', public.ver_reacoes(p_eu, m.id, null)) || public.ver_anexos(m.imagens, m.gif, m.id, null)
    || case when public.bloqueou(p_eu, m.de) then '{"bloqueada": true}'::jsonb else '{}' end
    || case when m.editada_em is not null then jsonb_build_object('editadaEm', m.editada_em) else '{}' end
    || case when m.a_todos is not null then '{"aTodos": true}'::jsonb else '{}' end
    || case when exists (select from public.mencoes where pessoa = p_eu and mensagem = m.id) then '{"mencionado": true}'::jsonb else '{}' end
    || public.citados(c.servidor, m.texto || coalesce(r.texto, ''))
    || case when m.resposta is null then '{}' when r.id is null then jsonb_build_object('resposta', jsonb_build_object('id', m.resposta))
      else jsonb_build_object('resposta', jsonb_build_object('id', r.id, 'minha', r.de = p_eu, 'texto', public.comeco(r.texto),
        'autor', public.cara_no_servidor(a, c.servidor)) || public.tipo_do_anexo(r.imagens, r.gif)
        || case when public.bloqueou(p_eu, r.de) then '{"bloqueada": true}'::jsonb else '{}' end) end
    || public.ver_enquete(p_eu, m.id)
  from public.pessoas p join public.canais c on c.id = m.canal
  -- Quem não lê o que passou também não lê a mensagem antiga pela resposta.
  left join public.mensagens_de_canal r on m.resposta is not null and r.id = m.resposta and r.id > (select public.le_desde(p_eu, m.canal))
  left join public.pessoas a on a.id = r.de
  where p.id = m.de;
$$;

create or replace function public.ler_conversa(p_eu uuid, p_com uuid, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.sao_amigos(p_eu, p_com) then jsonb_build_object(
    'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'minha', de = p_eu, 'texto', texto, 'em', enviada_em,
        'reacoes', public.ver_reacoes(p_eu, null, id)) || public.ver_anexos(imagens, gif, null, id)
        || case when editada_em is not null then jsonb_build_object('editadaEm', editada_em) else '{}' end
        || case when resposta is null then '{}' else jsonb_build_object('resposta', coalesce((
          select jsonb_build_object('id', r.id, 'minha', r.de = p_eu, 'texto', public.comeco(r.texto)) || public.tipo_do_anexo(r.imagens, r.gif)
          from public.mensagens r where r.id = ultimas.resposta and r.conversa = ultimas.conversa), jsonb_build_object('id', resposta))) end
        order by id)
      from (
        select m.* from public.mensagens m join public.conversas c on c.id = m.conversa
        where c.a = least(p_eu, p_com) and c.b = greatest(p_eu, p_com) and (p_antes is null or m.id < p_antes)
        order by m.id desc limit 50
      ) ultimas), '[]')) end;
$$;

create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.selo_do_servidor(s) is not distinct from 'oficial', 'selo', public.selo_do_servidor(s),
    'papel', public.papel_para_a_tela(p_eu, s.id), 'giro', s.giro,
    'permissoes', public.permissoes_no_servidor(p_eu, s.id), 'altura', public.altura_no_servidor(p_eu, s.id),
    'castigoAte', case when m.castigo_ate > now() and m.papel <> 'dono' then m.castigo_ate end,
    'semTodos', m.sem_todos, 'semCargos', m.sem_cargos,
    'canais', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'novas', n.novas, 'mencoes', q.mencoes,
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
      cross join lateral (
        select count(*) as mencoes from (
          select from public.mencoes y join public.mensagens_de_canal z on z.id = y.mensagem
          where y.pessoa = p_eu and z.canal = c.id and z.id > greatest(m.desde, coalesce(l.lida, 0))
            and z.de not in (select para from public.bloqueios where de = p_eu) limit 100) x) q
      where c.minhas & public.permissoes('ver_canais') <> 0)
  ) || public.imagens_do_servidor(s.id) order by m.entrou_em, s.id), '[]')
  from public.membros m join public.servidores s on s.id = m.servidor
  where m.pessoa = p_eu;
$$;

-- As últimas mensagens não lidas que chamaram a pessoa, fora dos canais que ela silenciou, para as notificações.
create function public.ver_mencoes(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'canal', u.canal, 'nomeDoCanal', u.nome_do_canal, 'servidor', u.servidor,
    'nomeDoServidor', u.nome_do_servidor, 'nome', coalesce(a.apelido, p.nome), 'texto', public.texto_corrido(u.servidor, public.comeco(u.texto)))
    || public.tipo_do_anexo(u.imagens, u.gif) order by u.id), '[]')
  from (
    select z.*, c.servidor, c.nome as nome_do_canal, s.nome as nome_do_servidor
    from public.mencoes y
    join public.mensagens_de_canal z on z.id = y.mensagem
    join public.canais c on c.id = z.canal
    join public.servidores s on s.id = c.servidor
    join public.membros m on m.servidor = s.id and m.pessoa = p_eu
    left join public.leituras l on l.canal = c.id and l.pessoa = p_eu
    where y.pessoa = p_eu and z.id > greatest(m.desde, coalesce(l.lida, 0)) and not coalesce(l.silenciado, false)
      and public.le_o_canal(p_eu, c.id) and z.id > public.le_desde(p_eu, c.id) and not public.bloqueou(p_eu, z.de)
    order by z.id desc limit 20
  ) u
  join public.pessoas p on p.id = u.de
  left join public.membros a on a.servidor = u.servidor and a.pessoa = u.de;
$$;

create function public.aparelhos_das_pessoas(p_pessoas uuid[])
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(fid), '[]') from public.aparelhos where pessoa = any (p_pessoas);
$$;

-- ---------- Escrever ----------

-- Guarda quem a mensagem chama. Devolve todos, e em `acordar` só quem não silenciou o canal.
-- Chamar alguém só vale para quem vê o canal, e nunca para quem bloqueou quem escreveu.
create function public.mencionar(p_id bigint, p_ao_respondido boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  m public.mensagens_de_canal;
  v_servidor uuid;
  v_todos boolean;
  v_respondido uuid;
  v_pessoas text[];
  v_cargos text[];
begin
  select * into m from public.mensagens_de_canal where id = p_id;
  select servidor into v_servidor from public.canais where id = m.canal;
  v_todos := public.pode_no_canal(m.de, m.canal, 'mencionar_todos');
  update public.mensagens_de_canal set a_todos = case when v_todos then
    case when texto ~ '(^|[^[:alnum:]_])@everyone\M' then 'todos' when texto ~ '(^|[^[:alnum:]_])@here\M' then 'online' end end
  where id = p_id returning a_todos into m.a_todos;
  select de into v_respondido from public.mensagens_de_canal where id = m.resposta;
  -- Ao editar, quem já tinha sido chamado pela resposta continua.
  if not p_ao_respondido and not exists (select from public.mencoes where mensagem = p_id and pessoa = v_respondido) then
    v_respondido := null;
  end if;
  v_pessoas := public.pessoas_no_texto(m.texto);
  v_cargos := public.cargos_no_texto(m.texto);
  delete from public.mencoes where mensagem = p_id;
  if m.a_todos is null and v_respondido is null and cardinality(v_pessoas) + cardinality(v_cargos) = 0 then
    return '{"mencoes": [], "acordar": []}';
  end if;
  insert into public.mencoes (mensagem, pessoa)
  select p_id, x.pessoa from public.membros x join public.pessoas p on p.id = x.pessoa
  where x.servidor = v_servidor and x.pessoa <> m.de
    and ((m.a_todos = 'todos' and not x.sem_todos) or x.pessoa = v_respondido or x.pessoa::text = any (v_pessoas)
      or (m.a_todos = 'online' and not x.sem_todos and greatest(p.visto_em, p.celular_em) > now() - interval '7 minutes')
      or not x.sem_cargos and exists (select from public.cargos_dos_membros d join public.cargos c on c.id = d.cargo
        where d.servidor = v_servidor and d.pessoa = x.pessoa and c.id::text = any (v_cargos) and (c.mencionavel or v_todos)))
    and public.le_o_canal(x.pessoa, m.canal) and not public.bloqueou(x.pessoa, m.de);
  return (select jsonb_build_object('mencoes', coalesce(jsonb_agg(y.pessoa), '[]'),
      'acordar', coalesce(jsonb_agg(y.pessoa) filter (where l.silenciado is not true), '[]'))
    from public.mencoes y left join public.leituras l on l.canal = m.canal and l.pessoa = y.pessoa where y.mensagem = p_id);
end $$;

-- Os parâmetros novos têm um valor padrão, para o servidor e os aplicativos de antes continuarem funcionando.
drop function public.enviar_no_canal(uuid, bigint, text, uuid, uuid[], jsonb);

create function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid, p_imagens uuid[] DEFAULT '{}'::uuid[], p_gif jsonb DEFAULT NULL::jsonb,
  p_resposta bigint default null, p_ao_respondido boolean default true, p_enquete jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
  v_onde bigint;
  v_posso bigint := public.permissoes_no_canal(p_eu, p_canal);
  v_lento int;
  v_mencoes jsonb := '{"mencoes": [], "acordar": []}';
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
    if p_enquete is not null and v_posso & public.permissoes('criar_enquetes') = 0 then
      return jsonb_build_object('recusa', 'nao_faz_enquete');
    end if;
    if p_resposta is not null and not exists (select from public.mensagens_de_canal
        where id = p_resposta and canal = p_canal and id > public.le_desde(p_eu, p_canal)) then
      return jsonb_build_object('recusa', 'mensagem');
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
    insert into public.mensagens_de_canal (canal, de, texto, chave, imagens, gif, resposta)
    values (p_canal, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif, p_resposta)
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
      if p_enquete is not null then
        insert into public.enquetes (mensagem, opcoes, varias, acaba_em)
        values (v_id, p_enquete -> 'opcoes', (p_enquete ->> 'varias')::boolean, now() + make_interval(hours => (p_enquete ->> 'horas')::int));
      end if;
      v_mencoes := public.mencionar(v_id, p_ao_respondido);
    end if;
  end if;
  -- A mesma chave em outro canal não é a mesma mensagem.
  if v_onde is distinct from p_canal then return jsonb_build_object('recusa', 'canal'); end if;
  return jsonb_build_object('id', v_id, 'servidor', v_servidor, 'privado', public.canal_privado(p_canal),
    'giro', (select giro from public.servidores where id = v_servidor)) || v_mencoes;
end $$;

drop function public.enviar_mensagem(uuid, uuid, text, uuid, uuid[], jsonb);

create function public.enviar_mensagem(p_eu uuid, p_para uuid, p_texto text, p_chave uuid,
  p_imagens uuid[] default '{}', p_gif jsonb default null, p_resposta bigint default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_conversa bigint;
  v_id bigint;
  v_onde bigint;
begin
  if not public.sao_amigos(p_eu, p_para) then return jsonb_build_object('recusa', 'amigos'); end if;
  select m.id into v_id from public.mensagens m join public.conversas c on c.id = m.conversa
  where m.de = p_eu and m.chave = p_chave and c.a = least(p_eu, p_para) and c.b = greatest(p_eu, p_para);
  if v_id is not null then return jsonb_build_object('id', v_id); end if;
  if (select count(*) from public.mensagens where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.conversas (a, b) values (least(p_eu, p_para), greatest(p_eu, p_para)) on conflict do nothing;
  -- A trava faz os números das mensagens da conversa aparecerem em ordem para quem lê.
  select id into v_conversa from public.conversas
  where a = least(p_eu, p_para) and b = greatest(p_eu, p_para) for update;
  -- O mesmo envio pode ter chegado duas vezes ao mesmo tempo. A chave usada em outra conversa não vale aqui.
  select id, conversa into v_id, v_onde from public.mensagens where de = p_eu and chave = p_chave;
  if v_id is not null and v_onde = v_conversa then return jsonb_build_object('id', v_id); end if;
  if v_id is not null then return jsonb_build_object('recusa', 'amigos'); end if;
  if p_resposta is not null and not exists (select from public.mensagens where id = p_resposta and conversa = v_conversa) then
    return jsonb_build_object('recusa', 'mensagem');
  end if;
  if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
  insert into public.mensagens (conversa, de, texto, chave, imagens, gif, resposta)
  values (v_conversa, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif, p_resposta) returning id into v_id;
  update public.imagens set de_conversa = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
  update public.conversas set
    lida_a = case when a = p_eu then greatest(lida_a, v_id) else lida_a end,
    lida_b = case when b = p_eu then greatest(lida_b, v_id) else lida_b end
  where id = v_conversa;
  return jsonb_build_object('id', v_id);
end $$;

-- Só quem escreveu edita, e o texto de antes não fica guardado. As imagens e o GIF continuam.
create function public.editar_mensagem(p_eu uuid, p_id bigint, p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  m public.mensagens;
  v_amigo uuid;
begin
  select * into m from public.mensagens where id = p_id and de = p_eu for update;
  select case when a = p_eu then b else a end into v_amigo from public.conversas where id = m.conversa;
  if v_amigo is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not public.sao_amigos(p_eu, v_amigo) then return jsonb_build_object('recusa', 'amigos'); end if;
  if p_texto = '' and m.imagens = 0 and m.gif is null then return jsonb_build_object('recusa', 'vazia'); end if;
  update public.mensagens set texto = p_texto, editada_em = now() where id = p_id and texto <> p_texto;
  return jsonb_build_object('amigo', v_amigo);
end $$;

create function public.editar_no_canal(p_eu uuid, p_id bigint, p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
  m public.mensagens_de_canal;
begin
  select * into m from public.mensagens_de_canal where id = p_id and de = p_eu for update;
  if v_lugar is null or m.id is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not public.pode_no_canal(p_eu, m.canal, 'enviar') then
    return jsonb_build_object('recusa', case when exists (select from public.membros where servidor = (v_lugar ->> 'servidor')::uuid
      and pessoa = p_eu and castigo_ate > now()) then 'castigo' else 'nao_envia' end);
  end if;
  -- Mudar a pergunta depois dos votos mudaria o que cada um disse.
  if exists (select from public.enquetes where mensagem = p_id) then return jsonb_build_object('recusa', 'enquete'); end if;
  if p_texto = '' and m.imagens = 0 and m.gif is null then return jsonb_build_object('recusa', 'vazia'); end if;
  update public.mensagens_de_canal set texto = p_texto, editada_em = now() where id = p_id and texto <> p_texto;
  -- Quem entra na edição passa a ver a mensagem em destaque, mas sem aviso, como no Discord.
  if found then perform public.mencionar(p_id, false); end if;
  return v_lugar;
end $$;

create function public.apagar_varias(p_eu uuid, p_canal bigint, p_ids bigint[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_desde bigint := public.le_desde(p_eu, p_canal);
  v_lugar jsonb;
  v_quantas int;
begin
  select jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro, 'privado', public.canal_privado(c.id)) into v_lugar
  from public.canais c join public.servidores s on s.id = c.servidor where c.id = p_canal and public.le_o_canal(p_eu, c.id);
  if v_lugar is null then return jsonb_build_object('recusa', 'canal'); end if;
  if not public.pode_no_canal(p_eu, p_canal, 'gerenciar_mensagens') then return jsonb_build_object('recusa', 'permissao'); end if;
  delete from public.mensagens_de_canal where canal = p_canal and id = any (p_ids) and id > v_desde;
  get diagnostics v_quantas = row_count;
  if v_quantas > 0 then
    perform public.registrar((v_lugar ->> 'servidor')::uuid, p_eu, 'mensagens_apagadas', null,
      jsonb_build_object('canal', (select nome from public.canais where id = p_canal), 'quantas', v_quantas));
  end if;
  return v_lugar || jsonb_build_object('quantas', v_quantas);
end $$;

-- Silencia menções no servidor inteiro, só para a própria pessoa.
create function public.silenciar_mencoes(p_eu uuid, p_servidor uuid, p_todos boolean, p_cargos boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.membros set sem_todos = p_todos, sem_cargos = p_cargos where servidor = p_servidor and pessoa = p_eu;
  return found;
end $$;

-- ---------- Enquetes ----------

-- Troca o voto inteiro da pessoa. Uma lista vazia tira o voto.
create function public.votar(p_eu uuid, p_id bigint, p_opcoes int[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
  e public.enquetes;
begin
  select * into e from public.enquetes where mensagem = p_id for update;
  if v_lugar is null or e.mensagem is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if exists (select from public.membros where servidor = (v_lugar ->> 'servidor')::uuid and pessoa = p_eu and papel <> 'dono' and castigo_ate > now()) then
    return jsonb_build_object('recusa', 'castigo');
  end if;
  if e.acaba_em <= now() then return jsonb_build_object('recusa', 'enquete_acabou'); end if;
  if (cardinality(p_opcoes) > 1 and not e.varias) or exists (select from unnest(p_opcoes) o where o < 0 or o >= jsonb_array_length(e.opcoes)) then
    return jsonb_build_object('recusa', 'mensagem');
  end if;
  delete from public.votos where mensagem = p_id and pessoa = p_eu and opcao <> all (p_opcoes);
  insert into public.votos (mensagem, opcao, pessoa) select p_id, o, p_eu from unnest(p_opcoes) o on conflict do nothing;
  return v_lugar;
end $$;

-- Quem fez a enquete pode acabar com ela antes da hora.
create function public.encerrar_enquete(p_eu uuid, p_id bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
begin
  if v_lugar is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not exists (select from public.mensagens_de_canal where id = p_id and de = p_eu) then return jsonb_build_object('recusa', 'permissao'); end if;
  update public.enquetes set acaba_em = now() where mensagem = p_id and acaba_em > now();
  return v_lugar;
end $$;

-- Quem votou em uma opção, do primeiro ao último.
create function public.ver_votos(p_eu uuid, p_id bigint, p_opcao int)
returns jsonb language sql stable set search_path = '' as $$
  select case when l.lugar is not null then (
    select coalesce(jsonb_agg(public.cara_no_servidor(p, (l.lugar ->> 'servidor')::uuid) order by v.em, p.id), '[]')
    from public.votos v join public.pessoas p on p.id = v.pessoa where v.mensagem = p_id and v.opcao = p_opcao) end
  from (select public.lugar_da_mensagem(p_eu, p_id) as lugar) l;
$$;

-- ---------- Denúncias e contas juntadas ----------

-- A cópia leva os nomes de quem a mensagem cita e as opções da enquete, que também podem ser o motivo da denúncia.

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
    select m.de, jsonb_build_object('texto', public.texto_corrido(s.id, m.texto) || coalesce((
        select string_agg(chr(10) || '- ' || concat_ws(' ', o ->> 'emoji', o ->> 'texto'), '')
        from public.enquetes e cross join lateral jsonb_array_elements(e.opcoes) o where e.mensagem = m.id), ''),
      'gif', m.gif, 'imagens', m.imagens, 'em', m.enviada_em,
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

create function public.juntar_mencoes() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.mensagens_de_canal set texto = replace(texto, '<@' || old.pessoa || '>', '<@' || new.pessoa || '>')
  where id in (select mensagem from public.mencoes where pessoa = old.pessoa);
  insert into public.mencoes (mensagem, pessoa) select mensagem, new.pessoa from public.mencoes where pessoa = old.pessoa
  on conflict do nothing;
  delete from public.mencoes where pessoa = old.pessoa;
  -- Onde as duas contas votaram, vale o voto da que fica.
  delete from public.votos v where pessoa = old.pessoa
    and exists (select from public.votos x where x.mensagem = v.mensagem and x.pessoa = new.pessoa);
  update public.votos set pessoa = new.pessoa where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_mencoes after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_mencoes();

revoke all on function
  public.silenciar_mencoes(uuid, uuid, boolean, boolean),
  public.mudar_cargo(uuid, uuid, bigint, text, text, bigint, boolean, boolean),
  public.pessoas_no_texto(text),
  public.cargos_no_texto(text),
  public.citados(uuid, text),
  public.texto_corrido(uuid, text),
  public.comeco(text),
  public.tipo_do_anexo(smallint, jsonb),
  public.ver_enquete(uuid, bigint),
  public.ver_mencoes(uuid),
  public.aparelhos_das_pessoas(uuid[]),
  public.mencionar(bigint, boolean),
  public.enviar_no_canal(uuid, bigint, text, uuid, uuid[], jsonb, bigint, boolean, jsonb),
  public.enviar_mensagem(uuid, uuid, text, uuid, uuid[], jsonb, bigint),
  public.editar_mensagem(uuid, bigint, text),
  public.editar_no_canal(uuid, bigint, text),
  public.apagar_varias(uuid, bigint, bigint[]),
  public.votar(uuid, bigint, int[]),
  public.encerrar_enquete(uuid, bigint),
  public.ver_votos(uuid, bigint, int),
  public.juntar_mencoes()
from public, anon, authenticated;
