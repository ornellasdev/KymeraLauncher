import { Ellipsis } from 'lucide-react'
import { useState } from 'react'
import { LETRAS_NO_MOTIVO, type CargoNaTela, type MembroNaTela, type Resultado, type ServidorNaTela } from '../../../compartilhado/api'
import { pode, podeSobre } from '../../../compartilhado/permissoes'
import { formatarMomento } from '../formato'
import { CorDoCargo } from './CargosDoServidor'
import { Dialogo } from './Dialogo'
import { Menu } from './Menu'
import { OpcoesDeProtecao } from './Protecao'
import { t } from '../../../compartilhado/idioma'

const acoes = () => window.kymera.servidores

/** Em minutos. */
const CASTIGOS: [number, string][] = [
  [1, t('1 minuto')],
  [5, t('5 minutos')],
  [10, t('10 minutos')],
  [60, t('1 hora')],
  [24 * 60, t('1 dia')],
  [7 * 24 * 60, t('7 dias')]
]
/** Em horas. */
const MENSAGENS_A_APAGAR: [number, string][] = [
  [0, t('Nenhuma')],
  [1, t('Da última hora')],
  [24, t('Das últimas 24 horas')],
  [7 * 24, t('Dos últimos 7 dias')]
]

interface Props {
  servidor: ServidorNaTela
  membro: MembroNaTela
  cargos: CargoNaTela[]
  aoFalhar: (erro: string) => void
}

