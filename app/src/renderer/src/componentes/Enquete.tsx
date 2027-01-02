import { ChartBarBig, Check, Plus, Smile, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  LETRAS_NA_OPCAO,
  LETRAS_NA_PERGUNTA,
  OPCOES_NA_ENQUETE,
  type EnqueteNova,
  type MensagemNaTela,
  type PessoaNaTela,
  type Resultado
} from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { contar, formatarMomento } from '../formato'
import type { Lugar } from '../mensagens'
import { Dialogo } from './Dialogo'
import { EscolherEmoji } from './EscolherEmoji'
import { Foto } from './ListaAmigos'
import { Menu } from './Menu'
import { NomeDaPessoa } from './Verificado'

/** Os prazos do Discord, em horas. */
const PRAZOS: [number, string][] = [
  [1, t('1 hora')],
  [4, t('4 horas')],
  [8, t('8 horas')],
  [24, t('24 horas')],
  [72, t('3 dias')],
  [168, t('1 semana')],
  [336, t('2 semanas')]
]
/** Um relógio do navegador não espera mais do que isto. */
const ESPERA_MAXIMA_MS = 24 * 60 * 60_000

interface Props {
  mensagem: MensagemNaTela
  acoes: NonNullable<Lugar['enquetes']>
  /** A pessoa não pode votar agora. */
  parada: boolean
  aoFalhar: (erro: string) => void
}

