-- Verificação em duas etapas: depois do login, um código do e-mail ou de um aplicativo autenticador.
create table public.duas_etapas (
  pessoa uuid primary key references public.pessoas on delete cascade,
  meio text not null check (meio in ('email', 'app')),
  -- Para onde vai o código. Pode não ser o e-mail de entrar.
  email text,
  -- A chave do aplicativo autenticador, cifrada pelo servidor.
  chave text,
  -- O último código do aplicativo que valeu, para ninguém o usar de novo.
  ultimo_passo bigint not null default 0,
  tentativas int not null default 0,
  tentativas_desde timestamptz not null default now(),
  ligada_em timestamptz not null default now(),
  check (case meio when 'email' then email is not null and chave is null else chave is not null and email is null end)
);

-- Códigos para quem perdeu o celular ou o e-mail. Cada um vale uma vez, e o banco só guarda o resumo.
create table public.codigos_reserva (
  pessoa uuid not null references public.duas_etapas on delete cascade,
  resumo text not null check (length(resumo) = 43),
  primary key (pessoa, resumo)
);

alter table public.duas_etapas enable row level security;
alter table public.codigos_reserva enable row level security;
revoke all on public.duas_etapas, public.codigos_reserva from public, anon, authenticated;

-- Quem pediu o código, quando já se sabe. Sem isso, uma conta gastaria sozinha os e-mails do dia.
alter table public.codigos_email add pessoa uuid references public.pessoas on delete set null;
create index codigos_email_pessoa on public.codigos_email (pessoa) where pessoa is not null;

-- Como antes, e agora também com o limite por conta. Quem chama só com os dois primeiros continua funcionando.
drop function public.pedir_codigo_email(text, text);
create function public.pedir_codigo_email(p_email text, p_resumo text, p_pessoa uuid default null)
returns text language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('email', 0));
  delete from public.codigos_email where enviado_em < now() - interval '1 day';
  if exists (select from public.codigos_email where email = p_email and enviado_em > now() - interval '1 minute') then
    return 'espera';
  end if;
  if (select count(*) from public.codigos_email where email = p_email and enviado_em > now() - interval '1 hour') >= 5
    or (select count(*) from public.codigos_email where email = p_email) >= 10
    or (select count(*) from public.codigos_email where pessoa = p_pessoa and enviado_em > now() - interval '1 hour') >= 5
    or (select count(*) from public.codigos_email where pessoa = p_pessoa) >= 10 then
    return 'limite';
  end if;
  if (select count(*) from public.codigos_email) >= 95 then return 'lotado'; end if;
  insert into public.codigos_email (email, resumo, pessoa) values (p_email, p_resumo, p_pessoa);
  return 'enviar';
end $$;

-- `meio` é nulo enquanto estiver desligada. `dono` diz se a pessoa tem algum servidor.
create function public.ver_etapas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'meio', e.meio, 'email', e.email, 'chave', e.chave,
    'reservas', (select count(*) from public.codigos_reserva where pessoa = p_eu),
    'dono', exists (select from public.membros where pessoa = p_eu and papel = 'dono')
  )
  from (select p_eu as id) eu left join public.duas_etapas e on e.pessoa = eu.id;
$$;

