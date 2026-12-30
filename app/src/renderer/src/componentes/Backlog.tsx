import { Bookmark, Check, CircleCheck, CircleX, Flag, Gamepad2, Gem, NotebookPen, Pause, Pencil, Trash2, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  LETRAS_NO_BACKLOG,
  SITUACOES_DO_BACKLOG,
  type AmigoNaTela,
  type BacklogNaTela,
  type JogoDaLoja,
  type RegistroNaTela,
  type Resultado,
  type SituacaoNoBacklog
} from '../../../compartilhado/api'
import { localidade, t } from '../../../compartilhado/idioma'
import { chaveDoJogo } from '../../../compartilhado/partida'
import { usePartidas } from '../usePartidas'
import { useProtecao } from '../useProtecao'
import { Dialogo } from './Dialogo'
import { Capa } from './Imagens'
import { Texto } from './jogo/Analises'
import { acharJogo, paraData } from './Partidas'
import { Vazio } from './Vazio'

const ESPERA_DA_BUSCA_MS = 500
const MENOR_BUSCA = 2
const PREFIXO_STEAM = 'steam:'

export const SITUACOES: Record<SituacaoNoBacklog, { nome: string; icone: LucideIcon }> = {
  quero: { nome: t('Quero jogar'), icone: Bookmark },
  jogando: { nome: t('Jogando'), icone: Gamepad2 },
  zerei: { nome: t('Zerei'), icone: CircleCheck },
  platinei: { nome: t('Platinei'), icone: Gem },
  pausei: { nome: t('Pausei'), icone: Pause },
  larguei: { nome: t('Larguei'), icone: CircleX }
}

type Rascunho = Pick<RegistroNaTela, 'jogo' | 'appId'> & Partial<RegistroNaTela>

interface Props {
  /** Nulo no perfil da própria pessoa. */
  amigo: AmigoNaTela | null
  /** Abre a página de um jogo da biblioteca. */
  aoAbrir?: (id: string) => void
  aoFalhar?: (erro: string) => void
}

