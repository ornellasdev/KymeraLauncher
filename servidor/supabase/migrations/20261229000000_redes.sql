-- Redes sociais no perfil: só o nome de usuário de cada rede, que a pessoa escreve e o Kymera não confirma. O endereço é
-- o aplicativo que monta.
alter table public.pessoas
  add redes jsonb not null default '{}' check (jsonb_typeof(redes) = 'object' and length(redes::text) <= 1000),
  add redes_para text not null default 'amigos' check (redes_para in ('amigos', 'ninguem'));

-- Como antes, com as redes. Quem ainda chama sem elas continua funcionando, e nada muda nelas.
drop function public.editar_perfil(uuid, text, text, text, boolean, text, uuid, text);
create function public.editar_perfil(
  p_eu uuid, p_nome text, p_descricao text, p_fundo text,
  p_trocar_foto boolean, p_avatar text, p_foto uuid, p_imagem text,
  p_redes jsonb default null, p_redes_para text default null
) returns void language plpgsql set search_path = '' as $$
begin
  update public.pessoas set
    nome = coalesce(p_nome, nome),
    nome_escolhido = nome_escolhido or p_nome is not null,
    descricao = coalesce(p_descricao, descricao),
    redes = coalesce(p_redes, redes),
    redes_para = coalesce(p_redes_para, redes_para),
    fundo = case when p_fundo is null then fundo else nullif(p_fundo, '') end,
    avatar = case when p_trocar_foto then p_avatar else avatar end,
    foto_escolhida = case when p_trocar_foto then p_foto is not null else foto_escolhida end
  where id = p_eu;
  if not found or not p_trocar_foto then return; end if;
  if p_foto is null then
    delete from public.fotos where pessoa = p_eu;
  else
    insert into public.fotos (id, pessoa, imagem) values (p_foto, p_eu, decode(p_imagem, 'base64'))
    on conflict (pessoa) do update set id = excluded.id, imagem = excluded.imagem;
  end if;
end $$;

-- Como antes, com as redes.
create or replace function public.ver_conta(p_id uuid, p_steam text, p_resumo text default null, p_emitida timestamptz default null)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo, 'redes', p.redes, 'redesPara', p.redes_para,
    'administra', p.administra, 'verificacao', public.selo_da_pessoa(p), 'identidade', p.identidade_verificada,
    'suspensa', public.esta_suspensa(p), 'suspensaAte', p.suspensa_ate, 'suspensaPor', p.suspensa_por, 'assinatura', public.plano_da_pessoa(p.id),
    'encerrada', coalesce(p_emitida < p.sessoes_desde and p.sessao_mantida is distinct from p_resumo, false)
      or exists (select from public.sessoes_encerradas where resumo = p_resumo),
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

-- Como antes, com as redes de quem as mostra.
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
        'redes', case when redes_para = 'amigos' then redes else '{}' end,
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

-- Como antes, e a denúncia de um perfil leva também as redes que quem denuncia vê.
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
      'redes', case when public.sao_amigos(p_eu, p.id) and p.redes_para = 'amigos' then p.redes else '{}' end,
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

-- Como antes, e remover o conteúdo de um perfil também tira as redes.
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
  public.editar_perfil(uuid, text, text, text, boolean, text, uuid, text, jsonb, text),
  public.ver_conta(uuid, text, text, timestamptz),
  public.listar_amigos(uuid),
  public.denunciar(uuid, text, text, text, text),
  public.admin_decidir(uuid, text, text, int, text)
from public, anon, authenticated;
