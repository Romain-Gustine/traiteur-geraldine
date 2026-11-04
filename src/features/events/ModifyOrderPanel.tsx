import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert, Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import type { EventRecord } from '../../data/events'
import { ApiError } from '../../data/http'
import { getModificationInfo, modifyOrder, type ModificationInfo } from '../../data/modifications'
import { listProducts, type Product } from '../../data/products'
import { listQuoteLines, type QuoteLine } from '../../data/quoteLines'
import { formatDateTime, formatEuro, parseDecimal } from '../../domain/format'
import type { Changeset, LineChange } from '../../domain/modification'
import { Badge, Button, Card, Input, Select, Textarea, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'

type LineDraft = { id: string; label: string; quantity: string; price: string; remove: boolean }
type NewLine = { productId: string; quantity: string; price: string }

// US6 : modifier une commande (statut Commandé) directement sur la fiche, sans ressaisie ailleurs.
// Le serveur décide : modification appliquée (jusqu'à J-7, ou toujours pour l'administrateur) ou demande en attente d'accord.
// Les messages de dépassement de ressources (US6-4) et le forçage du CEO (US4A) sont expliqués ici.
export function ModifyOrderPanel({ event, refreshKey, onChanged }: { event: EventRecord; refreshKey: number; onChanged: () => void }) {
  const toast = useToast()
  const { profile } = useAuth()
  const [info, setInfo] = useState<ModificationInfo | null>(null)
  const [editing, setEditing] = useState(false)
  const [lines, setLines] = useState<QuoteLine[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [fields, setFields] = useState({ guestCount: '', startTime: '', endTime: '', location: '' })
  const [drafts, setDrafts] = useState<LineDraft[]>([])
  const [added, setAdded] = useState<NewLine[]>([])
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ message: string; details: string[] } | null>(null)

  const loadInfo = useCallback(() => getModificationInfo(event.id).then(setInfo).catch(() => setInfo(null)), [event.id])
  useEffect(() => {
    void loadInfo()
  }, [loadInfo, refreshKey])

  const start = async () => {
    const [l, p] = await Promise.all([listQuoteLines(event.id), listProducts()])
    setLines(l)
    setProducts(p)
    setFields({ guestCount: String(event.guestCount ?? ''), startTime: event.startTime?.slice(0, 5) ?? '', endTime: event.endTime?.slice(0, 5) ?? '', location: event.location ?? '' })
    setDrafts(l.map((x) => ({ id: x.id, label: x.label, quantity: String(x.quantity).replace('.', ','), price: String(x.unitPrice).replace('.', ','), remove: false })))
    setAdded([])
    setReason('')
    setProblem(null)
    setEditing(true)
  }

  // Ne transmet que ce qui a réellement changé.
  const buildChangeset = (): Changeset | string => {
    const f: NonNullable<Changeset['fields']> = {}
    const guests = parseInt(fields.guestCount, 10)
    if (!Number.isInteger(guests) || guests <= 0) return 'Le nombre de personnes doit être un nombre entier supérieur à 0.'
    if (guests !== event.guestCount) f.guestCount = guests
    if (fields.startTime && fields.startTime !== event.startTime?.slice(0, 5)) f.startTime = fields.startTime
    if (fields.endTime && fields.endTime !== event.endTime?.slice(0, 5)) f.endTime = fields.endTime
    if (fields.location.trim() !== (event.location ?? '')) f.location = fields.location.trim()
    const ls: LineChange[] = []
    for (const d of drafts) {
      const orig = lines.find((x) => x.id === d.id)!
      if (d.remove) { ls.push({ op: 'remove', lineId: d.id }); continue }
      const q = parseDecimal(d.quantity)
      const p = parseDecimal(d.price)
      if (!(q > 0) || !(p >= 0)) return `Ligne « ${d.label} » : indiquez une quantité supérieure à 0 et un prix de 0 € ou plus.`
      if (q !== orig.quantity || p !== orig.unitPrice) ls.push({ op: 'update', lineId: d.id, ...(q !== orig.quantity ? { quantity: q } : {}), ...(p !== orig.unitPrice ? { unitPrice: p } : {}) })
    }
    for (const n of added) {
      const q = parseDecimal(n.quantity)
      const p = parseDecimal(n.price)
      if (!n.productId || !(q > 0) || !(p >= 0)) return 'Pour la nouvelle ligne, choisissez un produit, une quantité supérieure à 0 et un prix de 0 € ou plus.'
      ls.push({ op: 'add', productId: n.productId, quantity: q, unitPrice: p })
    }
    return { fields: f, lines: ls }
  }

  const submit = async () => {
    const cs = buildChangeset()
    if (typeof cs === 'string') return setProblem({ message: cs, details: [] })
    setBusy(true)
    setProblem(null)
    try {
      const r = await modifyOrder(event.id, cs, reason.trim() || undefined)
      if (!r.ok) return setProblem(r.failure)
      toast.success(r.result.applied ? `La modification est enregistrée.${r.result.notified ? ` ${r.result.notified} personne${r.result.notified > 1 ? 's ont' : ' a'} été prévenue${r.result.notified > 1 ? 's' : ''}.` : ''}` : 'Votre demande a été envoyée à l’administrateur pour accord.')
      setEditing(false)
      await loadInfo()
      onChanged()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  if (!info) return null
  const canEdit = info.mode !== 'refuse'
  const isAdmin = profile?.role === 'admin_ceo'

  return (
    <Card title="Modifier la commande">
      <p className="text-muted">{info.explanation}</p>

      {(info.warnings.length > 0) && (
        <div role="status" className="mt-4 rounded-ui border border-warn bg-warn-bg p-4 text-warn">
          <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-5 w-5" aria-hidden /> Ressources insuffisantes pour cet événement</p>
          <ul className="ml-7 mt-1 list-disc">{info.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          <p className="mt-2 text-sm">La commande reste valable : ce message prévient la logistique et le tableau de bord de la semaine.</p>
          {info.forced && <p className="mt-2 text-sm">Validation forcée par {info.forced.by} le {formatDateTime(info.forced.at)} — « {info.forced.justification} »</p>}
        </div>
      )}

      {info.pending.length > 0 && (
        <div className="mt-4 space-y-2 rounded-ui border border-line p-4">
          <p className="flex items-center gap-2 font-medium"><Clock className="h-5 w-5" aria-hidden /> Demande de modification en attente d’accord</p>
          {info.pending.map((p) => (
            <div key={p.id}>
              <p className="text-sm text-muted">{p.requestedBy} · {formatDateTime(p.requestedAt)}</p>
              <ul className="list-disc pl-5">{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
          ))}
          {isAdmin && <Link className="inline-flex min-h-11 items-center text-accent underline" to="/modifications">Accepter ou refuser</Link>}
        </div>
      )}

      {canEdit && !editing && (
        <div className="mt-4">
          <Button icon={<Pencil className="h-5 w-5" aria-hidden />} onClick={start}>Modifier la commande</Button>
        </div>
      )}

      {editing && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Input label="Nombre de personnes" inputMode="numeric" value={fields.guestCount} onChange={(e) => setFields((f) => ({ ...f, guestCount: e.target.value }))} />
            <Input label="Heure de début" type="time" value={fields.startTime} onChange={(e) => setFields((f) => ({ ...f, startTime: e.target.value }))} />
            <Input label="Heure de fin" type="time" value={fields.endTime} onChange={(e) => setFields((f) => ({ ...f, endTime: e.target.value }))} />
          </div>
          <Input label="Lieu (adresse)" value={fields.location} onChange={(e) => setFields((f) => ({ ...f, location: e.target.value }))} />

          <div>
            <h3 className="text-xl">Lignes du devis</h3>
            <ul className="mt-2 divide-y divide-line">
              {drafts.map((d, i) => (
                <li key={d.id} className={`grid gap-3 py-3 md:grid-cols-[1fr_7rem_8rem_auto] md:items-end ${d.remove ? 'opacity-60' : ''}`}>
                  <p className={`font-medium ${d.remove ? 'line-through' : ''}`}>{d.label}</p>
                  <Input label="Quantité" inputMode="decimal" disabled={d.remove} value={d.quantity} onChange={(e) => setDrafts((l) => l.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                  <Input label="Prix unitaire (€)" inputMode="decimal" disabled={d.remove} value={d.price} onChange={(e) => setDrafts((l) => l.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                  <Button variant="ghost" icon={<Trash2 className="h-5 w-5" aria-hidden />} onClick={() => setDrafts((l) => l.map((x, j) => (j === i ? { ...x, remove: !x.remove } : x)))}>{d.remove ? 'Garder la ligne' : 'Retirer la ligne'}</Button>
                </li>
              ))}
              {added.map((n, i) => (
                <li key={`new-${i}`} className="grid gap-3 py-3 md:grid-cols-[1fr_7rem_8rem_auto] md:items-end">
                  <Select label="Nouveau produit" value={n.productId} onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value)
                    setAdded((l) => l.map((x, j) => (j === i ? { ...x, productId: e.target.value, price: p?.salePrice != null ? String(p.salePrice).replace('.', ',') : x.price } : x)))
                  }}>
                    <option value="">Choisir…</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.category} — {p.name}</option>)}
                  </Select>
                  <Input label="Quantité" inputMode="decimal" value={n.quantity} onChange={(e) => setAdded((l) => l.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                  <Input label="Prix unitaire (€)" inputMode="decimal" value={n.price} onChange={(e) => setAdded((l) => l.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                  <Button variant="ghost" icon={<Trash2 className="h-5 w-5" aria-hidden />} onClick={() => setAdded((l) => l.filter((_, j) => j !== i))}>Annuler l’ajout</Button>
                </li>
              ))}
            </ul>
            <Button className="mt-2" icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => setAdded((l) => [...l, { productId: '', quantity: String(event.guestCount ?? 1), price: '' }])}>Ajouter une ligne</Button>
          </div>

          {isAdmin && (
            <Textarea label="Motif de dérogation de prix (administrateur, facultatif)" hint={`Nécessaire seulement si un prix passe sous le minimum. Total actuel du devis : ${formatEuro(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0))}.`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          )}

          {problem && (
            <div role="alert" className="rounded-ui border border-danger bg-danger-bg p-4 text-danger">
              <p className="font-medium">{problem.message}</p>
              {problem.details.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm">{problem.details.map((d) => <li key={d}>{d}</li>)}</ul>}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button variant="primary" loading={busy} onClick={submit}>{info.mode === 'demande' ? 'Envoyer la demande à l’administrateur' : 'Enregistrer la modification'}</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>
          </div>
        </div>
      )}
      {!canEdit && !editing && info.pending.length === 0 && info.warnings.length === 0 && <Badge tone="info">Aucune modification possible pour votre rôle</Badge>}
    </Card>
  )
}
