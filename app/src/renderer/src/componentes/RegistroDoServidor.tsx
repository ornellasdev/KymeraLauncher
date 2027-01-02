import { useEffect, useRef, useState } from 'react'
import { ACOES_POR_VEZ, type AcaoRegistrada, type MembroNaTela, type ServidorNaTela } from '../../../compartilhado/api'
import { formatarMomento } from '../formato'
import { descreverAcao, detalharAcao, NOMES_DAS_ACOES } from '../registro'
import { Foto } from './ListaAmigos'
import { t } from '../../../compartilhado/idioma'

/** Quem mudou o quê no servidor, do mais novo para o mais antigo. */
export function RegistroDoServidor({ servidor, membros }: { servidor: ServidorNaTela; membros: MembroNaTela[] }) {
  const [quem, setQuem] = useState('')
  const [acao, setAcao] = useState('')
  const [linhas, setLinhas] = useState<AcaoRegistrada[] | null>(null)
  const [acabou, setAcabou] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const pedido = useRef(0)

  const buscar = async (antes?: number) => {
    const vez = ++pedido.current
    const resultado = await window.kymera.servidores.verRegistro(servidor.id, { antes, quem, acao })
    // O filtro mudou enquanto a resposta vinha.
    if (vez !== pedido.current) return
    setErro(resultado.ok ? null : resultado.erro)
    if (!resultado.ok) return
    setLinhas((l) => [...(antes ? (l ?? []) : []), ...resultado.registro])
    setAcabou(resultado.registro.length < ACOES_POR_VEZ)
  }
  useEffect(() => void buscar(), [servidor.id, quem, acao])

  return (
    <>
      <p className="nota">{t('Guarda o que mudou nos últimos 45 dias. O texto das mensagens nunca entra aqui.')}</p>
      <div className="filtros">
        <label className="campo">
          {t('Quem fez')}
          <select value={quem} onChange={(e) => setQuem(e.target.value)}>
            <option value="">{t('Todas as pessoas')}</option>
            {membros.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          {t('O que fez')}
          <select value={acao} onChange={(e) => setAcao(e.target.value)}>
            <option value="">{t('Todas as ações')}</option>
            {Object.entries(NOMES_DAS_ACOES).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      {erro && <p role="alert">{erro}</p>}
      {!linhas && !erro && <p role="status">{t('Buscando o registro…')}</p>}
      {linhas?.length === 0 && <p>{t('Nada por aqui ainda.')}</p>}
      <ul className="linhas registro" aria-label={t('Registro de auditoria')}>
        {linhas?.map((linha) => (
          <li key={linha.id}>
            <Foto pessoa={linha.quem ?? { id: '', nome: '?', avatar: null }} />
            <div>
              <p>
                <strong>{linha.quem?.nome ?? t('Kymera ou uma conta apagada')}</strong> {descreverAcao(linha)}
              </p>
              {detalharAcao(linha).map((detalhe) => (
                <small key={detalhe}>{detalhe}</small>
              ))}
              <time dateTime={linha.em}>{formatarMomento(linha.em)}</time>
            </div>
          </li>
        ))}
      </ul>
      {linhas && linhas.length > 0 && !acabou && (
        <button type="button" className="secundario" onClick={() => void buscar(linhas.at(-1)!.id)}>
          {t('Ver mais antigas')}
        </button>
      )}
    </>
  )
}
