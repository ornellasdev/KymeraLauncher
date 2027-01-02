import { useCallback, useEffect, useState } from 'react'
import {
  CRITICIDADES,
  SITUACOES_DO_PROBLEMA,
  type Criticidade,
  type Prioridade,
  type ProblemaAdministrado,
  type RelatoDoProblema,
  type Resultado,
  type SituacaoDoProblema
} from '../../../compartilhado/api'
import { localidade, t } from '../../../compartilhado/idioma'
import { contar } from '../formato'
import { Dialogo } from './Dialogo'
import { NOMES_DAS_TELAS } from './Relatar'

export const NOMES_DAS_CRITICIDADES: Record<Criticidade, string> = { critica: t('Crítica'), alta: t('Alta'), media: t('Média'), baixa: t('Baixa') }
const NOMES_DAS_PRIORIDADES: Record<Prioridade, string> = {
  urgente: t('Prioridade urgente'),
  alta: t('Prioridade alta'),
  media: t('Prioridade média'),
  baixa: t('Prioridade baixa')
}
const NOMES_DAS_SITUACOES: Record<SituacaoDoProblema, string> = {
  novo: t('Novo'),
  confirmado: t('Confirmado'),
  corrigido: t('Corrigido'),
  descartado: t('Descartado')
}
const quando = (iso: string) => new Date(iso).toLocaleString(localidade(), { dateStyle: 'short', timeStyle: 'short' })
const nomeDo = (problema: ProblemaAdministrado) => problema.titulo ?? problema.texto

function descreverAnalise({ analise, criticidade }: ProblemaAdministrado): string {
  if (criticidade) return t('Criticidade: {nome}', { nome: NOMES_DAS_CRITICIDADES[criticidade] })
  return analise === 'falhou' ? t('A IA não conseguiu ler') : t('À espera da IA')
}

interface Props {
  problema: ProblemaAdministrado
  /** Os que estão na lista, para juntar este a um deles. */
  outros: ProblemaAdministrado[]
  aoMudar: () => Promise<void>
}

export function LinhaDoProblema({ problema, outros, aoMudar }: Props) {
  const [aberto, setAberto] = useState(false)
  const { prioridade, situacao, tela, relatos, ultimo } = problema
  return (
    <li className="problema">
      <div>
        <strong>{nomeDo(problema)}</strong>
        <p>
          {prioridade && <span className={`prioridade ${prioridade}`}>{NOMES_DAS_PRIORIDADES[prioridade]}</span>}
          {[contar(relatos, t('relato'), t('relatos')), descreverAnalise(problema), situacao !== 'novo' && NOMES_DAS_SITUACOES[situacao]].filter(Boolean).join(' · ')}
        </p>
        <p>
          {NOMES_DAS_TELAS[tela]} · {t('Último em {quando}', { quando: quando(ultimo) })}
        </p>
      </div>
      <button type="button" className="secundario" aria-label={t('Ver o bug {nome}', { nome: nomeDo(problema) })} onClick={() => setAberto(true)}>
        {t('Ver')}
      </button>
      {aberto && <DialogoDoProblema problema={problema} outros={outros} aoMudar={aoMudar} aoFechar={() => setAberto(false)} />}
    </li>
  )
}

function DialogoDoProblema({ problema, outros, aoMudar, aoFechar }: Props & { aoFechar: () => void }) {
  const { numero, prioridade, analise } = problema
  const [relatos, setRelatos] = useState<RelatoDoProblema[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [situacao, setSituacao] = useState(problema.situacao)
  /** Nula enquanto ninguém mexe, para valer a que a IA der. */
  const [escolhida, setEscolhida] = useState<Criticidade | null>(null)
  const [com, setCom] = useState<number | null>(null)

  const buscar = useCallback(async () => {
    const r = await window.kymera.administracao.problema(numero)
    if (r.ok) setRelatos(r.relatos)
    setErro(r.ok ? null : r.erro)
  }, [numero])
  useEffect(() => void buscar(), [buscar])

  const acoes = window.kymera.administracao
  const fazer = async (pedido: Promise<Resultado>): Promise<Resultado> => {
    const r = await pedido
    if (r.ok) await aoMudar()
    return r
  }
  const separar = async (relato: number) => {
    const r = await fazer(acoes.separarRelato(relato))
    if (r.ok) await buscar()
    else setErro(r.erro)
  }
  const tentarDeNovo = async () => {
    const r = await fazer(acoes.analisarProblema(numero))
    if (!r.ok) setErro(r.erro)
  }
  const abertos = problema.situacao === 'novo' || problema.situacao === 'confirmado' ? outros.filter((o) => o.numero !== numero) : []
  return (
    <Dialogo
      titulo={nomeDo(problema)}
      subtitulo={[contar(problema.relatos, t('relato'), t('relatos')), prioridade && NOMES_DAS_PRIORIDADES[prioridade]].filter(Boolean).join(' · ')}
      comX
      confirmar={com === null ? t('Salvar') : t('Juntar')}
      aoConfirmar={() => fazer(com === null ? acoes.mudarProblema(numero, situacao, escolhida) : acoes.juntarProblema(numero, com))}
      aoFechar={aoFechar}
    >
      {com === null && (
        <div className="estado-do-bug">
          <label className="campo">
            {t('Situação')}
            <select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoDoProblema)}>
              {SITUACOES_DO_PROBLEMA.map((s) => (
                <option key={s} value={s}>
                  {NOMES_DAS_SITUACOES[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            {t('Criticidade')}
            <select value={escolhida ?? problema.criticidade ?? ''} onChange={(e) => setEscolhida(e.target.value as Criticidade)}>
              {!problema.criticidade && !escolhida && <option value="">{descreverAnalise(problema)}</option>}
              {CRITICIDADES.map((c) => (
                <option key={c} value={c}>
                  {NOMES_DAS_CRITICIDADES[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {abertos.length > 0 && (
        <label className="campo">
          {t('É o mesmo problema que')}
          <select value={com ?? ''} onChange={(e) => setCom(Number(e.target.value) || null)}>
            <option value="">{t('Nenhum outro')}</option>
            {abertos.map((o) => (
              <option key={o.numero} value={o.numero}>
                {nomeDo(o)}
              </option>
            ))}
          </select>
        </label>
      )}
      {analise === 'falhou' && (
        <p className="dica">
          {t('A IA não conseguiu ler este relato.')}{' '}
          <button type="button" className="elo" onClick={() => void tentarDeNovo()}>
            {t('Tentar de novo')}
          </button>
        </p>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {!relatos && !erro && <p role="status">{t('Buscando…')}</p>}
      {relatos && (
        <ul className="denuncias relatos" aria-label={t('Relatos')}>
          {relatos.map((r) => (
            <li key={r.numero}>
              <p className="dica">
                {[r.de?.nome ?? t('Conta apagada'), quando(r.criadoEm), NOMES_DAS_TELAS[r.tela], r.versao && `Kymera ${r.versao}`, r.sistema].filter(Boolean).join(' · ')}
              </p>
              <blockquote>{r.texto}</blockquote>
              {r.numero !== numero && (
                <button type="button" className="elo" onClick={() => void separar(r.numero)}>
                  {t('Não é o mesmo problema')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialogo>
  )
}