/** O backlog de jogos. O de um amigo não ocupa lugar enquanto estiver vazio ou escondido. */
export function Backlog({ amigo, aoAbrir, aoFalhar }: Props) {
  const { jogos } = usePartidas()
  const protecao = useProtecao()
  const [situacao, setSituacao] = useState<SituacaoNoBacklog | null>(null)
  const [backlog, setBacklog] = useState<BacklogNaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vez, setVez] = useState(0)
  const [buscandoMais, setBuscandoMais] = useState(false)
  const [dialogo, setDialogo] = useState<{ escrever: Rascunho | null } | { apagar: RegistroNaTela } | null>(null)
  const dono = amigo?.id ?? null
  const recarregar = () => setVez((v) => v + 1)

  useEffect(() => {
    let atual = true
    setErro(null)
    setBuscandoMais(false)
    void window.kymera.backlog.ver(dono, situacao, 0).then((resposta) => {
      if (!atual) return
      if (resposta.ok) setBacklog(resposta.backlog)
      else setErro(resposta.erro)
    })
    return () => {
      atual = false
    }
  }, [dono, situacao, vez])

  const verMais = async () => {
    const antes = backlog!
    setBuscandoMais(true)
    const resposta = await window.kymera.backlog.ver(dono, situacao, antes.registros.length)
    setBuscandoMais(false)
    if (!resposta.ok) return aoFalhar?.(resposta.erro)
    const vistos = new Set(antes.registros.map((r) => r.id))
    // Se a lista mudou durante a busca, a resposta é de antes e não serve mais.
    setBacklog((agora) => (agora === antes ? { ...resposta.backlog, registros: [...antes.registros, ...resposta.backlog.registros.filter((r) => !vistos.has(r.id))] } : agora))
  }

  if (amigo && !backlog?.total) return null
  const quantos = situacao ? (backlog?.quantos[situacao] ?? 0) : (backlog?.total ?? 0)
  return (
    <section className="backlog" aria-label={t('Backlog')}>
      <header>
        <h2>{t('Backlog')}</h2>
        {!amigo && (
          <button type="button" className="principal" onClick={() => setDialogo({ escrever: null })}>
            <NotebookPen aria-hidden size={18} />
            {t('Registrar jogo')}
          </button>
        )}
      </header>
      {backlog !== null && backlog.total > 0 && (
        <div className="filtros-do-backlog" role="group" aria-label={t('Situação')}>
          <button type="button" aria-pressed={situacao === null} onClick={() => setSituacao(null)}>
            {t('Tudo')} <span>{backlog.total.toLocaleString(localidade())}</span>
          </button>
          {SITUACOES_DO_BACKLOG.filter((s) => backlog.quantos[s] || s === situacao).map((s) => (
            <button key={s} type="button" aria-pressed={situacao === s} onClick={() => setSituacao(s)}>
              {SITUACOES[s].nome} <span>{(backlog.quantos[s] ?? 0).toLocaleString(localidade())}</span>
            </button>
          ))}
        </div>
      )}
      {erro ? (
        <div className="nota" role="alert">
          <p>{erro}</p>
          <button type="button" className="secundario mostrar" onClick={recarregar}>
            {t('Tentar de novo')}
          </button>
        </div>
      ) : !backlog ? (
        <p className="nota" role="status">
          {t('Abrindo o backlog…')}
        </p>
      ) : backlog.total === 0 ? (
        <Vazio icone={NotebookPen} titulo={t('Seu backlog está vazio')} texto={t('Marque o que você quer jogar, o que zerou e o que platinou, e escreva sobre cada jogo.')} />
      ) : (
        <>
          <ul className="paginas-do-backlog">
            {backlog.registros.map((r) => {
              const daBiblioteca = amigo ? undefined : acharJogo(jogos, { nome: r.jogo, appId: r.appId })
              return (
                <Pagina
                  key={r.id}
                  registro={{ ...r, capa: daBiblioteca?.capa ?? r.capa }}
                  meu={!amigo}
                  aoAbrir={daBiblioteca && aoAbrir && (() => aoAbrir(daBiblioteca.id))}
                  aoEditar={() => setDialogo({ escrever: r })}
                  aoApagar={() => setDialogo({ apagar: r })}
                  aoDenunciar={amigo && protecao ? () => protecao.denunciar({ tipo: 'backlog', id: String(r.id), pessoa: amigo }) : undefined}
                />
              )
            })}
          </ul>
          {backlog.registros.length === 0 && <p className="nota">{t('Nenhum jogo nesta situação.')}</p>}
          {backlog.registros.length > 0 && backlog.registros.length < quantos && (
            <button type="button" className="secundario mostrar" disabled={buscandoMais} onClick={() => void verMais()}>
              {t('Mostrar mais')}
            </button>
          )}
        </>
      )}
      {dialogo && 'escrever' in dialogo && <EscreverNoBacklog rascunho={dialogo.escrever} aoSalvar={recarregar} aoFechar={() => setDialogo(null)} />}
      {dialogo && 'apagar' in dialogo && (
        <Dialogo
          titulo={t('Apagar registro?')}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={async () => {
            const resposta = await window.kymera.backlog.apagar(dialogo.apagar.id)
            if (resposta.ok) recarregar()
            return resposta
          }}
          aoFechar={() => setDialogo(null)}
        >
          <p>{t('Este registro de {nome} sai do seu backlog, com o texto. Os outros continuam.', { nome: dialogo.apagar.jogo })}</p>
        </Dialogo>
      )}
    </section>
  )
}

interface PropsDaPagina {
  registro: RegistroNaTela
  meu: boolean
  aoAbrir?: () => void
  aoEditar: () => void
  aoApagar: () => void
  aoDenunciar?: () => void
}

