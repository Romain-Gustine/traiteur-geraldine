import { ApiError } from '../../data/http'
import { setCheck, type Departure } from '../../data/ops'
import { CHECKLIST_LABELS, type Checklist } from '../../domain/checklists'
import { formatQuantity } from '../../domain/format'
import { Badge, useToast } from '../../ui'

const EMPTY = { materiel: 'Aucun matériel à charger.', cuisine: 'Aucun plat à contrôler.' }

// 6.8 : une des deux listes du départ. Chaque équipe coche la sienne ; les autres la lisent.
export function ChecklistCard({ eventId, list, locked, onChange }: { eventId: string; list: Checklist; locked: boolean; onChange: (d: Departure) => void }) {
  const toast = useToast()
  const editable = list.canCheck && !locked
  const toggle = (key: string, checked: boolean) => setCheck(eventId, list.id, key, checked).then(onChange).catch((e) => toast.error(e instanceof ApiError ? e.message : 'La case n’a pas pu être cochée. Réessayez.'))
  return (
    <section aria-label={`Liste ${CHECKLIST_LABELS[list.id].toLowerCase()}`} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>{CHECKLIST_LABELS[list.id]}</h3>
        {list.total > 0 && <Badge tone={list.complete ? 'ok' : 'warn'}>{list.complete ? 'Liste complète' : `${list.done} sur ${list.total}`}</Badge>}
      </div>
      {list.total === 0 ? <p className="mt-2">{EMPTY[list.id]}</p> : (
        <ul className="mt-1 divide-y divide-line">
          {list.items.map((i) => (
            <li key={i.key}>
              <label className={`flex min-h-12 items-center gap-3 py-1.5 ${editable ? 'cursor-pointer hover:bg-accent-soft' : ''}`}>
                <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--c-accent)]" checked={i.checked} disabled={!editable} onChange={(e) => void toggle(i.key, e.target.checked)} />
                <span className="min-w-0 flex-1 font-semibold">{i.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatQuantity(i.quantity)}{i.unit !== 'pièce' && i.unit !== 'personne' ? ` ${i.unit}` : ''}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
