import { ApiError } from '../../data/http'
import { setCheck, type EventOps } from '../../data/ops'
import { CHECKLIST_LABELS, type Checklist } from '../../domain/checklists'
import { formatQuantity } from '../../domain/format'
import { Badge, Card, useToast } from '../../ui'

const QUESTION = { logistique: 'Tout le matériel est-il dans le véhicule ?', cuisine: 'Tous les plats de la commande sont-ils prêts à partir ?' }

export function CheckRows({ list, onToggle }: { list: Checklist; onToggle?: (key: string, checked: boolean) => void }) {
  return (
    <ul className="divide-y divide-line">
      {list.items.map((i) => (
        <li key={i.key}>
          <label className={`flex min-h-14 items-center gap-4 py-2 ${list.canCheck && onToggle ? 'cursor-pointer hover:bg-accent-soft' : ''}`}>
            <input type="checkbox" className="h-7 w-7 shrink-0 accent-[var(--c-accent)]" checked={i.checked} disabled={!list.canCheck || !onToggle} onChange={(e) => onToggle?.(i.key, e.target.checked)} />
            <span className="min-w-0 flex-1 font-semibold">{i.label}</span>
            <span className="shrink-0 text-xl font-semibold tabular-nums">{formatQuantity(i.quantity)}{i.unit !== 'pièce' && i.unit !== 'personne' ? <span className="text-sm"> {i.unit}</span> : null}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

// 6.7 : contrôle avant départ. Une liste incomplète avertit, elle ne bloque rien.
export function ChecklistCard({ eventId, list, onChange }: { eventId: string; list: Checklist; onChange: (o: EventOps) => void }) {
  const toast = useToast()
  const toggle = (key: string, checked: boolean) => setCheck(eventId, list.id, key, checked).then(onChange).catch((e) => toast.error(e instanceof ApiError ? e.message : 'La case n’a pas pu être cochée. Réessayez.'))
  return (
    <Card title={CHECKLIST_LABELS[list.id]} actions={list.total > 0 ? <Badge tone={list.complete ? 'ok' : 'warn'}>{list.complete ? 'Tout est vérifié' : `${list.done} sur ${list.total}`}</Badge> : undefined}>
      {list.total === 0 ? (
        <p>{list.id === 'logistique' ? 'Aucun matériel à charger pour cet événement.' : 'Aucun plat à contrôler pour cet événement.'}</p>
      ) : (
        <>
          <p className="mb-2">{list.canCheck ? QUESTION[list.id] : 'Coché par l’équipe concernée, le jour du départ.'}</p>
          <CheckRows list={list} onToggle={(k, c) => void toggle(k, c)} />
        </>
      )}
    </Card>
  )
}