/** A votação de uma mensagem. Os resultados aparecem depois do voto, ou quando a pessoa pede. */
export function Enquete({ mensagem, acoes, parada, aoFalhar }: Props) {
  const { varias, acabaEm, opcoes, pessoas } = mensagem.enquete!
  const meus = opcoes.flatMap((o, i) => (o.minha ? [i] : []))
  const [marcadas, setMarcadas] = useState<number[]>([])
  const [vendo, setVendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [votos, setVotos] = useState<number | null>(null)
  const [encerrando, setEncerrando] = useState(false)
  const [agora, setAgora] = useState(Date.now)
  const falta = Date.parse(acabaEm) - agora
  const acabou = mensagem.enquete!.acabou || falta <= 0
  useEffect(() => {
    if (acabou) return
    const relogio = setTimeout(() => setAgora(Date.now()), Math.min(falta + 500, ESPERA_MAXIMA_MS))
    return () => clearTimeout(relogio)
  }, [acabou, falta])

  const votar = async (quais: number[]) => {
    setEnviando(true)
    const resultado = await acoes.votar(mensagem.id, quais)
    setEnviando(false)
    if (!resultado.ok) return aoFalhar(resultado.erro)
    setMarcadas([])
    setVendo(false)
  }
  const mostra = acabou || parada || meus.length > 0 || vendo
  const total = opcoes.reduce((soma, o) => soma + o.votos, 0)
  const maior = Math.max(...opcoes.map((o) => o.votos))
  return (
    <section className="enquete" aria-label={t('Enquete: {pergunta}', { pergunta: mensagem.texto })}>
      <strong>{mensagem.texto}</strong>
      <small>{acabou ? t('Enquete encerrada') : varias ? t('Escolha uma ou mais respostas') : t('Escolha uma resposta')}</small>
      <ul>
        {opcoes.map(({ texto, emoji, votos, minha }, i) => {
          const parte = total === 0 ? 0 : Math.round((votos / total) * 100)
          return (
            <li key={i}>
              {mostra ? (
                <button
                  type="button"
                  className={`resposta${minha ? ' minha' : ''}${acabou && votos > 0 && votos === maior ? ' venceu' : ''}`}
                  title={t('Ver quem votou')}
                  onClick={() => setVotos(i)}
                >
                  <span className="barra-de-votos" style={{ width: `${parte}%` }} />
                  {emoji && <span>{emoji}</span>}
                  <span>{texto}</span>
                  {minha && <Check role="img" aria-label={t('O seu voto')} size={18} />}
                  <small>
                    {contar(votos, t('voto'), t('votos'))} · {parte}%
                  </small>
                </button>
              ) : (
                <label className="resposta">
                  {emoji && <span>{emoji}</span>}
                  <span>{texto}</span>
                  <input
                    type={varias ? 'checkbox' : 'radio'}
                    name={`enquete-${mensagem.id}`}
                    checked={marcadas.includes(i)}
                    onChange={() => setMarcadas((m) => (!varias ? [i] : m.includes(i) ? m.filter((x) => x !== i) : [...m, i]))}
                  />
                </label>
              )}
            </li>
          )
        })}
      </ul>
      <footer>
        <span title={formatarMomento(acabaEm)}>
          {contar(pessoas, t('pessoa votou'), t('pessoas votaram'))}
          {!acabou && ` · ${t('acaba {quando}', { quando: formatarQuandoAcaba(falta) })}`}
        </span>
        {!acabou && mensagem.minha && (
          <button type="button" onClick={() => setEncerrando(true)}>
            {t('Encerrar')}
          </button>
        )}
        {!acabou && !parada && meus.length > 0 && (
          <button type="button" disabled={enviando} onClick={() => void votar([])}>
            {t('Tirar o voto')}
          </button>
        )}
        {!acabou && !parada && meus.length === 0 && (
          <>
            <button type="button" onClick={() => setVendo(!vendo)}>
              {vendo ? t('Voltar') : t('Ver resultados')}
            </button>
            {!vendo && (
              <button type="button" className="votar" disabled={enviando || marcadas.length === 0} onClick={() => void votar(marcadas)}>
                {t('Votar')}
              </button>
            )}
          </>
        )}
      </footer>
      {votos !== null && <QuemVotou mensagem={mensagem} opcao={votos} acoes={acoes} aoFechar={() => setVotos(null)} />}
      {encerrando && (
        <Dialogo titulo={t('Encerrar a enquete?')} confirmar={t('Encerrar')} aoConfirmar={() => acoes.encerrar(mensagem.id)} aoFechar={() => setEncerrando(false)}>
          <p>{t('Ninguém mais vota, e o resultado fica na conversa.')}</p>
        </Dialogo>
      )}
    </section>
  )
}

function formatarQuandoAcaba(falta: number): string {
  const minutos = Math.ceil(falta / 60_000)
  if (minutos < 60) return t('em {quanto}', { quanto: contar(Math.max(minutos, 1), t('minuto'), t('minutos')) })
  if (minutos < 24 * 60) return t('em {quanto}', { quanto: contar(Math.round(minutos / 60), t('hora'), t('horas')) })
  return t('em {quanto}', { quanto: contar(Math.round(minutos / (24 * 60)), t('dia'), t('dias')) })
}

function QuemVotou({ mensagem, opcao, acoes, aoFechar }: { mensagem: MensagemNaTela; opcao: number; acoes: Props['acoes']; aoFechar: () => void }) {
  const [lido, setLido] = useState<{ pessoas: PessoaNaTela[] } | { erro: string } | null>(null)
  useEffect(() => {
    let atual = true
    void acoes.verVotos(mensagem.id, opcao).then((r) => atual && setLido(r.ok ? { pessoas: r.pessoas } : { erro: r.erro }))
    return () => {
      atual = false
    }
  }, [mensagem.id, opcao])
  const { texto, emoji } = mensagem.enquete!.opcoes[opcao]!
  return (
    <Dialogo titulo={[emoji, texto].filter(Boolean).join(' ')} confirmar={null} comX aoFechar={aoFechar}>
      {!lido && <p role="status">{t('Buscando os votos…')}</p>}
      {lido && 'erro' in lido && <p role="alert">{lido.erro}</p>}
      {lido && 'pessoas' in lido && (lido.pessoas.length === 0 ? <p>{t('Ninguém votou nesta resposta.')}</p> : (
        <ul className="quem-votou">
          {lido.pessoas.map((p) => (
            <li key={p.id}>
              <Foto pessoa={p} />
              <NomeDaPessoa pessoa={p} />
            </li>
          ))}
        </ul>
      ))}
    </Dialogo>
  )
}

interface OpcaoEscrita {
  chave: number
  texto: string
  emoji: string | null
}
const vazia = (chave: number): OpcaoEscrita => ({ chave, texto: '', emoji: null })

export function BotaoDaEnquete({ aoCriar }: { aoCriar: (pergunta: string, enquete: EnqueteNova) => Promise<Resultado> }) {
  const [criando, setCriando] = useState(false)
  return (
    <>
      <button type="button" className="icone" aria-label={t('Criar enquete')} title={t('Criar enquete')} onClick={() => setCriando(true)}>
        <ChartBarBig aria-hidden size={24} />
      </button>
      {criando && <DialogoDaEnquete aoCriar={aoCriar} aoFechar={() => setCriando(false)} />}
    </>
  )
}

function DialogoDaEnquete({ aoCriar, aoFechar }: { aoCriar: (pergunta: string, enquete: EnqueteNova) => Promise<Resultado>; aoFechar: () => void }) {
  const [pergunta, setPergunta] = useState('')
  const [opcoes, setOpcoes] = useState([vazia(0), vazia(1)])
  const [horas, setHoras] = useState(24)
  const [varias, setVarias] = useState(false)
  const mudar = (chave: number, mudanca: Partial<OpcaoEscrita>) => setOpcoes((l) => l.map((o) => (o.chave === chave ? { ...o, ...mudanca } : o)))
  const confirmar = async (): Promise<Resultado> => {
    const escritas = opcoes.map(({ texto, emoji }) => ({ texto: texto.trim(), emoji })).filter((o) => o.texto)
    if (!pergunta.trim() || escritas.length < 2) return { ok: false, erro: t('Escreva a pergunta e pelo menos duas respostas.') }
    return aoCriar(pergunta.trim(), { opcoes: escritas, varias, horas })
  }
  return (
    <Dialogo titulo={t('Criar enquete')} confirmar={t('Publicar')} aoConfirmar={confirmar} aoFechar={aoFechar}>
      <label className="campo">
        {t('Pergunta')}
        <input autoFocus value={pergunta} maxLength={LETRAS_NA_PERGUNTA} placeholder={t('O que você quer perguntar?')} onChange={(e) => setPergunta(e.target.value)} />
      </label>
      <fieldset className="opcoes-da-enquete">
        <legend>{t('Respostas')}</legend>
        {opcoes.map(({ chave, texto, emoji }, i) => (
          <div key={chave}>
            <Menu nome={t('Emoji da resposta {n}', { n: i + 1 })} solto icone={emoji ? <span className="emoji-da-opcao">{emoji}</span> : <Smile aria-hidden size={20} />}>
              <EscolherEmoji aoEscolher={(novo) => mudar(chave, { emoji: novo })} />
            </Menu>
            <input value={texto} maxLength={LETRAS_NA_OPCAO} aria-label={t('Resposta {n}', { n: i + 1 })} placeholder={t('Resposta {n}', { n: i + 1 })} onChange={(e) => mudar(chave, { texto: e.target.value })} />
            {opcoes.length > 2 && (
              <button type="button" className="icone" aria-label={t('Tirar a resposta {n}', { n: i + 1 })} title={t('Tirar')} onClick={() => setOpcoes((l) => l.filter((o) => o.chave !== chave))}>
                <Trash2 aria-hidden size={18} />
              </button>
            )}
          </div>
        ))}
        {opcoes.length < OPCOES_NA_ENQUETE && (
          <button type="button" className="secundario" onClick={() => setOpcoes((l) => [...l, vazia(Math.max(...l.map((o) => o.chave)) + 1)])}>
            <Plus aria-hidden size={18} />
            {t('Mais uma resposta')}
          </button>
        )}
      </fieldset>
      <label className="campo">
        {t('Duração')}
        <select value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
          {PRAZOS.map(([h, nome]) => (
            <option key={h} value={h}>
              {nome}
            </option>
          ))}
        </select>
      </label>
      <label className="varias-respostas">
        <input type="checkbox" checked={varias} onChange={(e) => setVarias(e.target.checked)} />
        {t('Aceitar mais de uma resposta por pessoa')}
      </label>
    </Dialogo>
  )
}
