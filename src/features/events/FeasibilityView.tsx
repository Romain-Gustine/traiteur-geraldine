import type { FeasibilityReport } from '../../domain/feasibility'
import { formatQuantity } from '../../domain/format'
import { Alert, Disclosure } from '../../ui'

const tone = { vert: 'ok', orange: 'warn', rouge: 'danger' } as const

// US4A : le terrain peut-il assurer ce jour-là ? Une phrase ; le détail ressource par ressource à la demande.
export function FeasibilityView({ report }: { report: FeasibilityReport }) {
  return (
    <div className="space-y-3">
      <Alert tone={tone[report.level]} title={report.label}>
        {report.messages.length > 0 && <ul className="space-y-1">{report.messages.map((m) => <li key={m}>{m}</li>)}</ul>}
      </Alert>
      {report.lines.length > 0 && (
        <Disclosure summary="Voir le détail des disponibilités">
          <ul className="divide-y divide-line">
            {report.lines.map((l) => (
              <li key={l.name} className="flex justify-between gap-3 py-2">
                <span>{l.name}</span>
                <span className={l.required > l.available ? 'font-semibold text-danger' : ''}>{formatQuantity(l.required)} requis, {formatQuantity(l.available)} disponibles</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  )
}
