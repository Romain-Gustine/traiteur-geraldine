import { useEffect, useState } from 'react'
import { getNeeds, saveNeeds, type NeedsPayload } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import { RESOURCE_KINDS, RESOURCE_LABELS, type ResourceNeeds } from '../../domain/feasibility'
import { formatQuantity } from '../../domain/format'
import { Button, Card, Input, Select, useToast } from '../../ui'

// US4A et 6.8 : besoins du dossier, en NOMBRES (3 serveurs), pas en noms. Le personnel et le matériel suivent la même logique.
// Au stade du devis ils se règlent ici ; une commande se change avec « Modifier la commande ».
export function NeedsPanel({ eventId, guestCount, readOnly, refreshKey, onSaved }: { eventId: string; guestCount: number | null; readOnly: boolean; refreshKey: number; onSaved: () => void }) {
  const toast = useToast()
  const [data, setData] = useState<NeedsPayload | null>(null)
  const [needs, setNeeds] = useState<Record<string, string>>({})
  const [items, setItems] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const apply = (d: NeedsPayload) => {
    setData(d)
    setNeeds(Object.fromEntries(RESOURCE_KINDS.map((k) => [k, String(d.needs[k])])))
    setItems(Object.fromEntries(d.items.filter((i) => i.quantity > 0).map((i) => [i.id, String(i.quantity)])))
  }
  useEffect(() => {
    getNeeds(eventId).then(apply).catch(() => toast.error('Impossible de charger les besoins du dossier.'))
  }, [eventId, refreshKey, toast])

  if (!data) return <p>Chargement…</p>
  const word = (k: (typeof RESOURCE_KINDS)[number], n: number) => (n > 1 ? RESOURCE_LABELS[k].many : RESOURCE_LABELS[k].one)
  const chosen = data.items.filter((i) => i.id in items)
  const addable = data.items.filter((i) => !(i.id in items))

  if (readOnly) {
    return (
      <Card title="Ressources nécessaires">
        <ul className="grid grid-cols-2 gap-x-8 gap-y-1 md:grid-cols-3">
          {RESOURCE_KINDS.map((k) => <li key={k} className="flex justify-between gap-3 border-b border-line py-2"><span>{RESOURCE_LABELS[k].short}</span><strong className="tabular-nums">{data.needs[k]}</strong></li>)}
          {chosen.map((i) => <li key={i.id} className="flex justify-between gap-3 border-b border-line py-2"><span>{i.name}</span><strong className="tabular-nums">{formatQuantity(i.quantity)}</strong></li>)}
        </ul>
      </Card>
    )
  }

  const save = async (values: Record<string, string> = needs) => {
    const value = Object.fromEntries(RESOURCE_KINDS.map((k) => [k, values[k].trim() === '' ? NaN : Number(values[k])])) as ResourceNeeds
    if (RESOURCE_KINDS.some((k) => !Number.isInteger(value[k]) || value[k] < 0)) return toast.error('Indiquez des nombres entiers de 0 ou plus.')
    setBusy(true)
    try {
      apply(await saveNeeds(eventId, value, Object.entries(items).map(([itemId, q]) => ({ itemId, quantity: Number(q.replace(',', '.')) }))))
      toast.success('Les besoins du dossier ont été enregistrés.')
      onSaved()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Les besoins n’ont pas pu être enregistrés.')
    } finally {
      setBusy(false)
    }
  }
  const differs = RESOURCE_KINDS.some((k) => Number(needs[k]) !== data.suggestion[k])

  return (
    <Card title="Ressources nécessaires">
      <p className="mb-4">Proposition pour {guestCount ?? '—'} personnes : {RESOURCE_KINDS.map((k) => `${data.suggestion[k]} ${word(k, data.suggestion[k])}`).join(', ')}.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {RESOURCE_KINDS.map((k) => <Input key={k} label={RESOURCE_LABELS[k].short} inputMode="numeric" value={needs[k] ?? ''} onChange={(e) => setNeeds((n) => ({ ...n, [k]: e.target.value }))} />)}
      </div>
      <h3 className="mt-6">Matériel</h3>
      {chosen.length === 0 && <p className="mt-1">Aucun article à prévoir.</p>}
      <ul className="mt-1 divide-y divide-line">
        {chosen.map((i) => (
          <li key={i.id} className="flex min-h-14 items-center gap-3 py-2">
            <p className="min-w-0 flex-1"><span className="font-semibold">{i.name}</span> <span className="text-sm">({formatQuantity(i.stock)} en stock)</span></p>
            <input aria-label={`Quantité de ${i.name}`} inputMode="decimal" className="min-h-11 w-24 rounded-field border-2 border-control bg-surface px-3 text-right font-semibold tabular-nums" value={items[i.id]} onChange={(e) => setItems((m) => ({ ...m, [i.id]: e.target.value }))} />
            <Button variant="ghost" aria-label={`Retirer ${i.name}`} onClick={() => setItems(({ [i.id]: _, ...rest }) => rest)}>Retirer</Button>
          </li>
        ))}
      </ul>
      {addable.length > 0 && (
        <div className="mt-3 max-w-sm">
          <Select label="Ajouter un article" value="" onChange={(e) => e.target.value && setItems((m) => ({ ...m, [e.target.value]: '1' }))}>
            <option value="">Choisir…</option>
            {addable.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
        </div>
      )}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Button loading={busy} onClick={() => void save()}>Enregistrer les besoins</Button>
        {differs && <Button variant="ghost" disabled={busy} onClick={() => void save({ ...needs, ...Object.fromEntries(RESOURCE_KINDS.map((k) => [k, String(data.suggestion[k])])) })}>Revenir à la proposition</Button>}
      </div>
    </Card>
  )
}
