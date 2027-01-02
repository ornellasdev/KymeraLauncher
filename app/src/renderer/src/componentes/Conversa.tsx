import { AtSign, Crown, Flag, ImagePlus, ListChecks, LoaderCircle, Pencil, Pin, PinOff, Plus, Reply, SendHorizontal, Smile, SmilePlus, Trash2, X } from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { IMAGENS_POR_MENSAGEM, resumir } from '../../../compartilhado/anexos'
import { APAGADAS_DE_UMA_VEZ, LETRAS_POR_MENSAGEM, type EnqueteNova, type GifNaTela, type MensagemNaTela, type Papel, type Resultado, type SituacaoNaTela } from '../../../compartilhado/api'
import { convitesNoTexto } from '../../../compartilhado/convite'
import { marcarSelecao, type MarcaDoEstilo } from '../../../compartilhado/formatacao'
import { codificar, decodificar } from '../../../compartilhado/mencoes'
import { partidasNoTexto } from '../../../compartilhado/partida'
import { guardarImagens, prepararImagem, type ImagemPronta } from '../imagens'
import { contar, formatarMomento } from '../formato'
import {
  citadosEm,
  corDoNome,
  formatarDia,
  formatarHora,
  mudarReacao,
  receberAntigas,
  receberNovas,
  separar,
  type Historico,
  type Lugar,
  type OpcaoDeMencao
} from '../mensagens'
import { useAnexos } from '../useAnexos'
import { usePessoa } from '../useConta'
import { useProtecao } from '../useProtecao'
import { COMANDO_DO_GIF, COMANDOS_DE_TEXTO, lerComando, type Comando } from '../comandos'
import { useAtalho } from '../atalhos'
import { AnexosDaMensagem, ImagensEscolhidas } from './Anexos'
import { BarraDeFormatacao, estiloDoAtalho } from './BarraDeFormatacao'
import { BotaoDaEnquete, Enquete } from './Enquete'
import { ListaDeComandos, ListaDeMencoes, TextoDaMensagem, useComandos, useMencoes } from './Mencoes'
import { CartaoDoConvite } from './Convites'
import { PartidaDoLink } from './Partidas'
import { Dialogo } from './Dialogo'
import { EscolherEmoji } from './EscolherEmoji'
import { EscolherGif } from './EscolherGif'
import { Foto } from './ListaAmigos'
import { NomeDaPessoa } from './Verificado'
import { Menu } from './Menu'
import { t } from '../../../compartilhado/idioma'

/** Mensagem que ainda não chegou ao servidor. */
interface Pendente {
  chave: string
  texto: string
  imagens: ImagemPronta[]
  gif?: GifNaTela
  /** A mensagem respondida. */
  resposta?: MensagemNaTela
  /** Chama quem escreveu a mensagem respondida. */
  avisar?: boolean
  erro: string | null
}

/** Cada convite é uma consulta ao servidor. */
const CONVITES_POR_MENSAGEM = 3
/** Até onde voltar no histórico para achar uma mensagem fixada ou buscada: mil mensagens. */
const PAGINAS_ATE_A_MENSAGEM = 20
const RECADO_MS = 6_000

/** O que a pessoa escreveu e não enviou, em cada lugar. */
const rascunhos = new Map<string, string>()
/** E as imagens que ela escolheu. */
const rascunhosDeImagens = new Map<string, ImagemPronta[]>()

/** Limpa os rascunhos ao sair ou trocar de conta. */
export function limparRascunhos(): void {
  rascunhos.clear()
  rascunhosDeImagens.clear()
}

/** O que se sabe agora de quem escreveu. */
export interface QuemEscreveu {
  estado?: SituacaoNaTela['estado']
  papel?: Papel
  /** Do cargo. */
  cor?: string | null
}

interface Props {
  lugar: Lugar
  novas: number
  /** Mostra a situação de cada pessoa ao lado da mensagem, e a coroa de quem é dono. */
  quem?: (id: string) => QuemEscreveu | undefined
  /** Leva a esta mensagem. Um objeto novo leva de novo. */
  alvo?: { id: number } | null
  /** Quem dá para chamar com @. */
  chamaveis?: OpcaoDeMencao[]
  /** Os comandos deste lugar, além dos que valem em todos. */
  comandos?: Comando[]
  /** Botões ao lado do campo de escrever. */
  acoes?: ReactNode
  aoFalhar: (erro: string) => void
}