function Pagina({ registro, meu, aoAbrir, aoEditar, aoApagar, aoDenunciar }: PropsDaPagina) {
  const { jogo, appId, capa, situacao, texto, spoiler, dia } = registro
  const [revelado, setRevelado] = useState(false)
  const { nome, icone: Icone } = SITUACOES[situacao]
  // Ao meio-dia, o fuso não troca o dia.
  const data = new Date(`${dia}T12:00`)
  return (
    <li>
      <time dateTime={dia}>
        <strong>{data.getDate()}</strong>
        <span>{data.toLocaleDateString(localidade(), { month: 'short' }).replace('.', '')}</span>
        <span>{data.getFullYear()}</span>
      </time>
      <Capa key={capa} jogo={{ id: appId ?? jogo, nome: jogo, capa }} />
      <div>
        <h3>{aoAbrir ? <button type="button" onClick={aoAbrir}>{jogo}</button> : jogo}</h3>
        <span className={`situacao-no-backlog ${situacao}`}>
          <Icone aria-hidden size={16} />
          {nome}
        </span>
        {texto &&
          (spoiler && !meu && !revelado ? (
            <button type="button" className="secundario" onClick={() => setRevelado(true)}>
              {t('Contém spoiler. Mostrar')}
            </button>
          ) : (
            <Texto texto={texto} />
          ))}
      </div>
      <span className="acoes-do-registro">
        {meu && (
          <>
            <button type="button" className="icone" aria-label={t('Editar o registro de {nome}', { nome: jogo })} title={t('Editar')} onClick={aoEditar}>
              <Pencil aria-hidden size={16} />
            </button>
            <button type="button" className="icone" aria-label={t('Apagar o registro de {nome}', { nome: jogo })} title={t('Apagar')} onClick={aoApagar}>
              <Trash2 aria-hidden size={16} />
            </button>
          </>
        )}
        {aoDenunciar && (
          <button type="button" className="icone" aria-label={t('Denunciar o registro de {nome}', { nome: jogo })} title={t('Denunciar')} onClick={aoDenunciar}>
            <Flag aria-hidden size={16} />
          </button>
        )}
      </span>
    </li>
  )
}

interface PropsDeEscrever {
  /** Com `id`, muda um registro que existe. Nulo começa em branco. */
  rascunho: Rascunho | null
  aoSalvar: () => void
  aoFechar: () => void
}

const procurar = async (nome: string): Promise<JogoDaLoja[]> => {
  const resposta = await window.kymera.pagina.buscar(nome)
  return resposta.ok ? resposta.jogos : []
}

