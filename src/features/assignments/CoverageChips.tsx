import { CircleAlert, CheckCircle2 } from 'lucide-react'
import { coverageText, type CoverageLine } from '../../domain/assignments'

// US7-5 : couverture du besoin (« Serveurs : 3 / 5 »), toujours avec le texte, pas seulement la couleur.
export function CoverageChips({ lines }: { lines: CoverageLine[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {lines.map((l) => (
        <li key={l.kind} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${l.complete ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn'}`}>
          {l.complete ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <CircleAlert className="h-4 w-4" aria-hidden />}
          {coverageText(l)}
        </li>
      ))}
    </ul>
  )
}
