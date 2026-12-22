import { useEffect, useState } from 'react'
import { getNeeds, saveNeeds, type NeedsPayload } from '../../data/feasibility'
import { ApiError } from '../../data/http'
import { RESOURCE_KINDS, RESOURCE_LABELS, type ResourceNeeds } from '../../domain/feasibility'
import { formatQuantity } from '../../domain/format'
import { Button, Card, Input, Select, useToast } from '../../ui'

// US4A et 6.5 : besoins du dossier. À la commande, on fixe des NOMBRES (3 serveurs), pas des noms.
// `part` : la section « Équipe » montre le personnel, « Matériel et livraison » les véhicules et les articles.
export function NeedsPanel({ eventId, guestCount, readOnly, refreshKey, part, onSaved }: { eventId: string; guestCount: number | null; readOnly: boolean; refreshKey: number; part: 'equipe' | 'materiel'; onSaved: () => void }) {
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
  const kinds = part === 'equipe' ? (['serveur', 'cuisinier', 'chauffeur'] as const) : (['vehicule'] as const)
  const addable = data.items.filter((i) => !(i.id in items))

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
  const differs = kinds.some((k) => Number(needs[k]) !== data.suggestion[k])

  return (
    <Card title={part === 'equipe' ? 'Personnel nécessaire' : 'Véhicules et matériel nécessaires'}>
      <p className="mb-4">Proposition calculée pour {guestCount ?? '—'} personnes : {kinds.map((k) => `${data.suggestion[k]} ${data.suggestion[k] > 1 ? RESOURCE_LABELS[k].many : RESOURCE_LABELS[k].one}`).join(', ')}.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {kinds.map((k) => <Input key={k} label={RESOURCE_LABELS[k].short} inputMode="numeric" value={needs[k] ?? ''} disabled={readOnly} onChange={(e) => setNeeds((n) => ({ ...n, [k]: e.target.value }))} />)}
      </div>
      {part === 'materiel' && (
        <>
          <h3 className="mt-6">Articles</h3>
          {Object.keys(items).length === 0 && <p className="mt-1">Aucun article à prévoir.</p>}
          <ul className="mt-1 divide-y divide-line">
            {data.items.filter((i) => i.id in items).map((i) => (
              <li key={i.id} className="flex min-h-14 items-center gap-3 py-2">
                <p className="min-w-0 flex-1"><span className="font-semibold">{i.name}</span> <span className="text-sm">({formatQuantity(i.stock)} en stock)</span></p>
                <input aria-label={`Quantité de ${i.name}`} inputMode="decimal" className="min-h-11 w-24 rounded-ui border-2 border-control bg-surface px-3 text-right font-semibold tabular-nums disabled:border-line disabled:bg-stripe" value={items[i.id]} disabled={readOnly} onChange={(e) => setItems((m) => ({ ...m, [i.id]: e.target.value }))} />
                {!readOnly && <Button variant="ghost" onClick={() => setItems(({ [i.id]: _, ...rest }) => rest)}>Retirer</Button>}
              </li>
            ))}
          </ul>
          {!readOnly && addable.length > 0 && (
            <div className="mt-3 max-w-sm">
              <Select label="Ajouter un article" value="" onChange={(e) => e.target.value && setItems((m) => ({ ...m, [e.target.value]: '1' }))}>
                <option value="">Choisir…</option>
                {addable.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </Select>
            </div>
          )}
        </>
      )}
      {!readOnly && (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <Button loading={busy} onClick={() => void save()}>Enregistrer les besoins</Button>
          {differs && <Button variant="ghost" disabled={busy} onClick={() => void save({ ...needs, ...Object.fromEntries(kinds.map((k) => [k, String(data.suggestion[k])])) })}>Revenir à la proposition</Button>}
        </div>
      )}
    </Card>
  )
}
