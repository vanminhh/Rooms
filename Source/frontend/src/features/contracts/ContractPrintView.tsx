import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { t as translate } from '../../shared/i18n/core'
import { ApiError } from '../../shared/api'
import type { ContractPrintData } from './types'
import './contracts.css'

// CON-22 line markers: "= " centered bold, "~ " centered, "* " bold, "| a|b" two columns. Text nodes only, never HTML.
// shortcut: no escape for a literal leading marker, start such a line with a space; add an escape if a real template needs one.
function PrintLine({ line }: { line: string }) {
  const text = line.slice(2)
  if (line.startsWith('= ')) return <p className="contracts-print-center contracts-print-bold">{text}</p>
  if (line.startsWith('~ ')) return <p className="contracts-print-center">{text}</p>
  if (line.startsWith('* ')) return <p className="contracts-print-bold">{text}</p>
  if (line.startsWith('| ')) {
    const [left, ...right] = text.split('|')
    return <div className="contracts-print-cols"><p>{left}</p><p>{right.join('|')}</p></div>
  }
  return <p>{line || ' '}</p>
}

export function ContractPrintView({ load, tenant = false }: { load(id: number): Promise<ContractPrintData>; tenant?: boolean }) {
  const { id: raw } = useParams()
  const id = Number(raw)
  const { user } = useAuth()
  const { t } = useI18n()
  const valid = Number.isInteger(id) && id > 0
  const query = useQuery({ queryKey: [tenant ? 'my-contracts' : 'contracts', 'print', authScopeKey(user), id], queryFn: () => load(id), enabled: valid, gcTime: 0 })
  return <section className="contracts-print">
    <div className="contracts-print-toolbar"><SectionHeading>{t('contracts.printTitle')}</SectionHeading>
      <Link to={`${tenant ? '/thue' : '/ql'}/hop-dong/${id}`}>{t('contracts.details')}</Link>
    </div>
    {!valid || (query.isError && query.error instanceof ApiError && query.error.status === 404) ? <FormError>{t('contracts.notFound')}</FormError> : <>
      {query.isPending && <Spinner block label={t('contracts.loading')} />}
      {query.isError && <div className="contracts-print-toolbar"><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
      {query.isSuccess && <ElevatedCard className="contracts-print-paper">
        {query.data.isDraft && <p className="contracts-draft" lang="vi">{translate('contracts.printDraft', undefined, 'vi')}</p>}
        <div className="contracts-print-body" lang="vi">{query.data.content.split('\n').map((line, i) => <PrintLine key={i} line={line} />)}</div>
      </ElevatedCard>}
      {query.isSuccess && <div className="contracts-print-toolbar"><RoomsButton type="button" onClick={() => window.print()}>{t('contracts.print')}</RoomsButton></div>}
    </>}
  </section>
}
