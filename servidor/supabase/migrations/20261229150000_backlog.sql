-- O backlog de jogos do perfil. Cada registro é uma página com data, e a situação de um jogo é a do registro mais novo.
create table public.backlog (
  id bigint generated always as identity primary key,
  pessoa uuid not null references public.pessoas on delete cascade,
  jogo text not null check (length(jogo) between 1 and 120),
  -- O número do jogo na loja da Steam, ou nulo se o aplicativo não o achou lá.
  steam bigint check (steam between 1 and 9999999999),
  situacao text not null check (situacao in ('quero', 'jogando', 'zerei', 'platinei', 'pausei', 'larguei')),
  texto text not null default '' check (length(texto) <= 2000),
  spoiler boolean not null default false,
  -- O dia que a pessoa escolheu, que pode ser antigo.
  dia date not null,
  criado_em timestamptz not null default now()
);
create index backlog_pessoa on public.backlog (pessoa, dia desc, id desc);
alter table public.backlog enable row level security;
revoke all on public.backlog from public, anon, authenticated;

-- O backlog pode ser escondido como as outras partes do perfil.
alter table public.resumos_do_perfil drop constraint resumos_do_perfil_escondidas_check;
alter table public.resumos_do_perfil add constraint resumos_do_perfil_escondidas_check
  check (escondidas <@ array['nivel', 'horas', 'jogos', 'jogados', 'conquistas', 'backlog']);

alter table public.denuncias drop constraint denuncias_tipo_check;
alter table public.denuncias add constraint denuncias_tipo_check
  check (tipo in ('conversa', 'canal', 'analise', 'backlog', 'pessoa', 'servidor'));

-- Se uma pessoa vê o backlog de outra: só amigos aceitos, e só se ele não estiver escondido.
create function public.le_o_backlog(p_eu uuid, p_dono uuid)
returns boolean language sql stable set search_path = '' as $$
  select public.sao_amigos(p_eu, p_dono)
    and exists (select from public.pessoas p where p.id = p_dono and not public.esta_suspensa(p))
    and not exists (select from public.resumos_do_perfil where pessoa = p_dono and 'backlog' = any (escondidas));
$$;

-- Até 20 por vez. Com uma situação, só o registro mais novo dos jogos que estão nela. Um backlog que a pessoa não pode
-- ver vem vazio, sem dizer o motivo.
create function public.ver_backlog(p_eu uuid, p_dono uuid, p_situacao text, p_pular int)
returns jsonb language sql stable set search_path = '' as $$
  with todos as (
    select d.*, row_number() over (partition by coalesce(d.steam::text, lower(d.jogo)) order by d.dia desc, d.id desc) = 1 as atual
    from public.backlog d
    where d.pessoa = p_dono and (p_dono = p_eu or public.le_o_backlog(p_eu, p_dono))
  ), pagina as (
    select * from todos where p_situacao is null or (atual and situacao = p_situacao)
    order by dia desc, id desc limit 20 offset p_pular
  )
  select jsonb_build_object(
    'total', (select count(*) from todos),
    'quantos', (select coalesce(jsonb_object_agg(situacao, n), '{}')
      from (select situacao, count(*) as n from todos where atual group by situacao) s),
    'registros', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'jogo', jogo, 'appId', steam::text, 'situacao', situacao, 'texto', texto, 'spoiler', spoiler, 'dia', dia
      ) order by dia desc, id desc), '[]') from pagina));
$$;

-- Sem `p_id`, cria um registro. Devolve o motivo da recusa, ou nulo.
create function public.escrever_no_backlog(p_eu uuid, p_id bigint, p_jogo text, p_steam bigint, p_situacao text, p_texto text, p_spoiler boolean, p_dia date)
returns text language plpgsql set search_path = '' as $$
begin
  if p_id is not null then
    update public.backlog set jogo = p_jogo, steam = p_steam, situacao = p_situacao, texto = p_texto, spoiler = p_spoiler, dia = p_dia
    where id = p_id and pessoa = p_eu;
    return case when not found then 'sumiu' end;
  end if;
  -- Dois pedidos ao mesmo tempo não passam do limite.
  perform from public.pessoas where id = p_eu for no key update;
  if (select count(*) from public.backlog where pessoa = p_eu) >= 5000 then return 'limite'; end if;
  insert into public.backlog (pessoa, jogo, steam, situacao, texto, spoiler, dia)
  values (p_eu, p_jogo, p_steam, p_situacao, p_texto, p_spoiler, p_dia);
  return null;
end $$;