/** O que dá para fazer com um membro, conforme as permissões de quem abre. Também abre com o botão direito na linha. */
export function MenuDoMembro({ servidor, membro, cargos, aoFalhar }: Props) {
  const [aberto, setAberto] = useState<AcaoNoMembro | 'cargos' | 'apelido' | 'passar' | null>(null)
  const fechar = () => setAberto(null)
  const { id, nome, eu } = membro
  const altura = servidor.altura ?? 0
  const podeDar = pode(servidor, 'gerenciar_cargos') && cargos.some((c) => !c.todos && c.posicao < altura)
  const podeApelidar = eu ? pode(servidor, 'mudar_apelido') || pode(servidor, 'gerenciar_apelidos') : podeSobre(servidor, membro, 'gerenciar_apelidos')
  const castigavel = podeSobre(servidor, membro, 'castigar')
  const expulsavel = podeSobre(servidor, membro, 'expulsar')
  const banivel = podeSobre(servidor, membro, 'banir')
  // Antes dos cargos, não havia apelido nem nenhuma destas ações.
  const novo = membro.cargos !== undefined
  if (eu && !(novo && (podeDar || podeApelidar))) return null

  const perdoar = async () => {
    const resultado = await acoes().castigar(servidor.id, id, 0, '')
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const item = (qual: NonNullable<typeof aberto>, texto: string) => (
    <button type="button" onClick={() => setAberto(qual)}>
      {texto}
    </button>
  )
  return (
    <>
      <Menu nome={t('Opções de {nome}', { nome })} naLinha icone={<Ellipsis aria-hidden size={20} />}>
        {novo && podeDar && item('cargos', t('Cargos'))}
        {novo && podeApelidar && item('apelido', eu ? t('Mudar meu apelido') : t('Mudar apelido'))}
        {novo &&
          castigavel &&
          (membro.castigoAte ? (
            <button type="button" onClick={() => void perdoar()}>
              {t('Tirar do castigo')}
            </button>
          ) : (
            item('castigo', t('Pôr de castigo|menu'))
          ))}
        {expulsavel && item('expulsar', t('Expulsar'))}
        {novo && banivel && item('banir', t('Banir'))}
        {!eu && servidor.papel === 'dono' && item('passar', t('Passar o servidor'))}
        {!eu && <OpcoesDeProtecao pessoa={membro} />}
      </Menu>
      {aberto === 'cargos' && <DialogoDosCargos servidor={servidor} membro={membro} cargos={cargos} aoFechar={fechar} />}
      {aberto === 'apelido' && <DialogoDoApelido servidor={servidor} membro={membro} aoFechar={fechar} />}
      {(aberto === 'castigo' || aberto === 'expulsar' || aberto === 'banir') && <DialogoDaPunicao acao={aberto} servidor={servidor} membro={membro} aoFechar={fechar} />}
      {aberto === 'passar' && (
        <Dialogo
          titulo={t('Passar o servidor para {nome}?', { nome })}
          confirmar={t('Passar')}
          perigo
          aoConfirmar={() => acoes().mudarPapel(servidor.id, id, 'dono')}
          aoFechar={fechar}
        >
          <p>{t('Essa pessoa passa a mandar no servidor, e você fica com o cargo Moderador.')}</p>
        </Dialogo>
      )}
    </>
  )
}

export type AcaoNoMembro = 'castigo' | 'expulsar' | 'banir'

/** A pergunta antes de punir alguém, aberta pelo menu dele ou por um comando. */
export function DialogoDaPunicao({ acao, servidor, membro: { id, nome }, motivo = '', aoFechar }: { acao: AcaoNoMembro; servidor: ServidorNaTela; membro: MembroNaTela; motivo?: string; aoFechar: () => void }) {
  if (acao === 'castigo') {
    return (
      <ComMotivo
        escrito={motivo}
        titulo={t('Pôr {nome} de castigo?', { nome })}
        confirmar={t('Pôr de castigo|menu')}
        opcoes={CASTIGOS}
        pergunta={t('Por quanto tempo?')}
        inicial={10}
        aoConfirmar={(motivo, minutos) => acoes().castigar(servidor.id, id, minutos, motivo)}
        aoFechar={aoFechar}
      >
        {t('A pessoa continua no servidor, mas só pode ler. Ela não envia mensagens, não reage e não entra na voz.')}
      </ComMotivo>
    )
  }
  if (acao === 'expulsar') {
    return (
      <ComMotivo escrito={motivo} titulo={t('Expulsar {nome}?', { nome })} confirmar={t('Expulsar')} aoConfirmar={(motivo) => acoes().expulsar(servidor.id, id, motivo)} aoFechar={aoFechar}>
        {t('A pessoa sai do servidor e pode voltar com um convite. Para ela não voltar, use Banir.')}
      </ComMotivo>
    )
  }
  return (
    <ComMotivo
      escrito={motivo}
      titulo={t('Banir {nome}?', { nome })}
      confirmar={t('Banir')}
      opcoes={MENSAGENS_A_APAGAR}
      pergunta={t('Apagar as mensagens dela?')}
      inicial={0}
      aoConfirmar={(motivo, horas) => acoes().banir(servidor.id, id, motivo, horas)}
      aoFechar={aoFechar}
    >
      {t('A pessoa sai do servidor e não volta, nem com um convite, até alguém tirar o banimento.')}
    </ComMotivo>
  )
}

interface PropsDoMotivo {
  /** O motivo que a pessoa já escreveu. */
  escrito: string
  titulo: string
  confirmar: string
  pergunta?: string
  opcoes?: [number, string][]
  inicial?: number
  aoConfirmar: (motivo: string, escolha: number) => Promise<Resultado>
  aoFechar: () => void
  children: string
}

/** Uma ação de moderação, com o motivo que vai para o registro. */
function ComMotivo({ escrito, titulo, confirmar, pergunta, opcoes, inicial = 0, aoConfirmar, aoFechar, children }: PropsDoMotivo) {
  const [motivo, setMotivo] = useState(escrito)
  const [escolha, setEscolha] = useState(inicial)
  return (
    <Dialogo titulo={titulo} confirmar={confirmar} perigo aoConfirmar={() => aoConfirmar(motivo.trim(), escolha)} aoFechar={aoFechar}>
      <p>{children}</p>
      {opcoes && (
        <label className="campo">
          {pergunta}
          <select value={escolha} onChange={(e) => setEscolha(Number(e.target.value))}>
            {opcoes.map(([valor, nome]) => (
              <option key={valor} value={valor}>
                {nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="campo">
        {t('Motivo, se quiser')}
        <input value={motivo} maxLength={LETRAS_NO_MOTIVO} placeholder={t('Só aparece no registro de auditoria')} onChange={(e) => setMotivo(e.target.value)} />
      </label>
    </Dialogo>
  )
}

function DialogoDosCargos({ servidor, membro, cargos, aoFechar }: Omit<Props, 'aoFalhar'> & { aoFechar: () => void }) {
  const [dele, setDele] = useState(() => new Set(membro.cargos?.map((c) => c.id)))
  const altura = servidor.altura ?? 0
  return (
    <Dialogo
      titulo={t('Cargos de {nome}', { nome: membro.nome })}
      confirmar={t('Salvar')}
      aoConfirmar={() => acoes().darCargos(servidor.id, membro.id, [...dele])}
      aoFechar={aoFechar}
    >
      <ul className="linhas quem-tem">
        {cargos
          .filter((c) => !c.todos)
          .map((c) => (
            <li key={c.id}>
              <label>
                <CorDoCargo cor={c.cor} />
                <span>{c.nome}</span>
                <input
                  type="checkbox"
                  checked={dele.has(c.id)}
                  disabled={c.posicao >= altura}
                  onChange={(e) => {
                    const novos = new Set(dele)
                    if (e.target.checked) novos.add(c.id)
                    else novos.delete(c.id)
                    setDele(novos)
                  }}
                />
              </label>
            </li>
          ))}
      </ul>
    </Dialogo>
  )
}

/** O nome da pessoa só neste servidor. */
export function DialogoDoApelido({ servidor, membro, aoFechar }: { servidor: ServidorNaTela; membro: MembroNaTela; aoFechar: () => void }) {
  const [apelido, setApelido] = useState(membro.apelido ?? '')
  return (
    <Dialogo
      titulo={membro.eu ? t('Mudar meu apelido') : t('Mudar apelido')}
      confirmar={t('Salvar')}
      aoConfirmar={() => acoes().mudarApelido(servidor.id, membro.id, apelido.trim())}
      aoFechar={aoFechar}
    >
      <label className="campo">
        {t('Apelido')}
        <input value={apelido} maxLength={32} placeholder={membro.conta ?? membro.nome} autoFocus onChange={(e) => setApelido(e.target.value)} />
      </label>
      <p>{t('Só vale neste servidor. Vazio, volta ao nome da conta.')}</p>
    </Dialogo>
  )
}

/** “De castigo até 3 de janeiro às 10:00”. */
export const descreverCastigo = (ate: string) => t('De castigo até {quando}', { quando: formatarMomento(ate) })