-- Falso se já estava ligada e a pessoa não confirmou a de antes.
create function public.ligar_etapas(p_eu uuid, p_meio text, p_email text, p_chave text, p_passo bigint, p_reservas text[], p_trocar boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.pessoas where id = p_eu for update;
  if not p_trocar and exists (select from public.duas_etapas where pessoa = p_eu) then return false; end if;
  delete from public.duas_etapas where pessoa = p_eu;
  insert into public.duas_etapas (pessoa, meio, email, chave, ultimo_passo) values (p_eu, p_meio, p_email, p_chave, p_passo);
  insert into public.codigos_reserva (pessoa, resumo) select p_eu, unnest(p_reservas);
  return true;
end $$;

create function public.desligar_etapas(p_eu uuid)
returns void language sql set search_path = '' as $$
  delete from public.duas_etapas where pessoa = p_eu;
$$;

create function public.trocar_reservas(p_eu uuid, p_reservas text[])
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.duas_etapas where pessoa = p_eu for update;
  if not found then return false; end if;
  delete from public.codigos_reserva where pessoa = p_eu;
  insert into public.codigos_reserva (pessoa, resumo) select p_eu, unnest(p_reservas);
  return true;
end $$;

-- A chave do aplicativo, cifrada de novo depois de o servidor trocar de segredo.
create function public.recifrar_etapa(p_eu uuid, p_antes text, p_chave text)
returns void language sql set search_path = '' as $$
  update public.duas_etapas set chave = p_chave where pessoa = p_eu and chave = p_antes;
$$;

-- Confere um código, que vem em só um dos três últimos. Com 5 erros, a conta espera 15 minutos.
create function public.passar_etapa(p_eu uuid, p_passo bigint, p_resumo_email text, p_reserva text)
returns text language plpgsql set search_path = '' as $$
declare
  e public.duas_etapas;
  v_certo boolean := false;
  v_recente boolean;
begin
  select * into e from public.duas_etapas where pessoa = p_eu for update;
  if not found then return 'desligada'; end if;
  v_recente := e.tentativas_desde > now() - interval '15 minutes';
  if v_recente and e.tentativas >= 5 then return 'bloqueada'; end if;

  if p_reserva is not null then
    delete from public.codigos_reserva where pessoa = p_eu and resumo = p_reserva;
    v_certo := found;
  elsif e.meio = 'app' then
    v_certo := coalesce(p_passo > e.ultimo_passo, false);
  elsif p_resumo_email is not null then
    v_certo := public.conferir_codigo_email(e.email, p_resumo_email);
  end if;

  if v_certo then
    update public.duas_etapas set tentativas = 0, ultimo_passo = greatest(ultimo_passo, coalesce(p_passo, 0)) where pessoa = p_eu;
    return 'certa';
  end if;
  update public.duas_etapas set tentativas = case when v_recente then tentativas + 1 else 1 end,
    tentativas_desde = case when v_recente then tentativas_desde else now() end
  where pessoa = p_eu;
  return 'errada';
end $$;

-- Como antes, e agora não junta uma conta que tem a verificação em duas etapas.
create or replace function public.ligar_login(p_eu uuid, p_provedor text, p_sujeito text, p_rotulo text, p_juntar boolean)
returns text language plpgsql set search_path = '' as $$
declare
  v_outra uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ligar', 0));
  perform pg_advisory_xact_lock(hashtextextended(p_provedor || ':' || p_sujeito, 0));
  if not exists (select from public.pessoas where id = p_eu) then return 'sem_conta'; end if;
  select pessoa into v_outra from public.logins where provedor = p_provedor and sujeito = p_sujeito;
  if v_outra = p_eu then return 'ligado'; end if;
  if exists (select from public.logins where pessoa = p_eu and provedor = p_provedor) then return 'ja_tem'; end if;
  if v_outra is null then
    insert into public.logins (provedor, sujeito, pessoa, rotulo) values (p_provedor, p_sujeito, p_eu, p_rotulo);
    return 'ligado';
  end if;

  -- Juntar daria a conta inteira a quem só passou pela primeira etapa dela.
  if exists (select from public.duas_etapas where pessoa = v_outra) then return 'protegida'; end if;
  if exists (
    select from public.logins a join public.logins b using (provedor) where a.pessoa = p_eu and b.pessoa = v_outra
  ) then return 'conflito'; end if;
  if not p_juntar then return 'outra_conta'; end if;

  -- Quem já é amigo das duas contas fica com uma amizade só, aceita se alguma delas for.
  update public.amizades m set aceita_em = coalesce(m.aceita_em, o.aceita_em)
  from public.amizades o
  where p_eu in (m.de, m.para) and v_outra in (o.de, o.para)
    and case when m.de = p_eu then m.para else m.de end = case when o.de = v_outra then o.para else o.de end;
  delete from public.amizades o
  where v_outra in (o.de, o.para) and (p_eu in (o.de, o.para) or exists (
    select from public.amizades m where p_eu in (m.de, m.para)
      and case when m.de = p_eu then m.para else m.de end = case when o.de = v_outra then o.para else o.de end));
  update public.amizades set
    de = case when de = v_outra then p_eu else de end,
    para = case when para = v_outra then p_eu else para end
  where v_outra in (de, para);
  update public.logins set pessoa = p_eu where pessoa = v_outra;
  delete from public.pessoas where id = v_outra;
  return 'ligado';
end $$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.pedir_codigo_email(text, text, uuid),
  public.ver_etapas(uuid),
  public.ligar_etapas(uuid, text, text, text, bigint, text[], boolean),
  public.desligar_etapas(uuid),
  public.trocar_reservas(uuid, text[]),
  public.recifrar_etapa(uuid, text, text),
  public.passar_etapa(uuid, bigint, text, text),
  public.ligar_login(uuid, text, text, text, boolean)
from public, anon, authenticated;
