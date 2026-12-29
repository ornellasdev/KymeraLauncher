-- As redes sociais também podem aparecer para todos no Kymera, e não só para os amigos.
alter table public.pessoas drop constraint pessoas_redes_para_check;
alter table public.pessoas add constraint pessoas_redes_para_check check (redes_para in ('todos', 'amigos', 'ninguem'));

-- As redes de quem as mostra a todos. Vazias para quem um dos dois bloqueou e nas contas suspensas.
create function public.ver_redes(p_eu uuid, p_pessoa uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((
    select p.redes from public.pessoas p
    where p.id = p_pessoa and p.redes_para = 'todos' and not public.esta_suspensa(p)
      and not public.bloqueou(p_eu, p.id) and not public.bloqueou(p.id, p_eu)), '{}');
$$;

-- Como antes, e quem mostra a todos também mostra aos amigos.
create or replace function public.listar_amigos(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*, public.selo_da_pessoa(p) as selo,
      public.esta_suspensa(p) as suspensa,
      coalesce(p.visto_em > now() - interval '7 minutes', false) as presente,
      coalesce(p.celular_em > now() - interval '7 minutes', false) as joga_no_celular
    from public.amizades a
    join public.pessoas p on p.id = case when a.de = p_eu then a.para else a.de end
    where p_eu in (a.de, a.para)
  )
  select jsonb_build_object(
    'codigo', eu.codigo,
    -- Só a Steam tem um nome e uma foto para buscar de novo.
    'perfilVencido', eu.perfil_em < now() - interval '1 day'
      and exists (select from public.logins where pessoa = p_eu and provedor = 'steam'),
    'amigos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo, 'descricao', descricao,
        'redes', case when redes_para <> 'ninguem' then redes else '{}' end,
        'estado', case when joga_no_celular then 'online' when presente then estado else 'offline' end,
        'jogo', case
          when presente and jogo is not null then jsonb_build_object('nome', jogo, 'appId', jogo_steam,
            'segundos', extract(epoch from now() - jogo_desde)::integer)
          when joga_no_celular
            then jsonb_build_object('nome', celular_jogo, 'appId', null, 'noCelular', true,
              'segundos', extract(epoch from now() - celular_jogo_desde)::integer) end,
        'musica', case when not suspensa and musica_ate > now()
          then jsonb_build_object('nome', musica, 'artista', musica_artista, 'faixa', musica_faixa) end
      ) order by lower(nome), id)
      from relacoes where aceita), '[]'),
    'recebidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo) order by lower(nome), id)
      from relacoes where not aceita and recebida), '[]'),
    'enviados', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo) order by lower(nome), id)
      from relacoes where not aceita and not recebida), '[]')
  )
  from public.pessoas eu where eu.id = p_eu;
$$;

-- Como antes, e as redes que todos veem vão junto mesmo sem amizade.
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

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.ver_redes(uuid, uuid),
  public.listar_amigos(uuid),
  public.denunciar(uuid, text, text, text, text)
from public, anon, authenticated;