function EscreverNoBacklog({ rascunho, aoSalvar, aoFechar }: PropsDeEscrever) {
  const { jogos } = usePartidas()
  const [jogo, setJogo] = useState(rascunho?.jogo ?? '')
  const [situacao, setSituacao] = useState<SituacaoNoBacklog | null>(rascunho?.situacao ?? null)
  const [dia, setDia] = useState(() => rascunho?.dia ?? paraData(new Date()))
  const [texto, setTexto] = useState(rascunho?.texto ?? '')
  const [spoiler, setSpoiler] = useState(rascunho?.spoiler ?? false)
  const [daLoja, setDaLoja] = useState<string[]>([])
  const nome = jogo.trim()
  const daBiblioteca = useMemo(() => [...new Set(jogos.map((j) => j.nome))].sort((a, b) => a.localeCompare(b, localidade())), [jogos])
  const mudouOJogo = nome !== (rascunho?.jogo ?? '')

  useEffect(() => {
    if (!mudouOJogo || nome.length < MENOR_BUSCA) return
    let atual = true
    const prazo = setTimeout(() => void procurar(nome).then((achados) => atual && setDaLoja(achados.map((j) => j.nome))), ESPERA_DA_BUSCA_MS)
    return () => {
      atual = false
      clearTimeout(prazo)
    }
  }, [nome, mudouOJogo])

  /** O número na loja dá a capa, também aos jogos que não vieram da Steam. */
  const acharNaSteam = async (): Promise<Pick<Rascunho, 'jogo' | 'appId'>> => {
    if (rascunho && !mudouOJogo && (rascunho.id || rascunho.appId)) return { jogo: rascunho.jogo, appId: rascunho.appId }
    const meu = acharJogo(jogos, { nome, appId: null })
    if (meu?.origem === 'steam') return { jogo: meu.nome, appId: meu.id.slice(PREFIXO_STEAM.length) }
    const igual = (await procurar(nome)).find((j) => chaveDoJogo(j.nome) === chaveDoJogo(nome))
    return { jogo: meu?.nome ?? igual?.nome ?? nome, appId: igual?.appId ?? null }
  }
  const salvar = async (): Promise<Resultado> => {
    if (!situacao) return { ok: false, erro: t('Escolha a situação do jogo.') }
    const resposta = await window.kymera.backlog.escrever(rascunho?.id ?? null, { ...(await acharNaSteam()), situacao, texto: texto.trim(), spoiler, dia })
    if (resposta.ok) aoSalvar()
    return resposta
  }
  return (
    <Dialogo titulo={rascunho?.id ? t('Editar registro') : t('Registrar no backlog')} confirmar={t('Salvar')} aoConfirmar={salvar} aoFechar={aoFechar}>
      <div className="escrever-no-backlog">
        <label className="campo">
          {t('Jogo')}
          <input
            list="jogos-do-backlog"
            value={jogo}
            onChange={(e) => setJogo(e.target.value)}
            placeholder={t('Da sua biblioteca, ou outro')}
            maxLength={120}
            autoComplete="off"
            required
            autoFocus={!rascunho}
          />
          <datalist id="jogos-do-backlog">
            {[...new Set([...daBiblioteca, ...daLoja])].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <div className="situacoes-do-backlog" role="group" aria-label={t('Situação')}>
          {SITUACOES_DO_BACKLOG.map((s) => {
            const { nome, icone: Icone } = SITUACOES[s]
            return (
              <button key={s} type="button" className={s} aria-pressed={situacao === s} onClick={() => setSituacao(s)}>
                <Icone aria-hidden size={18} />
                {nome}
              </button>
            )
          })}
        </div>
        <label className="campo">
          {t('Data')}
          <input type="date" value={dia} min="1970-01-01" max={paraData(new Date())} onChange={(e) => setDia(e.target.value)} required />
        </label>
        <label className="campo">
          {t('Escreva sobre o jogo (opcional)')}
          <textarea rows={4} maxLength={LETRAS_NO_BACKLOG} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <label className="com-chave">
          <input type="checkbox" role="switch" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} />
          {t('Conta algo da história (spoiler)')}
        </label>
        <p className="dica">{t('Seus amigos podem ler, a não ser que você esconda o backlog em Configurações. O que você marca aqui não muda suas conquistas nem o seu nível.')}</p>
      </div>
    </Dialogo>
  )
}

/** Na página de um jogo, escreve sobre ele sem sair dali. */
export function BotaoDoBacklog({ jogo, appId }: Pick<Rascunho, 'jogo' | 'appId'>) {
  const [aberto, setAberto] = useState(false)
  const [feito, setFeito] = useState(false)
  return (
    <>
      <button type="button" className="secundario" onClick={() => setAberto(true)}>
        {feito ? <Check aria-hidden size={18} /> : <NotebookPen aria-hidden size={18} />}
        {feito ? t('Registrado no backlog') : t('Registrar no backlog')}
      </button>
      {aberto && <EscreverNoBacklog rascunho={{ jogo, appId }} aoSalvar={() => setFeito(true)} aoFechar={() => setAberto(false)} />}
    </>
  )
}
