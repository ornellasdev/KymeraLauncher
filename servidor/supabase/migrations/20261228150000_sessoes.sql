-- Sair da conta passa a encerrar a sessão também no servidor. O token não fica guardado, só um resumo que não serve para
-- entrar, e só até o dia em que ele venceria.
create table public.sessoes_encerradas (
  resumo text primary key check (length(resumo) = 43),
  pessoa uuid not null references public.pessoas on delete cascade,
  vence timestamptz not null
);
create index sessoes_encerradas_pessoa on public.sessoes_encerradas (pessoa);
create index sessoes_encerradas_vence on public.sessoes_encerradas (vence);
alter table public.sessoes_encerradas enable row level security;
revoke all on public.sessoes_encerradas from public, anon, authenticated;

-- As sessões abertas antes desta hora não valem mais, menos a do aparelho em que a pessoa pediu isso. Nulos até lá.
alter table public.pessoas add sessoes_desde timestamptz, add sessao_mantida text;

-- Como antes, e agora também com a identidade confirmada e se a sessão já foi encerrada. Quem ainda chama só com os dois
-- primeiros continua funcionando.
drop function public.ver_conta(uuid, text);
create function public.ver_conta(p_id uuid, p_steam text, p_resumo text default null, p_emitida timestamptz default null)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo,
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

create function public.encerrar_sessao(p_eu uuid, p_resumo text, p_vence timestamptz)
returns void language sql set search_path = '' as $$
  -- As que já venceram não precisam mais de lembrança.
  delete from public.sessoes_encerradas where vence < now();
  insert into public.sessoes_encerradas (resumo, pessoa, vence) values (p_resumo, p_eu, p_vence)
  on conflict (resumo) do nothing;
$$;

create function public.encerrar_outras_sessoes(p_eu uuid, p_resumo text)
returns void language sql set search_path = '' as $$
  -- As sessões contam em segundos. A partir do próximo, nenhuma das antigas foi aberta, nem as deste mesmo segundo.
  update public.pessoas set sessoes_desde = date_trunc('second', now()) + interval '1 second', sessao_mantida = p_resumo where id = p_eu;
$$;

revoke all on function
  public.ver_conta(uuid, text, text, timestamptz),
  public.encerrar_sessao(uuid, text, timestamptz),
  public.encerrar_outras_sessoes(uuid, text)
from public, anon, authenticated;
