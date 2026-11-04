import { useEffect, useState } from 'react'
import { getNeeds, saveNeeds, type NeedsPayload } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import { GUESTS_PER, RESOURCE_KINDS, RESOURCE_LABELS, type ResourceNeeds } from '../../domain/feasibility'
import { Button, Card, Input, useToast } from '../../ui'

// US4A : besoins en personnel, véhicules et articles critiques. La règle propose, le commercial peut modifier.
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

  if (!data) return null
  const addable = data.items.filter((i) => !(i.id in items))

  const save = async (override?: ResourceNeeds) => {
    const value = override ?? (Object.fromEntries(RESOURCE_KINDS.map((k) => [k, Number(needs[k])])) as ResourceNeeds)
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

  return (
    <Card title="Besoins en ressources">
      <p className="mb-4 text-sm text-muted">
        Proposition automatique pour {guestCount ?? '—'} personnes : 1 serveur pour {GUESTS_PER.serveur} personnes, 1 cuisinier pour {GUESTS_PER.cuisinier}, 1 chauffeur et 1 véhicule par tranche de {GUESTS_PER.chauffeur}.
        {data.customized ? ' Ces besoins ont été modifiés à la main.' : ''}
      </p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {RESOURCE_KINDS.map((k) => (
          <Input key={k} label={RESOURCE_LABELS[k].short} inputMode="numeric" value={needs[k] ?? ''} disabled={readOnly} onChange={(e) => setNeeds((n) => ({ ...n, [k]: e.target.value }))} />
        ))}
      </div>

      <h3 className="mt-6 text-xl">Articles critiques nécessaires</h3>
      {Object.keys(items).length === 0 && <p className="mt-1 text-sm text-muted">Aucun article critique nécessaire pour ce dossier.</p>}
      <ul className="mt-2 space-y-2">
        {data.items.filter((i) => i.id in items).map((i) => (
          <li key={i.id} className="grid grid-cols-[1fr_7rem_auto] items-end gap-3">
            <p className="pb-2 font-medium">{i.name} <span className="text-sm font-normal text-muted">({i.stock} {i.unit} en stock)</span></p>
            <Input label="Quantité" inputMode="decimal" value={items[i.id]} disabled={readOnly} onChange={(e) => setItems((m) => ({ ...m, [i.id]: e.target.value }))} />
            {!readOnly && <Button variant="ghost" onClick={() => setItems(({ [i.id]: _, ...rest }) => rest)}>Retirer</Button>}
          </li>
        ))}
      </ul>
      {!readOnly && addable.length > 0 && (
        <label className="mt-3 block max-w-sm text-sm font-medium">
          Ajouter un article critique
          <select className="mt-1 min-h-11 w-full rounded-ui border border-line bg-surface px-3" value="" onChange={(e) => e.target.value && setItems((m) => ({ ...m, [e.target.value]: '1' }))}>
            <option value="">Choisir…</option>
            {addable.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
          </select>
        </label>
      )}

      {!readOnly && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button loading={busy} onClick={() => save()}>Enregistrer les besoins</Button>
          <Button variant="ghost" disabled={busy} onClick={() => save(data.suggestion)}>Revenir à la proposition automatique</Button>
        </div>
      )}
    </Card>
  )
}
