import { useEffect } from 'react'
import { t } from '@app/compartilhado/idioma'
import type { ApiDoGuard } from '@app/compartilhado/api'
import { DuasEtapas } from '@app/renderer/src/componentes/DuasEtapas'
import { CodigosDoGuard, useGuard } from '@app/renderer/src/componentes/Guard'
import { Cabecalho } from '../Cabecalho'

interface Props {
  guard: ApiDoGuard
  /** Abre de novo um pedido que a pessoa fechou sem responder. */
  aoResponder: (pedido: string) => void
}

/** A aba do Kymera Guard: o código, os logins à espera e as opções da verificação em duas etapas. */
export function Guard({ guard, aoResponder }: Props) {
  const lido = useGuard(guard)
  useEffect(() => void guard.buscar(), [guard])
  const contas = lido?.contas ?? []
  return (
    <div className="tela-do-guard">
      <Cabecalho titulo={t('Kymera Guard')} />
      {lido?.pedidos.map(({ id, de }) => (
        <div key={id} className="opcao" role="group" aria-label={t('Login à espera')}>
          <span>
            <strong>{t('Login à espera')}</strong>
            <small>{de === 'computador' ? t('De um computador') : de === 'celular' ? t('De outro celular') : t('De outro aparelho')}</small>
          </span>
          <button type="button" className="principal" onClick={() => aoResponder(id)}>
            {t('Responder')}
          </button>
        </div>
      ))}
      {contas.length > 0 && (
        <section className="opcao grupo" aria-label={t('Código do Kymera Guard')}>
          <CodigosDoGuard guard={guard} contas={contas} />
        </section>
      )}
      <DuasEtapas celular naTelaDoGuard guard={guard} />
    </div>
  )
}
