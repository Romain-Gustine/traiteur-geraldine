import { useEffect, useState } from 'react'
import { Clock3, MapPin, Plus, Trash2, Users, UsersRound, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import type { EventRecord } from '../../data/events'
import { getNeeds, type NeedsPayload } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import { modifyOrder, type ModificationInfo } from '../../data/modifications'
import { listProducts, type Product } from '../../data/products'
import type { QuoteLine } from '../../data/quoteLines'
import { RESOURCE_KINDS, RESOURCE_LABELS, type ResourceNeeds } from '../../domain/feasibility'
import { formatQuantity, parseDecimal } from '../../domain/format'
import { CHANGE_KINDS, CHANGE_KIND_LABELS, type ChangeKind, type Changeset, type LineChange } from '../../domain/modification'
import { Alert, Button, Input, Modal, Select, useToast } from '../../ui'
import { comma, money } from './useQuoteLines'

const ICONS: Record<ChangeKind, LucideIcon> = { personnes: Users, horaires: Clock3, menu: UtensilsCrossed, ressources: UsersRound, lieu: MapPin }
type LineDraft = { id: string; quantity: string; price: string; remove: boolean }
type NewLine = { productId: string; quantity: string; price: string }

// US6 et 6.3 : modifier une commande. On choisit d'abord CE qui change, puis on ne remplit que cela. Au-delà de la limite (24 h),
// rien n'est refusé : la fenêtre prévient que la modification part en demande d'accord au CEO.
export function ModifyOrderModal({ event, info, lines, isCeo, onClose, onDone }: { event: EventRecord; info: ModificationInfo; lines: readonly QuoteLine[]; isCeo: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [kinds, setKinds] = useState<ChangeKind[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [current, setCurrent] = useState<NeedsPayload | null>(null)
  const [needs, setNeeds] = useState<Record<string, string>>({})
  const [items, setItems] = useState<Record<string, string>>({})
  const [fields, setFields] = useState({ guestCount: String(event.guestCount ?? ''), startTime: event.startTime?.slice(0, 5) ?? '', endTime: event.endTime?.slice(0, 5) ?? '', location: event.location ?? '', onsiteContact: event.onsiteContact ?? '' })
  const [drafts, setDrafts] = useState<LineDraft[]>(lines.map((x) => ({ id: x.id, quantity: comma(x.quantity), price: money(x.unitPrice), remove: false })))
  const [added, setAdded] = useState<NewLine[]>([])
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ message: string; details: string[] } | null>(null)

  useEffect(() => {
    listProducts().then(setProducts).catch(() => undefined)
    getNeeds(event.id).then((n) => {
      setCurrent(n)
      setNeeds(Object.fromEntries(RESOURCE_KINDS.map((k) => [k, String(n.needs[k])])))
    }).catch(() => undefined)
  }, [event.id])
  const material = (current?.items ?? []).filter((i) => i.kind === 'materiel')

  const on = (k: ChangeKind) => kinds.includes(k)
  const toggle = (k: ChangeKind) => setKinds((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))
  const set = (k: keyof typeof fields) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [k]: e.target.value }))
  const edit = (i: number, p: Partial<LineDraft>) => setDrafts((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const editNew = (i: number, p: Partial<NewLine>) => setAdded((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)))

  // Ne transmet que ce qui a réellement changé, dans les rubriques choisies.
  const build = (): Changeset | string => {
    const f: NonNullable<Changeset['fields']> = {}
    if (on('personnes')) {
      const n = Number(fields.guestCount)
      if (!Number.isInteger(n) || n <= 0) return 'Le nombre de personnes doit être un nombre entier supérieur à 0.'
      if (n !== event.guestCount) f.guestCount = n
    }
    if (on('horaires')) {
      if (fields.startTime && fields.startTime !== event.startTime?.slice(0, 5)) f.startTime = fields.startTime
      if (fields.endTime && fields.endTime !== event.endTime?.slice(0, 5)) f.endTime = fields.endTime
    }
    if (on('lieu')) {
      if (fields.location.trim() !== (event.location ?? '')) f.location = fields.location.trim()
      if (fields.onsiteContact.trim() !== (event.onsiteContact ?? '')) f.onsiteContact = fields.onsiteContact.trim()
    }
    const ls: LineChange[] = []
    if (on('menu')) {
      for (const d of drafts) {
        const orig = lines.find((x) => x.id === d.id)!
        if (d.remove) { ls.push({ op: 'remove', lineId: d.id }); continue }
        const q = parseDecimal(d.quantity)
        const p = parseDecimal(d.price)
        if (!(q > 0) || !(p >= 0)) return `« ${orig.label} » : indiquez une quantité supérieure à 0 et un prix de 0 € ou plus.`
        if (q !== orig.quantity || p !== orig.unitPrice) ls.push({ op: 'update', lineId: d.id, ...(q !== orig.quantity ? { quantity: q } : {}), ...(p !== orig.unitPrice ? { unitPrice: p } : {}) })
      }
      for (const n of added) {
        const q = parseDecimal(n.quantity)
        const p = parseDecimal(n.price)
        if (!n.productId || !(q > 0) || !(p >= 0)) return 'Nouveau plat : choisissez un produit, une quantité et un prix.'
        ls.push({ op: 'add', productId: n.productId, quantity: q, unitPrice: p })
      }
    }
    const nextNeeds: Partial<ResourceNeeds> = {}
    const its: NonNullable<Changeset['items']> = []
    if (on('ressources') && current) {
      for (const k of RESOURCE_KINDS) {
        const n = needs[k].trim() === '' ? NaN : Number(needs[k])
        if (!Number.isInteger(n) || n < 0) return 'Équipe et véhicules : indiquez des nombres entiers de 0 ou plus.'
        if (n !== current.needs[k]) nextNeeds[k] = n
      }
      for (const i of material) {
        if (items[i.id] === undefined) continue
        const n = items[i.id].trim() === '' ? 0 : Number(items[i.id])
        if (!Number.isInteger(n) || n < 0) return `${i.name} : indiquez un nombre entier de 0 ou plus.`
        if (n !== i.quantity) its.push({ itemId: i.id, quantity: n })
      }
    }
    return { fields: f, lines: ls, needs: nextNeeds, items: its }
  }
  const asks = info.mode === 'demande'

  const submit = async () => {
    const draft = build()
    if (typeof draft === 'string') return setProblem({ message: draft, details: [] })
    setBusy(true)
    setProblem(null)
    try {
      const r = await modifyOrder(event.id, draft, reason.trim() || undefined)
      if (!r.ok) return setProblem(r.failure)
      const n = r.result.notified ?? 0
      toast.success(r.result.applied ? `La modification est enregistrée.${n > 0 ? ` ${n} personne${n > 1 ? 's ont' : ' a'} été prévenue${n > 1 ? 's' : ''}.` : ''}` : 'Votre demande est envoyée au CEO. Vous serez prévenu de sa réponse.')
      onDone()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open wide title="Modifier la commande" onClose={onClose}>
      <div className="space-y-6">
        <Alert tone={asks ? 'warn' : 'info'} title={asks ? 'L’accord du CEO est nécessaire' : undefined}>{info.explanation}</Alert>
        <fieldset>
          <legend className="mb-2 text-lg font-semibold">Qu’est-ce qui change ?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {CHANGE_KINDS.map((k) => {
              const Icon = ICONS[k]
              return (
                <button key={k} type="button" aria-pressed={on(k)} onClick={() => toggle(k)} className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-ui border-2 p-2 text-center font-semibold leading-tight ${on(k) ? 'border-accent bg-accent text-accent-contrast' : 'border-control bg-surface hover:bg-accent-soft'}`}>
                  <Icon className="h-6 w-6" aria-hidden /> {CHANGE_KIND_LABELS[k]}
                </button>
              )
            })}
          </div>
        </fieldset>

        {on('personnes') && <Input label="Nombre de personnes" inputMode="numeric" value={fields.guestCount} onChange={set('guestCount')} hint={`Aujourd’hui : ${event.guestCount}. Les plats comptés par personne, le matériel et l’équipe nécessaire suivent automatiquement.`} />}
        {on('horaires') && (
          <div className="grid grid-cols-2 gap-4">
            <Input label="Heure de début" type="time" value={fields.startTime} onChange={set('startTime')} />
            <Input label="Heure de fin" type="time" value={fields.endTime} onChange={set('endTime')} />
          </div>
        )}
        {on('lieu') && (
          <div className="space-y-4">
            <Input label="Lieu (adresse)" value={fields.location} onChange={set('location')} />
            <Input label="Contact sur place" value={fields.onsiteContact} onChange={set('onsiteContact')} hint="Nom et téléphone" />
          </div>
        )}

        {on('menu') && (
          <div>
            <h3>Menu</h3>
            <ul className="mt-1 divide-y divide-line">
              {drafts.map((d, i) => {
                const label = lines.find((x) => x.id === d.id)!.label
                return (
                  <li key={d.id} className="grid grid-cols-2 items-end gap-3 py-3 sm:grid-cols-[1fr_6rem_7rem_auto]">
                    <p className={`self-center font-semibold max-sm:col-span-2 ${d.remove ? 'line-through' : ''}`}>{label}</p>
                    <Input label="Quantité" inputMode="decimal" disabled={d.remove} value={d.quantity} onChange={(e) => edit(i, { quantity: e.target.value })} />
                    <Input label="Prix (€)" inputMode="decimal" disabled={d.remove} value={d.price} onChange={(e) => edit(i, { price: e.target.value })} />
                    <Button variant="ghost" aria-label={d.remove ? `Garder ${label}` : `Retirer ${label}`} onClick={() => edit(i, { remove: !d.remove })}>{d.remove ? 'Garder' : 'Retirer'}</Button>
                  </li>
                )
              })}
              {added.map((n, i) => (
                <li key={`n${i}`} className="grid grid-cols-2 items-end gap-3 py-3 sm:grid-cols-[1fr_6rem_7rem_auto]">
                  <div className="max-sm:col-span-2">
                    <Select label="Nouveau plat" value={n.productId} onChange={(e) => editNew(i, { productId: e.target.value, price: money(products.find((p) => p.id === e.target.value)?.salePrice ?? 0) })}>
                      <option value="">Choisir…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </div>
                  <Input label="Quantité" inputMode="decimal" value={n.quantity} onChange={(e) => editNew(i, { quantity: e.target.value })} />
                  <Input label="Prix (€)" inputMode="decimal" value={n.price} onChange={(e) => editNew(i, { price: e.target.value })} />
                  <Button variant="ghost" aria-label="Annuler ce nouveau plat" onClick={() => setAdded((l) => l.filter((_, j) => j !== i))}><Trash2 className="h-5 w-5" aria-hidden /></Button>
                </li>
              ))}
            </ul>
            <Button className="mt-2" icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => setAdded((l) => [...l, { productId: '', quantity: String(event.guestCount ?? 1), price: '' }])}>Ajouter un plat</Button>
            {isCeo && <div className="mt-4"><Input label="Motif, si un prix passe sous le minimum" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></div>}
          </div>
        )}

        {on('ressources') && current && (
          <div>
            <h3>Équipe et véhicules nécessaires</h3>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {RESOURCE_KINDS.map((k) => <Input key={k} label={RESOURCE_LABELS[k].short} inputMode="numeric" value={needs[k] ?? ''} onChange={(e) => setNeeds((n) => ({ ...n, [k]: e.target.value }))} />)}
            </div>
            <h3 className="mt-5">Matériel</h3>
            <ul className="mt-1 divide-y divide-line">
              {material.map((i) => (
                <li key={i.id} className="flex min-h-14 items-center gap-3 py-2">
                  <p className="min-w-0 flex-1"><span className="font-semibold">{i.name}</span> <span className="text-sm">({formatQuantity(i.stock)} en stock)</span></p>
                  <input aria-label={`Quantité de ${i.name}`} inputMode="numeric" className="min-h-11 w-24 rounded-field border-2 border-control bg-surface px-3 text-right font-semibold tabular-nums" value={items[i.id] ?? String(i.quantity)} onChange={(e) => setItems((m) => ({ ...m, [i.id]: e.target.value }))} />
                </li>
              ))}
            </ul>
          </div>
        )}

        {problem && <Alert live tone="danger" title={problem.message}>{problem.details.length > 0 && <ul>{problem.details.map((d) => <li key={d}>{d}</li>)}</ul>}</Alert>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={busy} disabled={kinds.length === 0} onClick={() => void submit()}>{asks ? 'Envoyer la demande d’accord' : 'Enregistrer la modification'}</Button>
        </div>
      </div>
    </Modal>
  )
}