/** Mensagens e o campo de escrever. Quem usa troca a `key` ao trocar de lugar. */
export function Conversa({ lugar, novas, quem, alvo: pedida, chamaveis, comandos: doLugar, acoes, aoFalhar }: Props) {
  const eu = usePessoa()
  const protecao = useProtecao()
  /** Mensagens de pessoas bloqueadas que a pessoa quis ver mesmo assim. */
  const [reveladas, setReveladas] = useState<ReadonlySet<number>>(new Set())
  const [historico, setHistorico] = useState<Historico | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const [texto, setTexto] = useState(rascunhos.get(lugar.id) ?? '')
  const recebe = useAnexos()
  const anexos = { imagens: recebe.imagens && !lugar.semImagens && !lugar.mudo, gifs: recebe.gifs && !lugar.semImagens }
  const [imagens, setImagens] = useState(rascunhosDeImagens.get(lugar.id) ?? [])
  const [preparando, setPreparando] = useState(false)
  /** Por que uma imagem escolhida não entrou. */
  const [recusa, setRecusa] = useState<string | null>(null)
  /** Há um arquivo em cima da conversa, para soltar. */
  const [soltando, setSoltando] = useState(false)
  const [subindo, setSubindo] = useState(false)
  const [apagando, setApagando] = useState<MensagemNaTela | null>(null)
  const [respondendo, setRespondendo] = useState<MensagemNaTela | null>(null)
  const [avisar, setAvisar] = useState(true)
  /** A mensagem que está no campo, e o rascunho que estava nele antes. */
  const [editando, setEditando] = useState<{ mensagem: MensagemNaTela; antes: string } | null>(null)
  const [salvando, setSalvando] = useState(false)
  /** As marcadas para apagar de uma vez. Nulo fora desse modo. */
  const [marcadas, setMarcadas] = useState<ReadonlySet<number> | null>(null)
  const [ultimaMarcada, setUltimaMarcada] = useState<number | null>(null)
  const [apagandoVarias, setApagandoVarias] = useState(false)
  /** O que um comando acabou de fazer. */
  const [recado, setRecado] = useState<string | null>(null)
  const [buscaDoGif, setBuscaDoGif] = useState('')
  /** Há um trecho selecionado no campo, para formatar. */
  const [selecionou, setSelecionou] = useState(false)
  /** A mensagem para onde ir: a que outra parte da tela pediu, ou a original de uma resposta. */
  const [alvo, setAlvo] = useState(pedida)
  useEffect(() => void (pedida && setAlvo(pedida)), [pedida])
  /** Mensagem a que a pessoa acabou de ir. */
  const [achada, setAchada] = useState<number | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  const arquivo = useRef<HTMLInputElement>(null)
  const formulario = useRef<HTMLFormElement>(null)
  const pedido = useRef(0)
  /** O lugar é montado de novo a cada desenho, mas leva sempre às mesmas mensagens. */
  const aqui = useRef(lugar)
  aqui.current = lugar

  const carregar = useCallback(async () => {
    const vez = ++pedido.current
    const resultado = await aqui.current.ler()
    // Uma resposta atrasada traria de volta o que já mudou.
    if (vez !== pedido.current) return
    if (!resultado.ok) return setErro(resultado.erro)
    setErro(null)
    setHistorico((antes) => receberNovas(antes, resultado.mensagens))
  }, [])

  useEffect(() => {
    void carregar()
    return aqui.current.ouvir(() => void carregar())
  }, [carregar])

  const ultima = historico?.mensagens.at(-1)?.id
  useEffect(() => {
    if (novas === 0 || ultima === undefined) return
    const marcar = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) void aqui.current.marcarLida(ultima)
    }
    marcar()
    window.addEventListener('focus', marcar)
    return () => window.removeEventListener('focus', marcar)
  }, [novas, ultima])

  const mensagens = historico?.mensagens ?? []
  const irAoFim = () => lista.current?.scrollTo({ top: 0 })

  const mandar = async (pendente: Pendente) => {
    const { chave, texto, imagens, gif, resposta, avisar } = pendente
    setPendentes((p) => [...p.filter((x) => x.chave !== chave), { ...pendente, erro: null }])
    irAoFim()
    const guardadas = await guardarImagens(imagens)
    const resultado = guardadas.ok
      ? await lugar.enviar(
          {
            texto,
            ...(imagens.length > 0 && { imagens: guardadas.ids }),
            ...(gif && { gif }),
            ...(resposta && { resposta: resposta.id, avisar })
          },
          chave
        )
      : guardadas
    if (!resultado.ok) {
      return setPendentes((p) => p.map((x) => (x.chave === chave ? { ...x, erro: resultado.erro } : x)))
    }
    setPendentes((p) => p.filter((x) => x.chave !== chave))
    setHistorico((h) => {
      if (!h || h.mensagens.some((m) => m.id === resultado.id)) return h
      const anterior = h.mensagens.at(-1)
      const nova = {
        id: resultado.id,
        minha: true,
        texto,
        em: new Date().toISOString(),
        ...(imagens.length > 0 && { imagens: imagens.map((i) => i.tela) }),
        ...(gif && { gif }),
        ...(chamaveis && { citados: citadosEm(chamaveis) }),
        ...(resposta && { resposta: resumirResposta(resposta) }),
        // Dá para reagir e fixar logo, onde as outras também deixam.
        ...(anterior?.reacoes && { reacoes: [] }),
        ...(anterior?.fixada !== undefined && { fixada: false })
      }
      return { ...h, mensagens: [...h.mensagens, nova] }
    })
  }

  const escrever = (valor: string) => {
    setTexto(valor)
    rascunhos.set(lugar.id, valor)
  }
  /** Ao editar, o rascunho da mensagem nova fica como estava. */
  const mudarTexto = (valor: string) => (editando ? setTexto(valor) : escrever(valor))
  const mencoes = useMencoes(campo, texto, chamaveis, mudarTexto)
  const comandos = [...(anexos.gifs ? [COMANDO_DO_GIF] : []), ...(doLugar ?? []), ...COMANDOS_DE_TEXTO]
  const listaDeComandos = useComandos(campo, texto, editando ? [] : comandos, mudarTexto)
  const digitado = editando ? null : lerComando(texto, comandos)
  useEffect(() => {
    if (recado === null) return
    const prazo = setTimeout(() => setRecado(null), RECADO_MS)
    return () => clearTimeout(prazo)
  }, [recado])
  const formatar = (estilo: MarcaDoEstilo) => {
    const { selectionStart, selectionEnd } = campo.current!
    const novo = marcarSelecao(texto, selectionStart, selectionEnd, estilo)
    if (novo.texto.length > LETRAS_POR_MENSAGEM) return
    flushSync(() => mudarTexto(novo.texto))
    campo.current!.focus()
    campo.current!.setSelectionRange(novo.de, novo.ate)
    setSelecionou(novo.de < novo.ate)
  }
  /** Abre ou fecha um dos quadros do campo de escrever, como quem clica no botão dele. */
  const apertar = (nome: string): boolean => {
    const botao = formulario.current?.offsetParent ? formulario.current.querySelector<HTMLButtonElement>(`button[aria-label="${nome}"]`) : null
    if (!botao || botao.disabled) return false
    botao.click()
    return true
  }
  const rolar = (sentido: 1 | -1): boolean => {
    if (!lista.current?.offsetParent) return false
    lista.current.scrollBy({ top: sentido * lista.current.clientHeight * 0.8 })
    return true
  }
  useAtalho('emojis', () => apertar('Emojis'))
  useAtalho('gifs', () => apertar('GIFs'))
  useAtalho('imagem', () => apertar(t('Colocar imagens')))
  useAtalho('subir', () => rolar(-1))
  useAtalho('descer', () => rolar(1))
  useAtalho('canal-lido', () => {
    if (!lista.current?.offsetParent || ultima === undefined) return false
    irAoFim()
    if (novas > 0) void aqui.current.marcarLida(ultima)
  })
  useEffect(() => {
    // Quem começa a escrever sem clicar em nada escreve no campo, como no Discord.
    const comecar = (e: globalThis.KeyboardEvent) => {
      if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
      if (document.activeElement !== document.body || !campo.current?.offsetParent || document.querySelector('dialog[open]')) return
      campo.current.focus()
    }
    window.addEventListener('keydown', comecar)
    return () => window.removeEventListener('keydown', comecar)
  }, [])
  /** Os nomes escolhidos na lista valem antes dos outros iguais. */
  const comCodigos = (escrito: string) => (chamaveis ? codificar(escrito, [...mencoes.escolhidas.current.toReversed(), ...chamaveis.filter((o) => o.tipo !== 'todos')]) : escrito)
  const responder = (mensagem: MensagemNaTela) => {
    pararDeEditar()
    setRespondendo(mensagem)
    setAvisar(true)
    campo.current?.focus()
  }
  const editar = (mensagem: MensagemNaTela) => {
    const { texto: escrito, citaveis } = lugar.tipo === 'canal' ? decodificar(mensagem.texto, mensagem.citados) : { texto: mensagem.texto, citaveis: [] }
    mencoes.escolhidas.current.push(...citaveis.map((c) => ({ ...c, tipo: 'pessoa' as const })))
    setRespondendo(null)
    setEditando({ mensagem, antes: editando?.antes ?? texto })
    // O rascunho guardado continua sendo o da mensagem nova.
    setTexto(escrito)
    campo.current?.focus()
    requestAnimationFrame(() => campo.current?.setSelectionRange(escrito.length, escrito.length))
  }
  const pararDeEditar = () => {
    if (!editando) return
    setEditando(null)
    setTexto(editando.antes)
  }
  const salvarEdicao = async () => {
    const { mensagem } = editando!
    const novo = comCodigos(texto.trim())
    if (novo.length > LETRAS_POR_MENSAGEM) return aoFalhar(t('A mensagem ficou comprida demais. Cada menção conta como cerca de 40 letras.'))
    if (!novo && !mensagem.imagens && !mensagem.gif) return setApagando(mensagem)
    if (novo === mensagem.texto) return pararDeEditar()
    setSalvando(true)
    const resultado = await lugar.editar(mensagem.id, novo)
    setSalvando(false)
    if (!resultado.ok) return aoFalhar(resultado.erro)
    setHistorico((h) => h && { ...h, mensagens: h.mensagens.map((m) => (m.id === mensagem.id ? { ...m, texto: novo, editadaEm: new Date().toISOString(), ...(chamaveis && { citados: citadosEm(chamaveis) }) } : m)) })
    pararDeEditar()
    void carregar()
  }
  const publicarEnquete = async (pergunta: string, enquete: EnqueteNova): Promise<Resultado> => {
    const resultado = await lugar.enviar({ texto: pergunta, enquete }, crypto.randomUUID())
    if (!resultado.ok) return resultado
    await carregar()
    irAoFim()
    return { ok: true }
  }
  const marcar = (id: number, ate: boolean) => {
    const novas = new Set(marcadas)
    const ids = mensagens.map((m) => m.id)
    const [de, a] = [ids.indexOf(ultimaMarcada ?? id), ids.indexOf(id)].sort((x, y) => x - y) as [number, number]
    // Com Shift, todas desde a última marcada.
    if (ate && de >= 0) for (const outro of ids.slice(de, a + 1)) novas.add(outro)
    else if (!novas.delete(id)) novas.add(id)
    if (novas.size > APAGADAS_DE_UMA_VEZ) return aoFalhar(t('Dá para apagar até {maximo} mensagens de uma vez.', { maximo: APAGADAS_DE_UMA_VEZ }))
    setUltimaMarcada(id)
    setMarcadas(novas)
  }
  const marcarParaBaixo = () => {
    const primeira = Math.min(...marcadas!)
    setMarcadas(new Set(mensagens.map((m) => m.id).filter((id) => id >= primeira).slice(0, APAGADAS_DE_UMA_VEZ)))
  }
  const enviar = (evento?: FormEvent) => {
    evento?.preventDefault()
    // O formulário de um diálogo aberto daqui também chega a este.
    if (salvando || (evento && evento.target !== evento.currentTarget)) return
    if (editando) return void salvarEdicao()
    const limpo = comCodigos(texto.trim())
    if (limpo.length > LETRAS_POR_MENSAGEM) return aoFalhar(t('A mensagem ficou comprida demais. Cada menção conta como cerca de 40 letras.'))
    if (preparando || (!limpo && imagens.length === 0)) return
    if (digitado) return rodar(digitado.comando, comCodigos(digitado.escrito))
    escrever('')
    escolher([])
    setRespondendo(null)
    void mandar({ chave: crypto.randomUUID(), texto: limpo, imagens, erro: null, ...(respondendo && { resposta: respondendo, avisar }) })
  }
  const rodar = (comando: Comando, escrito: string) => {
    if (comando.precisa && !escrito) return aoFalhar(t('Falta escrever depois do comando: {exemplo}', { exemplo: `/${comando.nome} ${comando.depois}` }))
    if (comando.mensagem) {
      const pronta = comando.mensagem(escrito)
      if (pronta.length > LETRAS_POR_MENSAGEM) return aoFalhar(t('A mensagem ficou comprida demais. Cada menção conta como cerca de 40 letras.'))
      escrever('')
      escolher([])
      setRespondendo(null)
      return void mandar({ chave: crypto.randomUUID(), texto: pronta, imagens, erro: null, ...(respondendo && { resposta: respondendo, avisar }) })
    }
    const antes = texto
    escrever('')
    void comando
      .fazer!(escrito, {
        abrirGifs: (busca) => {
          setBuscaDoGif(busca)
          apertar('GIFs')
        },
        abrirEnquete: () => void apertar(t('Criar enquete')),
        limpar: (quantas) => {
          const ids = mensagens.slice(quantas === null ? mensagens.length : -Math.min(quantas, APAGADAS_DE_UMA_VEZ)).map((m) => m.id)
          setMarcadas(new Set(ids))
          setUltimaMarcada(null)
          if (ids.length > 0) setApagandoVarias(true)
        }
      })
      ?.then((resultado) => {
        if (resultado.ok) return setRecado(resultado.recado ?? null)
        aoFalhar(resultado.erro)
        // O que a pessoa escreveu volta, se ela ainda não escreveu outra coisa.
        if (!rascunhos.get(lugar.id)) escrever(antes)
      })
  }
  const escolher = (novas: ImagemPronta[]) => {
    setImagens(novas)
    setRecusa(null)
    rascunhosDeImagens.set(lugar.id, novas)
  }
  const juntarImagens = async (arquivos: File[]) => {
    if (preparando || arquivos.length === 0) return
    const cabem = IMAGENS_POR_MENSAGEM - imagens.length
    let erro = arquivos.length > cabem ? t('Uma mensagem leva até {maximo} imagens.', { maximo: IMAGENS_POR_MENSAGEM }) : null
    setRecusa(null)
    setPreparando(true)
    const novas: ImagemPronta[] = []
    for (const arquivo of arquivos.slice(0, cabem)) {
      const resultado = await prepararImagem(arquivo)
      if (resultado.ok) novas.push(resultado.imagem)
      else erro = resultado.erro
    }
    setPreparando(false)
    const atuais = rascunhosDeImagens.get(lugar.id) ?? []
    escolher([...atuais, ...novas].slice(0, IMAGENS_POR_MENSAGEM))
    setRecusa(erro)
    campo.current?.focus()
  }
  const aoColar = (evento: ClipboardEvent) => {
    const { files, types } = evento.clipboardData
    // Um trecho copiado de uma página ou planilha leva o texto e uma imagem dele. Vale o texto.
    if (!anexos.imagens || editando || files.length === 0 || types.includes('text/plain')) return
    evento.preventDefault()
    void juntarImagens([...files])
  }
  const temArquivo = (evento: DragEvent) => anexos.imagens && !editando && evento.dataTransfer.types.includes('Files')
  const aoArrastar = (evento: DragEvent) => {
    if (!temArquivo(evento)) return
    evento.preventDefault()
    setSoltando(true)
  }
  const aoSoltar = (evento: DragEvent) => {
    if (!temArquivo(evento)) return
    evento.preventDefault()
    setSoltando(false)
    void juntarImagens([...evento.dataTransfer.files])
  }
  const aoTeclar = (evento: KeyboardEvent) => {
    if (mencoes.aoTeclar(evento) || listaDeComandos.aoTeclar(evento)) return
    const estilo = estiloDoAtalho(evento)
    if (estilo) {
      // Sem nada selecionado, Ctrl + U continua mostrando os membros.
      evento.preventDefault()
      evento.stopPropagation()
      return formatar(estilo)
    }
    if (evento.key === 'Escape' && (editando || respondendo)) {
      evento.preventDefault()
      evento.stopPropagation()
      pararDeEditar()
      return setRespondendo(null)
    }
    // Como no Discord, a seta para cima no campo vazio edita a última da própria pessoa.
    const minha = evento.key === 'ArrowUp' && !evento.ctrlKey && !evento.altKey && texto === '' && !editando && mensagens.findLast((m) => m.minha && !m.enquete)
    if (minha) {
      evento.preventDefault()
      return editar(minha)
    }
    // No teclado do celular, Enter pula a linha, como nos outros aplicativos de conversa.
    if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    evento.preventDefault()
    enviar()
  }
  /** O emoji entra onde a pessoa estava escrevendo. */
  const porEmoji = (emoji: string) => {
    const { selectionStart, selectionEnd } = campo.current!
    const novo = texto.slice(0, selectionStart) + emoji + texto.slice(selectionEnd)
    if (novo.length > LETRAS_POR_MENSAGEM) return
    mudarTexto(novo)
    campo.current!.focus()
    requestAnimationFrame(() => campo.current?.setSelectionRange(selectionStart + emoji.length, selectionStart + emoji.length))
  }

  const verAntigas = useCallback(async (antes: number) => {
    const resultado = await aqui.current.ler(antes)
    if (resultado.ok) setHistorico((h) => h && receberAntigas(h, resultado.mensagens))
    return resultado
  }, [])
  const subir = async () => {
    const primeira = historico?.mensagens[0]
    if (!primeira) return
    setSubindo(true)
    const resultado = await verAntigas(primeira.id)
    setSubindo(false)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  const primeira = historico?.mensagens[0]?.id
  const tentativas = useRef(0)
  useEffect(() => void (tentativas.current = 0), [alvo])
  useEffect(() => {
    if (!alvo || !historico) return
    const linha = lista.current?.querySelector(`[data-mensagem="${alvo.id}"]`)
    if (linha) {
      linha.scrollIntoView({ block: 'center' })
      setAchada(alvo.id)
      const prazo = setTimeout(() => setAchada(null), 2_000)
      return () => clearTimeout(prazo)
    }
    if (primeira === undefined || primeira < alvo.id || !historico.temAntigas) return aoFalhar(t('Essa mensagem não existe mais.'))
    if (tentativas.current++ >= PAGINAS_ATE_A_MENSAGEM) return aoFalhar(t('Essa mensagem está muito longe. Suba pela conversa para achá-la.'))
    void verAntigas(primeira).then((r) => r.ok || aoFalhar(r.erro))
    // Só interessa o pedido e cada página que chega.
  }, [alvo, primeira, historico === null])

  const fazer = async (acao: Promise<Resultado>) => {
    const resultado = await acao
    if (resultado.ok) return
    aoFalhar(resultado.erro)
    // O que mudou na tela antes da resposta volta ao que o servidor sabe.
    void carregar()
  }
  const reagir = (m: MensagemNaTela, emoji: string) => {
    const por = !m.reacoes?.find((r) => r.emoji === emoji)?.minha
    setHistorico((h) => h && { ...h, mensagens: h.mensagens.map((x) => (x.id === m.id ? { ...x, reacoes: mudarReacao(x.reacoes ?? [], emoji, por, eu.nome) } : x)) })
    void fazer(lugar.reagir(m.id, emoji, por))
  }

  const ultimaMinha = mensagens.at(-1)?.minha === true
  return (
    <div
      className="conversa"
      onDragOver={aoArrastar}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setSoltando(false)}
      onDrop={aoSoltar}
    >
      {/* Virada, a lista já nasce no fim e não pula quando chegam mensagens antigas. */}
      <div className="mensagens" ref={lista} tabIndex={0} role="log" aria-label={lugar.titulo}>
        <ol>
          {historico?.temAntigas && (
            <li className="meio">
              <button type="button" className="secundario" disabled={subindo} onClick={() => void subir()}>
                {t('Ver mensagens anteriores')}
              </button>
            </li>
          )}
          {historico && mensagens.length + pendentes.length === 0 && (
            <li className="meio">{t('Nenhuma mensagem ainda. Escreva a primeira.')}</li>
          )}
          {!historico && !erro && (
            <li className="meio" role="status">
              {t('Buscando as mensagens…')}
            </li>
          )}
          {mensagens.map((m, i) => {
            const { novoDia, novoBloco } = separar(mensagens[i - 1], m)
            const autor = m.minha ? { ...eu, ...m.autor } : (m.autor ?? lugar.outro)
            const { estado, papel, cor } = quem?.(autor.id) ?? {}
            if (m.bloqueada && !reveladas.has(m.id)) {
              return (
                <Fragment key={m.id}>
                  {novoDia && (
                    <li className="dia">
                      <span>{formatarDia(m.em)}</span>
                    </li>
                  )}
                  <li data-mensagem={m.id} className="mensagem escondida">
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                    <p>
                      {t('Mensagem de uma pessoa bloqueada.')}{' '}
                      <button type="button" onClick={() => setReveladas((r) => new Set(r).add(m.id))}>
                        {t('Mostrar')}
                      </button>
                    </p>
                  </li>
                </Fragment>
              )
            }
            return (
              <Fragment key={m.id}>
                {novoDia && (
                  <li className="dia">
                    <span>{formatarDia(m.em)}</span>
                  </li>
                )}
                <li
                  data-mensagem={m.id}
                  className={`mensagem${novoBloco ? ' bloco' : ''}${m.id === achada ? ' achada' : ''}${m.mencionado ? ' me-chama' : ''}${marcadas ? ' de-marcar' : ''}`}
                  tabIndex={0}
                  onClickCapture={
                    marcadas
                      ? (e) => {
                          // A caixa já muda sozinha.
                          if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
                          e.stopPropagation()
                          marcar(m.id, e.shiftKey)
                        }
                      : undefined
                  }
                >
                  {marcadas && (
                    <input type="checkbox" className="marcar" readOnly checked={marcadas.has(m.id)} aria-label={t('Marcar a mensagem de {nome}', { nome: autor.nome })} />
                  )}
                  {m.resposta && <Original mensagem={m} lugar={lugar} eu={eu.nome} aoIr={(id) => setAlvo({ id })} />}
                  {novoBloco ? (
                    <Foto key={autor.avatar} pessoa={autor} estado={estado} />
                  ) : (
                    <time dateTime={m.em}>{formatarHora(m.em)}</time>
                  )}
                  <div>
                    {novoBloco && (
                      <p className="autor">
                        <strong style={{ color: cor ?? (m.minha ? undefined : corDoNome(autor.id)) }}>
                          <NomeDaPessoa pessoa={autor} />
                        </strong>
                        {papel === 'dono' && <Crown role="img" aria-label={t('Dono do servidor')} size={16} />}
                        <time dateTime={m.em}>{formatarHora(m.em)}</time>
                      </p>
                    )}
                    {m.enquete && lugar.enquetes && <Enquete mensagem={m} acoes={lugar.enquetes} parada={lugar.castigo === true} aoFalhar={aoFalhar} />}
                    {(m.texto || m.fixada || m.editadaEm) && (
                      <div className="texto">
                        {!novoBloco && <span className="so-leitor">{autor.nome}: </span>}
                        {!(m.enquete && lugar.enquetes) && <TextoDaMensagem texto={m.texto} citados={m.citados} aTodos={m.aTodos} />}
                        {m.editadaEm && (
                          <small className="editada" title={t('Editada {quando}', { quando: formatarMomento(m.editadaEm) })}>
                            {' '}
                            {t('(editada)')}
                          </small>
                        )}
                        {m.fixada && <Pin role="img" aria-label={t('Fixada')} size={14} />}
                      </div>
                    )}
                    <AnexosDaMensagem mensagem={m} autor={autor.nome} aoRecarregar={() => void carregar()} />
                    {convitesNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                      <CartaoDoConvite key={codigo} codigo={codigo} aoFalhar={aoFalhar} />
                    ))}
                    {partidasNoTexto(m.texto).slice(0, CONVITES_POR_MENSAGEM).map((codigo) => (
                      <PartidaDoLink key={codigo} codigo={codigo} aoFalhar={aoFalhar} />
                    ))}
                    {m.reacoes && m.reacoes.length > 0 && (
                      <div className="reacoes">
                        {m.reacoes.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            aria-pressed={r.minha}
                            aria-label={`${r.emoji} ${r.quantas}`}
                            disabled={lugar.semReacoes && !r.minha}
                            title={descreverReacao(r)}
                            onClick={() => reagir(m, r.emoji)}
                          >
                            <span>{r.emoji}</span>
                            {r.quantas}
                          </button>
                        ))}
                        {!lugar.semReacoes && (
                          <Menu nome={t('Adicionar reação')} solto classe="mais-reacao" icone={<SmilePlus aria-hidden size={18} />}>
                            <EscolherEmoji aoEscolher={(emoji) => reagir(m, emoji)} />
                          </Menu>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="acoes-da-mensagem">
                    {m.reacoes && !lugar.semReacoes && (
                      <Menu nome={t('Reagir')} solto icone={<SmilePlus aria-hidden size={18} />}>
                        <EscolherEmoji aoEscolher={(emoji) => reagir(m, emoji)} />
                      </Menu>
                    )}
                    {!lugar.mudo && (
                      <button type="button" className="icone" aria-label={t('Responder mensagem')} title={t('Responder|mensagem')} onClick={() => responder(m)}>
                        <Reply aria-hidden size={18} />
                      </button>
                    )}
                    {!lugar.mudo && m.minha && !m.enquete && (
                      <button type="button" className="icone" aria-label={t('Editar mensagem')} title={t('Editar')} onClick={() => editar(m)}>
                        <Pencil aria-hidden size={18} />
                      </button>
                    )}
                    {lugar.fixar && m.fixada !== undefined && (
                      <button
                        type="button"
                        className="icone"
                        aria-label={m.fixada ? t('Soltar mensagem') : t('Fixar mensagem')}
                        title={m.fixada ? t('Soltar') : t('Fixar')}
                        onClick={() => void fazer(lugar.fixar!(m.id, !m.fixada))}
                      >
                        {m.fixada ? <PinOff aria-hidden size={18} /> : <Pin aria-hidden size={18} />}
                      </button>
                    )}
                    {protecao && !m.minha && (
                      <button
                        type="button"
                        className="icone"
                        aria-label={t('Denunciar mensagem')}
                        title={t('Denunciar')}
                        onClick={() => protecao.denunciar({ tipo: lugar.tipo, id: String(m.id), pessoa: autor })}
                      >
                        <Flag aria-hidden size={18} />
                      </button>
                    )}
                    {lugar.apagarVarias && (
                      <button
                        type="button"
                        className="icone"
                        aria-label={t('Marcar para apagar várias')}
                        title={t('Marcar para apagar várias')}
                        onClick={() => {
                          setMarcadas(new Set([m.id]))
                          setUltimaMarcada(m.id)
                        }}
                      >
                        <ListChecks aria-hidden size={18} />
                      </button>
                    )}
                    {(m.minha || lugar.apagaTodas) && (
                      <button type="button" className="icone" aria-label={t('Apagar mensagem')} title={t('Apagar')} onClick={() => setApagando(m)}>
                        <Trash2 aria-hidden size={18} />
                      </button>
                    )}
                  </div>
                </li>
              </Fragment>
            )
          })}
          {pendentes.map((p, i) => (
            <li key={p.chave} className={`mensagem pendente${i === 0 && !ultimaMinha ? ' bloco' : ''}`}>
              {i === 0 && !ultimaMinha ? <Foto pessoa={eu} /> : <span />}
              <div>
                {i === 0 && !ultimaMinha && (
                  <p className="autor">
                    <strong>
                      <NomeDaPessoa pessoa={eu} />
                    </strong>
                  </p>
                )}
                {p.texto && <div className="texto"><TextoDaMensagem texto={p.texto} citados={citadosEm(chamaveis ?? [])} aTodos={chamaveis !== undefined} /></div>}
                <AnexosDaMensagem mensagem={{ imagens: p.imagens.map((i) => i.tela), gif: p.gif }} autor={eu.nome} />
                {p.imagens.length > 0 && !p.erro && (
                  <p className="enviando" role="status">
                    <LoaderCircle aria-hidden size={16} className="roda" />
                    {t('Enviando…')}
                  </p>
                )}
                {p.erro && (
                  <div className="falha" role="alert">
                    <span>{p.erro}</span>
                    <button type="button" onClick={() => void mandar(p)}>
                      {t('Tentar de novo')}
                    </button>
                    <button type="button" onClick={() => setPendentes((l) => l.filter((x) => x.chave !== p.chave))}>
                      {t('Descartar')}
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
          {erro && (
            <li className="meio falha" role="alert">
              <span>{erro}</span>
              <button type="button" onClick={() => void carregar()}>
                {t('Tentar de novo')}
              </button>
            </li>
          )}
        </ol>
      </div>
      {marcadas && (
        <div className="barra-de-marcadas" role="toolbar" aria-label={t('Apagar várias mensagens')}>
          <strong role="status">{contar(marcadas.size, t('mensagem marcada'), t('mensagens marcadas'))}</strong>
          <button type="button" className="secundario" disabled={marcadas.size === 0} onClick={marcarParaBaixo}>
            {t('Marcar daqui para baixo')}
          </button>
          <button type="button" className="secundario" onClick={() => setMarcadas(null)}>
            {t('Cancelar')}
          </button>
          <button type="button" className="perigo" disabled={marcadas.size === 0} onClick={() => setApagandoVarias(true)}>
            {t('Apagar')}
          </button>
        </div>
      )}
      {lugar.mudo && <p className="aviso-do-canal">{lugar.mudo}</p>}
      {lugar.nota && !lugar.mudo && <p className="aviso-do-canal">{lugar.nota}</p>}
      {recado && <p className="aviso-do-canal" role="status">{recado}</p>}
      {digitado?.comando.depois && !digitado.escrito && <p className="aviso-do-canal">{`/${digitado.comando.nome} ${digitado.comando.depois}: ${digitado.comando.descricao}`}</p>}
      {!lugar.mudo && <form ref={formulario} onSubmit={enviar} hidden={marcadas !== null}>
        <ListaDeMencoes {...mencoes} />
        <ListaDeComandos {...listaDeComandos} />
        {selecionou && mencoes.achadas.length === 0 && <BarraDeFormatacao aoFormatar={formatar} />}
        {(respondendo || editando) && (
          <div className="em-cima-do-campo">
            <span>
              {editando ? t('Editando a mensagem') : t('Respondendo a {nome}', { nome: respondendo!.minha ? t('você') : (respondendo!.autor ?? lugar.outro).nome })}
            </span>
            {respondendo && lugar.tipo === 'canal' && !respondendo.minha && (
              <button
                type="button"
                className={`avisar${avisar ? ' ligado' : ''}`}
                aria-pressed={avisar}
                title={avisar ? t('A pessoa recebe um aviso. Clique para não avisar.') : t('A pessoa não recebe aviso. Clique para avisar.')}
                onClick={() => setAvisar(!avisar)}
              >
                <AtSign aria-hidden size={16} />
                {avisar ? t('Avisar') : t('Não avisar')}
              </button>
            )}
            <button
              type="button"
              className="icone"
              data-volta
              aria-label={editando ? t('Cancelar a edição') : t('Cancelar a resposta')}
              title={t('Cancelar')}
              onClick={() => {
                pararDeEditar()
                setRespondendo(null)
              }}
            >
              <X aria-hidden size={18} />
            </button>
          </div>
        )}
        {(imagens.length > 0 || preparando || recusa) && (
          <div className="para-enviar">
            {recusa && <p role="alert">{recusa}</p>}
            {imagens.length > 0 && <ImagensEscolhidas imagens={imagens} aoTirar={(id) => escolher(imagens.filter((i) => i.tela.id !== id))} />}
            {preparando && <LoaderCircle role="status" aria-label={t('Preparando a imagem')} size={24} className="roda" />}
          </div>
        )}
        {anexos.imagens && !editando && (
          <>
            <button
              type="button"
              className="icone por-imagem"
              aria-label={t('Colocar imagens')}
              title={t('Colocar imagens')}
              disabled={preparando || imagens.length >= IMAGENS_POR_MENSAGEM}
              onClick={() => arquivo.current?.click()}
            >
              <Plus aria-hidden size={22} />
            </button>
            <input
              ref={arquivo}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const escolhidos = [...(e.target.files ?? [])]
                // Permite escolher o mesmo arquivo de novo.
                e.target.value = ''
                void juntarImagens(escolhidos)
              }}
            />
          </>
        )}
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          maxLength={LETRAS_POR_MENSAGEM}
          placeholder={lugar.convite}
          aria-label={lugar.campo}
          onChange={(e) => mudarTexto(e.target.value)}
          onSelect={(e) => {
            mencoes.aoMoverCursor()
            listaDeComandos.aoMoverCursor()
            setSelecionou(/\S/.test(e.currentTarget.value.slice(e.currentTarget.selectionStart, e.currentTarget.selectionEnd)))
          }}
          onBlur={() => {
            mencoes.fechar()
            listaDeComandos.fechar()
            setSelecionou(false)
          }}
          onKeyDown={aoTeclar}
          onPaste={aoColar}
        />
        {!editando && acoes}
        {!editando && lugar.enquetes?.cria && <BotaoDaEnquete aoCriar={publicarEnquete} />}
        {anexos.gifs && !editando && (
          <Menu nome="GIFs" paraCima icone={<span className="selo-gif">GIF</span>}>
            <EscolherGif inicial={buscaDoGif} aoEscolher={(gif) => {
              setBuscaDoGif('')
              setRespondendo(null)
              void mandar({ chave: crypto.randomUUID(), texto: '', imagens: [], gif, erro: null, ...(respondendo && { resposta: respondendo, avisar }) })
            }} />
          </Menu>
        )}
        <Menu nome="Emojis" paraCima icone={<Smile aria-hidden size={24} />}>
          <EscolherEmoji aoEscolher={porEmoji} />
        </Menu>
        {/* Sem tirar o foco do campo, o teclado do celular continua aberto. */}
        <button
          type="submit"
          className="enviar"
          aria-label={editando ? t('Salvar') : t('Enviar')}
          disabled={preparando || salvando || (!editando && !texto.trim() && imagens.length === 0)}
          onPointerDown={(e) => e.preventDefault()}
        >
          <SendHorizontal aria-hidden size={20} />
        </button>
      </form>}
      {soltando && (
        <p className="soltar">
          <ImagePlus aria-hidden size={32} />
          {t('Solte para pôr na mensagem')}
        </p>
      )}
      {apagando && (
        <Dialogo
          titulo={t('Apagar esta mensagem?')}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={async () => {
            const resultado = await lugar.apagar(apagando.id)
            if (resultado.ok && editando?.mensagem.id === apagando.id) pararDeEditar()
            if (resultado.ok && respondendo?.id === apagando.id) setRespondendo(null)
            return resultado
          }}
          aoFechar={() => setApagando(null)}
        >
          <p>{lugar.aoApagar}</p>
        </Dialogo>
      )}
      {apagandoVarias && marcadas && (
        <Dialogo
          titulo={t('Apagar {quantas}?', { quantas: contar(marcadas.size, t('mensagem'), t('mensagens')) })}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={async () => {
            const resultado = await lugar.apagarVarias!([...marcadas])
            if (resultado.ok) setMarcadas(null)
            return resultado
          }}
          aoFechar={() => setApagandoVarias(false)}
        >
          <p>{t('Elas somem para todos do servidor, e não dá para desfazer.')}</p>
        </Dialogo>
      )}
    </div>
  )
}

/** O que a tela mostra da mensagem respondida até o servidor mandar a dele. */
const resumirResposta = ({ id, minha, texto, autor, gif, imagens }: MensagemNaTela): MensagemNaTela['resposta'] => ({
  id,
  minha,
  texto,
  autor,
  ...(gif ? { anexo: 'gif' as const } : imagens?.length ? { anexo: 'imagem' as const } : {})
})

/** A linha com a mensagem respondida, que leva até ela. */
function Original({ mensagem, lugar, eu, aoIr }: { mensagem: MensagemNaTela; lugar: Lugar; eu: string; aoIr: (id: number) => void }) {
  const { id, minha, texto, autor, anexo, bloqueada } = mensagem.resposta!
  if (texto === undefined) return <p className="original sumiu">{t('A mensagem original foi apagada.')}</p>
  if (bloqueada) return <p className="original sumiu">{t('Mensagem de uma pessoa bloqueada.')}</p>
  const nome = autor?.nome ?? (minha ? eu : lugar.outro.nome)
  return (
    <button type="button" className="original" title={t('Ir para a mensagem')} onClick={() => aoIr(id)}>
      <span className="so-leitor">{t('Em resposta a')} </span>
      <strong>{nome}</strong>
      <span>{texto ? <TextoDaMensagem texto={texto} citados={mensagem.citados} parado /> : resumir({ texto, anexo })}</span>
    </button>
  )
}

function descreverReacao({ nomes, quantas }: { nomes: string[]; quantas: number }): string {
  const resto = quantas - nomes.length
  return resto > 0 ? t('{nomes} e mais {resto}', { nomes: nomes.join(', '), resto }) : nomes.join(', ')
}