create function public.apagar_do_backlog(p_eu uuid, p_id bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.backlog where id = p_id and pessoa = p_eu;
  return found;
end $$;

-- Ao juntar contas, os dois backlogs viram um.
create function public.juntar_backlog() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.backlog set pessoa = new.pessoa where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_backlog after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_backlog();

-- Como antes, e também um registro do backlog.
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
    where m.id = p_alvo::bigint and public.papel_no_servidor(p_eu, s.id) is not null;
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
    select m.pessoa, jsonb_build_object('servidor', s.nome, 'simbolo', s.simbolo, 'cor', s.cor)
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

-- Como antes, e remover um registro do backlog apaga só ele.
create or replace function public.admin_decidir(p_id uuid, p_decisao text, p_explicacao text, p_dias int, p_laudo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  d public.denuncias;
  v_mudou jsonb := '{}';
begin
  select * into d from public.denuncias where id = p_id
    and (aberta or (decisao = 'suspender' and p_decisao = 'banir')) for update;
  if d.id is null then return jsonb_build_object('recusa', 'decidida'); end if;
  if p_decisao = 'banir' and p_laudo is null and exists (
    select from public.denuncias
    where motivo in ('menor', 'intima', 'crime') and (id = p_id or (tipo = d.tipo and alvo = d.alvo
      and contestada_por is not distinct from d.contestada_por
      and (aberta or (not d.aberta and decisao = 'suspender' and decidida_em = d.decidida_em))))
  ) then
    return jsonb_build_object('recusa', 'laudo');
  end if;
  if p_decisao in ('suspender', 'banir') then
    if d.acusada is null or not public.admin_suspender(d.acusada, true, case when p_decisao = 'suspender' then p_dias end, p_explicacao) then return jsonb_build_object('recusa', 'conta'); end if;
    v_mudou := jsonb_build_object('suspensa', d.acusada);
  end if;
  if p_decisao <> 'manter' then
    if d.tipo = 'conversa' then
      with apagada as (delete from public.mensagens where id = d.alvo::bigint returning conversa)
      select v_mudou || jsonb_build_object('pessoas', jsonb_build_array(c.a, c.b)) into v_mudou
      from (select 1) um left join apagada on true left join public.conversas c on c.id = apagada.conversa;
    elsif d.tipo = 'canal' then
      with apagada as (delete from public.mensagens_de_canal where id = d.alvo::bigint returning canal)
      select v_mudou || coalesce(jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro), '{}') into v_mudou
      from (select 1) um left join apagada on true left join public.canais c on c.id = apagada.canal
      left join public.servidores s on s.id = c.servidor;
    elsif d.tipo = 'analise' then
      delete from public.analises where id = d.alvo::bigint;
    elsif d.tipo = 'backlog' then
      delete from public.backlog where id = d.alvo::bigint;
    elsif d.tipo = 'pessoa' then
      update public.pessoas set descricao = '', redes = '{}', avatar = case when foto_escolhida then null else avatar end, foto_escolhida = false
      where id = d.acusada;
      delete from public.fotos where pessoa = d.acusada;
    elsif p_decisao = 'remover' then
      select v_mudou || jsonb_build_object('servidor', id, 'giro', giro) into v_mudou
      from (select 1) um left join public.servidores on id = d.alvo::uuid;
      delete from public.servidores where id = d.alvo::uuid;
    end if;
  end if;
  -- Quem denunciou a mesma coisa recebe a mesma resposta. O que foi mantido por um motivo pode cair por outro.
  update public.denuncias set aberta = false, decisao = p_decisao, explicacao = p_explicacao, decidida_em = now(),
    dias = case when p_decisao = 'suspender' then p_dias end, laudo = case when p_decisao = 'banir' then p_laudo end,
    vista_pelo_denunciante = false,
    vista_pelo_autor = p_decisao = 'manter' and contestada_por is distinct from 'autor'
  where id = p_id or (tipo = d.tipo and alvo = d.alvo and contestada_por is not distinct from d.contestada_por and (
    (aberta and (p_decisao <> 'manter' or motivo = d.motivo or contestada_por = 'autor'))
    -- As irmãs da suspensão já estavam fechadas, com a mesma hora da decisão.
    or (not d.aberta and not aberta and decisao = 'suspender' and decidida_em = d.decidida_em)));
  return v_mudou;
end $$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.le_o_backlog(uuid, uuid),
  public.ver_backlog(uuid, uuid, text, int),
  public.escrever_no_backlog(uuid, bigint, text, bigint, text, text, boolean, date),
  public.apagar_do_backlog(uuid, bigint),
  public.juntar_backlog(),
  public.denunciar(uuid, text, text, text, text),
  public.admin_decidir(uuid, text, text, int, text)
from public, anon, authenticated;
