import type { FeasibilityReport } from '../../domain/feasibility'
import { formatQuantity } from '../../domain/format'
import { Badge } from '../../ui'

const tone = { vert: 'ok', orange: 'warn', rouge: 'danger' } as const

// US4A : indicateur vert / orange / rouge avec libellé, et le détail ressource par ressource.
export function FeasibilityView({ report, compact = false }: { report: FeasibilityReport; compact?: boolean }) {
  return (
    <div className="space-y-3">
      <Badge tone={tone[report.level]}>{report.label}</Badge>
      {report.messages.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-danger">
          {report.messages.map((m) => <li key={m}>{m}</li>)}
        </ul>
      )}
      {!compact && report.lines.length > 0 && (
        <ul className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {report.lines.map((l) => (
            <li key={l.name} className="flex justify-between gap-3 border-b border-line py-1">
              <span>{l.name}</span>
              <span className={l.required > l.available ? 'font-medium text-danger' : 'text-muted'}>
                {formatQuantity(l.required)} requis · {formatQuantity(l.available)} disponibles
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
