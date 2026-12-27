-- Há quanto tempo o jogo está aberto, para os amigos aceitos. Some junto com o jogo e não deixa histórico.
alter table public.pessoas
  -- Nulo nos aplicativos até a versão 0.46, que não contam.
  add jogo_desde timestamptz,
  add celular_jogo_desde timestamptz;

-- Com um parâmetro a mais, a função antiga continuaria existindo ao lado da nova.
drop function public.marcar_presenca(uuid, text, text, text);
create function public.marcar_presenca(p_eu uuid, p_estado text, p_jogo text, p_jogo_steam text,
  p_segundos integer default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_aqui boolean := p_estado not in ('invisivel', 'saiu');
  v_invisivel boolean := p_estado = 'invisivel';
begin
  update public.pessoas set
    estado = case when p_estado = 'ausente' then 'ausente' else 'online' end,
    jogo = case when v_aqui then p_jogo end,
    jogo_steam = case when v_aqui then p_jogo_steam end,
    jogo_desde = case when v_aqui and p_jogo is not null then now() - make_interval(secs => p_segundos) end,
    visto_em = case when v_aqui then now() end,
    invisivel = case when p_estado = 'saiu' then invisivel else v_invisivel end,
    celular_jogo = case when not v_invisivel then celular_jogo end,
    celular_jogo_desde = case when not v_invisivel then celular_jogo_desde end,
    celular_em = case when not v_invisivel then celular_em end,
    musica = case when not v_invisivel then musica end,
    musica_artista = case when not v_invisivel then musica_artista end,
    musica_faixa = case when not v_invisivel then musica_faixa end,
    musica_ate = case when not v_invisivel then musica_ate end
  where id = p_eu;
  return public.listar_amigos(p_eu);
end $$;

drop function public.marcar_jogo_no_celular(uuid, text);
create function public.marcar_jogo_no_celular(p_eu uuid, p_jogo text, p_segundos integer default null)
returns boolean language sql set search_path = '' as $$
  update public.pessoas set
    celular_jogo = case when not invisivel then p_jogo end,
    celular_jogo_desde = case when not invisivel and p_jogo is not null then now() - make_interval(secs => p_segundos) end,
    celular_em = case when not invisivel and p_jogo is not null then now() end
  where id = p_eu
  returning invisivel;
$$;

-- Como antes, com o tempo do jogo.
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

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.marcar_presenca(uuid, text, text, text, integer),
  public.marcar_jogo_no_celular(uuid, text, integer),
  public.listar_amigos(uuid)
from public, anon, authenticated;
