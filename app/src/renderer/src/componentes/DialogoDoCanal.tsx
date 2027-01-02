import { Hash, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { LETRAS_NO_TOPICO, LETRAS_POR_NOME, type CanalNaTela, type CargoNaTela, type MembroNaTela, type RegraDoCanal, type Resultado, type ServidorNaTela } from '../../../compartilhado/api'
import { NOMES_DAS_PERMISSOES, permissoesDoCanal, pode, somar, tem, trocar, type Permissao } from '../../../compartilhado/permissoes'
import { useVoz } from '../voz/contexto'
import { Chave, nomeDoCargo } from './CargosDoServidor'
import { Dialogo } from './Dialogo'
import { t } from '../../../compartilhado/idioma'

const acoes = () => window.kymera.servidores

/** Em segundos. */
const LENTIDOES: [number, string][] = [
  [0, t('Desligado')],
  [5, t('5 segundos')],
  [10, t('10 segundos')],
  [15, t('15 segundos')],
  [30, t('30 segundos')],
  [60, t('1 minuto')],
  [120, t('2 minutos')],
  [300, t('5 minutos')],
  [600, t('10 minutos')],
  [900, t('15 minutos')],
  [1800, t('30 minutos')],
  [3600, t('1 hora')],
  [7200, t('2 horas')],
  [21600, t('6 horas')]
]
export const nomeDaLentidao = (segundos: number) => LENTIDOES.find(([s]) => s === segundos)?.[1] ?? t('{quantos} s', { quantos: segundos })

const SEM_REGRA = { permite: 0, nega: 0 }
const daMesma = (a: Pick<RegraDoCanal, 'cargo' | 'pessoa'>) => (b: RegraDoCanal) => a.cargo === b.cargo && a.pessoa === b.pessoa

/** Esconde o canal novo de todos, menos de quem o criou. Um administrador vê todos os canais. */
async function esconder(canal: number, servidor: ServidorNaTela, todos: number, eu: string | undefined): Promise<Resultado> {
  const ver = somar('ver_canais')
  if (eu && !pode(servidor, 'administrador')) {
    const resultado = await acoes().mudarPermissoesDoCanal(canal, { cargo: null, pessoa: eu, permite: ver, nega: 0 })
    if (!resultado.ok) return resultado
  }
  return acoes().mudarPermissoesDoCanal(canal, { cargo: todos, pessoa: null, permite: 0, nega: ver })
}

interface PropsDeCriar {
  servidor: ServidorNaTela
  tipoNovo?: CanalNaTela['tipo']
  aoCriar?: (id: number) => void
  aoFechar: () => void
}

export function DialogoCriarCanal({ servidor, tipoNovo = 'texto', aoCriar, aoFechar }: PropsDeCriar) {
  const { disponivel } = useVoz()
  const [nome, setNome] = useState('')
  const [tipo, setTipo] = useState<CanalNaTela['tipo']>(tipoNovo)
  const [privado, setPrivado] = useState(false)
  const confirmar = async (): Promise<Resultado> => {
    const resultado = await acoes().criarCanal(servidor.id, tipo, nome)
    if (!resultado.ok) return resultado
    if (privado) {
      const lidos = await acoes().verMembros(servidor.id)
      const todos = lidos.ok ? lidos.cargos.find((c) => c.todos)?.id : undefined
      const escondido = lidos.ok && todos !== undefined && (await esconder(resultado.id, servidor, todos, lidos.membros.find((m) => m.eu)?.id)).ok
      if (!escondido) return { ok: false, erro: t('O canal foi criado, mas todo mundo ainda o vê. Abra as configurações dele e ligue Canal privado.') }
    }
    aoCriar?.(resultado.id)
    return resultado
  }
  return (
    <Dialogo titulo={t('Criar canal')} confirmar={t('Criar')} aoConfirmar={confirmar} aoFechar={aoFechar}>
      <CampoDoNome nome={nome} aoMudar={setNome} />
      {disponivel && (
        <fieldset className="tipos">
          <legend>{t('Tipo')}</legend>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'texto'} onChange={() => setTipo('texto')} />
            <Hash aria-hidden size={18} />
            {t('Texto')}
          </label>
          <label>
            <input type="radio" name="tipo" checked={tipo === 'voz'} onChange={() => setTipo('voz')} />
            <Volume2 aria-hidden size={18} />
            {t('Voz')}
          </label>
        </fieldset>
      )}
      {podeEsconder(servidor) && <CanalPrivado ligado={privado} aoMudar={setPrivado} />}
    </Dialogo>
  )
}

