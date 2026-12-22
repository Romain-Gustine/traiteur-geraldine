import { useState } from 'react'
import { Check, Pencil } from 'lucide-react'
import { ApiError } from '../../data/http'
import { validateProposal, type EventOps, type ProposalBody, type Proposals } from '../../data/ops'
import { formatDateTime, formatQuantity, formatTime } from '../../domain/format'
import { PROPOSAL_LABELS, PROPOSAL_STATUS_LABELS, staffPhrase, type ProposalDomain, type ProposalStatus } from '../../domain/proposals'
import { Badge, Button, Card, Input, useToast, type Tone } from '../../ui'

export const PROPOSAL_TONE: Record<ProposalStatus, Tone> = { a_valider: 'info', validee: 'ok', a_revalider: 'warn' }

// Phrase courte : ce que le système propose, ou ce qui a été validé.
export function proposalPhrase(p: Proposals, d: ProposalDomain): string {
  if (d === 'rh') return staffPhrase(p.rh.needs)
  if (d === 'cuisine') return p.cuisine.readyTime ? `Plats prêts à ${formatTime(p.cuisine.readyTime)}` : 'Heure à indiquer (l’événement n’a pas encore d’heure de début)'
  const l = p.logistique
  return [`${l.vehicule} véhicule${l.vehicule > 1 ? 's' : ''}`, ...l.items.filter((i) => i.quantity > 0).map((i) => `${formatQuantity(i.quantity)} ${i.name.toLowerCase()}`)].join(', ')
}

// 6.5 : proposition calculée par des règles explicites. « Valider la proposition », telle quelle ou corrigée.
export function ProposalCard({ eventId, domain, proposals, guestCount, onChange, primary }: { eventId: string; domain: ProposalDomain; proposals: Proposals; guestCount: number | null; onChange: (o: EventOps) => void; primary?: boolean }) {
  const toast = useToast()
  const p = proposals[domain]
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})

  const initial = (): Record<string, string> => {
    if (domain === 'rh') return Object.fromEntries(Object.entries(proposals.rh.needs).map(([k, v]) => [k, String(v)]))
    if (domain === 'cuisine') return { readyTime: proposals.cuisine.readyTime ?? '' }
    return { vehicule: String(proposals.logistique.vehicule), ...Object.fromEntries(proposals.logistique.items.map((i) => [i.id, String(i.quantity)])) }
  }
  const submit = async () => {
    const v = editing ? values : initial()
    const n = (k: string) => Number((v[k] ?? '').replace(',', '.') || 0)
    const body: ProposalBody =
      domain === 'rh' ? { needs: { serveur: n('serveur'), cuisinier: n('cuisinier'), chauffeur: n('chauffeur') } }
      : domain === 'cuisine' ? { readyTime: v.readyTime }
      : { vehicule: n('vehicule'), items: proposals.logistique.items.map((i) => ({ itemId: i.id, quantity: n(i.id) })) }
    setBusy(true)
    try {
      onChange(await validateProposal(eventId, domain, body))
      toast.success(`${PROPOSAL_LABELS[domain]} : la proposition est validée.`)
      setEditing(false)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La proposition n’a pas pu être validée. Réessayez.')
    } finally {
      setBusy(false)
    }
  }
  const field = (k: string, label: string, hint?: string) => (
    <Input key={k} label={label} hint={hint} inputMode="numeric" value={values[k] ?? ''} onChange={(e) => setValues((s) => ({ ...s, [k]: e.target.value }))} />
  )

  return (
    <Card title={PROPOSAL_LABELS[domain]} tone={p.status === 'a_revalider' ? 'warn' : undefined} actions={<Badge tone={PROPOSAL_TONE[p.status]}>{PROPOSAL_STATUS_LABELS[p.status]}</Badge>}>
      {!editing ? (
        <>
          <p className="text-xl font-semibold">{proposalPhrase(proposals, domain)}</p>
          <p className="mt-1 text-muted">
            {p.status === 'validee' ? `Validé par ${p.validatedBy ?? '—'}${p.validatedAt ? ` le ${formatDateTime(p.validatedAt)}` : ''}` : p.status === 'a_revalider' ? 'La commande a changé depuis la validation : vérifiez et validez à nouveau.' : `Proposition calculée pour ${guestCount ?? '—'} personnes`}
          </p>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {domain === 'rh' && [field('serveur', 'Serveurs'), field('cuisinier', 'Cuisiniers'), field('chauffeur', 'Chauffeurs')]}
          {domain === 'cuisine' && <Input label="Plats prêts à" type="time" value={values.readyTime ?? ''} onChange={(e) => setValues({ readyTime: e.target.value })} />}
          {domain === 'logistique' && [field('vehicule', 'Véhicules'), ...proposals.logistique.items.map((i) => field(i.id, i.name, `${formatQuantity(i.stock)} en stock`))]}
        </div>
      )}
      {p.canValidate && (
        <div className="mt-4 flex flex-wrap gap-3 print:hidden">
          {(editing || p.status !== 'validee') && <Button variant={primary ? 'primary' : 'secondary'} icon={<Check className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void submit()}>Valider la proposition</Button>}
          {!editing && <Button variant={p.status === 'validee' ? 'secondary' : 'ghost'} icon={<Pencil className="h-5 w-5" aria-hidden />} onClick={() => { setValues(initial()); setEditing(true) }}>Modifier</Button>}
          {editing && <Button variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>}
        </div>
      )}
    </Card>
  )
}