// Um servidor do Kymera de antes dos cargos não sabe esconder canais.
const podeEsconder = (servidor: ServidorNaTela) => servidor.permissoes !== undefined && pode(servidor, 'gerenciar_cargos')

const CanalPrivado = ({ ligado, aoMudar }: { ligado: boolean; aoMudar: (ligado: boolean) => void }) => (
  <Chave titulo={t('Canal privado')} texto={t('Só os cargos e as pessoas que você escolher em Permissões veem este canal.')} ligada={ligado} aoMudar={aoMudar} />
)

const CampoDoNome = ({ nome, aoMudar }: { nome: string; aoMudar: (nome: string) => void }) => (
  <label className="campo">
    {t('Nome do canal')}
    <input value={nome} maxLength={LETRAS_POR_NOME} required autoFocus onChange={(e) => aoMudar(e.target.value)} />
  </label>
)

interface PropsDeMudar {
  servidor: ServidorNaTela
  canal: CanalNaTela
  aoFechar: () => void
}

/** O nome, o tópico, o modo lento e quem pode o quê em um canal. */
export function DialogoMudarCanal({ servidor, canal, aoFechar }: PropsDeMudar) {
  const comRegras = podeEsconder(servidor)
  const [parte, setParte] = useState<'geral' | 'permissoes'>('geral')
  const [nome, setNome] = useState(canal.nome)
  const [topico, setTopico] = useState(canal.topico ?? '')
  const [lento, setLento] = useState(canal.lento ?? 0)
  const [lidos, setLidos] = useState<{ cargos: CargoNaTela[]; membros: MembroNaTela[] } | null>(null)
  const [regras, setRegras] = useState<RegraDoCanal[] | null>(null)
  /** O que ainda não foi salvo, no lugar da regra de antes. */
  const [mudadas, setMudadas] = useState<RegraDoCanal[]>([])
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (!comRegras) return
    void Promise.all([acoes().verMembros(servidor.id), acoes().verPermissoesDoCanal(canal.id)]).then(([lidos, regras]) => {
      if (!lidos.ok) return setErro(lidos.erro)
      if (!regras.ok) return setErro(regras.erro)
      setLidos(lidos)
      setRegras(regras.permissoes)
    })
  }, [comRegras, servidor.id, canal.id])

  const todos = lidos?.cargos.find((c) => c.todos)
  const regraDe = (quem: Pick<RegraDoCanal, 'cargo' | 'pessoa'>) => mudadas.find(daMesma(quem)) ?? regras?.find(daMesma(quem)) ?? { ...quem, ...SEM_REGRA }
  const mudarRegra = (nova: RegraDoCanal) => setMudadas((m) => [...m.filter((r) => !daMesma(nova)(r)), nova])
  const privado = todos && tem(regraDe({ cargo: todos.id, pessoa: null }).nega, 'ver_canais')
  const mudarPrivado = (ligado: boolean) => {
    const regra = regraDe({ cargo: todos!.id, pessoa: null })
    mudarRegra({ ...regra, permite: trocar(regra.permite, 'ver_canais', false), nega: trocar(regra.nega, 'ver_canais', ligado) })
    const eu = lidos!.membros.find((m) => m.eu)
    if (!ligado || !eu || pode(servidor, 'administrador')) return
    // Quem esconde o canal continua nele.
    const minha = regraDe({ cargo: null, pessoa: eu.id })
    mudarRegra({ ...minha, permite: trocar(minha.permite, 'ver_canais', true), nega: trocar(minha.nega, 'ver_canais', false) })
  }

  const salvar = async (): Promise<Resultado> => {
    if (nome.trim() !== canal.nome || topico.trim() !== (canal.topico ?? '') || lento !== (canal.lento ?? 0)) {
      const resultado = await acoes().mudarCanal(canal.id, { nome, topico, lento })
      if (!resultado.ok) return resultado
    }
    // A da própria pessoa antes, para ela não se trancar fora.
    for (const regra of mudadas.toSorted((a, b) => Number(b.pessoa !== null) - Number(a.pessoa !== null))) {
      const resultado = await acoes().mudarPermissoesDoCanal(canal.id, regra)
      if (!resultado.ok) return resultado
    }
    return { ok: true }
  }
  return (
    <Dialogo titulo={t('Configurar {nome}', { nome: canal.nome })} confirmar={t('Salvar')} aoConfirmar={salvar} aoFechar={aoFechar}>
      {comRegras && (
        <fieldset className="partes">
          <legend className="so-leitor">{t('O que você quer fazer')}</legend>
          <label>
            <input type="radio" name="parte" checked={parte === 'geral'} onChange={() => setParte('geral')} />
            {t('Visão geral')}
          </label>
          <label>
            <input type="radio" name="parte" checked={parte === 'permissoes'} onChange={() => setParte('permissoes')} />
            {t('Permissões')}
          </label>
        </fieldset>
      )}
      {erro && <p role="alert">{erro}</p>}
      {parte === 'geral' ? (
        <>
          <CampoDoNome nome={nome} aoMudar={setNome} />
          <label className="campo">
            {t('Tópico')}
            <textarea rows={2} value={topico} maxLength={LETRAS_NO_TOPICO} placeholder={t('Conte do que se fala aqui')} onChange={(e) => setTopico(e.target.value)} />
          </label>
          <label className="campo">
            {t('Modo lento')}
            <select value={lento} onChange={(e) => setLento(Number(e.target.value))}>
              {LENTIDOES.map(([segundos, nome]) => (
                <option key={segundos} value={segundos}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <p>{t('No modo lento, cada pessoa espera esse tempo entre duas mensagens.')}</p>
          {todos && <CanalPrivado ligado={privado === true} aoMudar={mudarPrivado} />}
        </>
      ) : lidos && regras ? (
        <RegrasDoCanal servidor={servidor} canal={canal} {...lidos} regras={regras} mudadas={mudadas} regraDe={regraDe} aoMudar={mudarRegra} />
      ) : (
        !erro && <p role="status">{t('Buscando as permissões…')}</p>
      )}
    </Dialogo>
  )
}

interface PropsDasRegras {
  servidor: ServidorNaTela
  canal: CanalNaTela
  cargos: CargoNaTela[]
  membros: MembroNaTela[]
  regras: RegraDoCanal[]
  mudadas: RegraDoCanal[]
  regraDe: (quem: Pick<RegraDoCanal, 'cargo' | 'pessoa'>) => RegraDoCanal
  aoMudar: (regra: RegraDoCanal) => void
}

/** Para cada cargo ou pessoa, o que o canal permite, nega ou deixa como no servidor. */
function RegrasDoCanal({ servidor, canal, cargos, membros, regras, mudadas, regraDe, aoMudar }: PropsDasRegras) {
  const todos = cargos.find((c) => c.todos)
  const [alvo, setAlvo] = useState(`cargo:${todos?.id}`)
  const [tipo, id] = alvo.split(':') as ['cargo' | 'pessoa', string]
  const regra = regraDe(tipo === 'cargo' ? { cargo: Number(id), pessoa: null } : { cargo: null, pessoa: id })
  const comRegra = (quem: Pick<RegraDoCanal, 'cargo' | 'pessoa'>) => [...mudadas, ...regras].some(daMesma(quem))
  const marca = (nome: string, quem: Pick<RegraDoCanal, 'cargo' | 'pessoa'>) => (comRegra(quem) ? `${nome} •` : nome)
  const mudar = (qual: Permissao, para: 'permite' | 'segue' | 'nega') =>
    aoMudar({ ...regra, permite: trocar(regra.permite, qual, para === 'permite'), nega: trocar(regra.nega, qual, para === 'nega') })
  return (
    <>
      <label className="campo">
        {t('Para quem')}
        <select value={alvo} onChange={(e) => setAlvo(e.target.value)}>
          <optgroup label={t('Cargos')}>
            {cargos.map((c) => (
              <option key={c.id} value={`cargo:${c.id}`}>
                {marca(nomeDoCargo(c), { cargo: c.id, pessoa: null })}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('Membros')}>
            {membros.map((m) => (
              <option key={m.id} value={`pessoa:${m.id}`}>
                {marca(m.nome, { cargo: null, pessoa: m.id })}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <p>{t('Quem já tem algo próprio neste canal aparece com um ponto. “Como no servidor” segue os cargos.')}</p>
      <div className="regras">
        {permissoesDoCanal(canal.tipo).map((qual) => {
          const agora = tem(regra.permite, qual) ? 'permite' : tem(regra.nega, qual) ? 'nega' : 'segue'
          const { nome } = NOMES_DAS_PERMISSOES[qual]
          return (
            <label key={qual} className={agora}>
              <span>{nome}</span>
              <select value={agora} disabled={!pode(servidor, qual, canal)} onChange={(e) => mudar(qual, e.target.value as typeof agora)}>
                <option value="permite">{t('Permitir')}</option>
                <option value="segue">{t('Como no servidor')}</option>
                <option value="nega">{t('Negar')}</option>
              </select>
            </label>
          )
        })}
      </div>
    </>
  )
}
