import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, PackageCheck, Truck } from 'lucide-react'
import { ApiError } from '../../data/http'
import { depart, listDepartures, type Departure } from '../../data/ops'
import { CHECKLIST_LABELS } from '../../domain/checklists'
import { addDays } from '../../domain/dates'
import { formatClock, formatTime, todayIso } from '../../domain/format'
import { Badge, Button, Card, ConfirmModal, EmptyState, PageHeader, Tabs, buttonClass, useToast } from '../../ui'
import { useAuth } from '../auth/AuthContext'
import { ChecklistCard } from './ChecklistCard'

// 6.8 : « Départs du jour ». Une question : qu'est-ce qui peut partir, et que reste-t-il à vérifier ? Le premier départ incomplet
// est ouvert. Un départ avec une liste incomplète reste possible, après un avertissement visible.
export function DeparturesPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const today = todayIso()
  const [day, setDay] = useState(today)
  const [items, setItems] = useState<Departure[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [warning, setWarning] = useState<{ id: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => listDepartures(day).then((r) => {
    setItems(r.departures)
    setOpen((o) => (o && r.departures.some((d) => d.id === o) ? o : (r.departures.find((d) => !d.departedAt && d.warning)?.id ?? null)))
  }).catch(() => {
    setItems([])
    toast.error('Impossible de charger les départs. Réessayez dans un instant.')
  }), [day, toast])
  useEffect(() => {
    void load()
  }, [load])

  const update = (d: Departure) => setItems((l) => (l ?? []).map((x) => (x.id === d.id ? d : x)))
  const leave = async (id: string, confirm = false) => {
    setBusy(true)
    try {
      const r = await depart(id, confirm)
      if (!r.ok) return setWarning({ id, text: r.warning })
      setWarning(null)
      toast.success('Le départ est enregistré.')
      setOpen(null)
      await load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Le départ n’a pas pu être enregistré. Réessayez.')
    } finally {
      setBusy(false)
    }
  }
  if (!profile) return null

  return (
    <div className="space-y-5">
      <PageHeader title="Départs du jour" text="Les listes cuisine et matériel se vérifient au moment du départ.">
        {(profile.role === 'admin_ceo' || profile.role === 'rh_logistique') && <Link to="/materiel" className={buttonClass('secondary')}><PackageCheck className="h-5 w-5" aria-hidden /> Matériel à préparer</Link>}
      </PageHeader>
      <Tabs label="Jour" value={day} onChange={(d) => { setItems(null); setOpen(null); setDay(d) }} tabs={[{ id: today, label: 'Aujourd’hui' }, { id: addDays(today, 1), label: 'Demain' }]} />
      {items === null ? <p>Chargement…</p> : items.length === 0 ? <EmptyState title="Aucun départ ce jour" /> : (
        <ul className="space-y-4">
          {items.map((d) => {
            const on = open === d.id
            return (
              <li key={d.id}>
                <Card tone={d.departureNote ? 'danger' : d.warning && day === today ? 'warn' : undefined}>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <p className="text-3xl font-semibold tabular-nums"><span className="sr-only">Départ à </span>{formatTime(d.departure)}</p>
                    <div className="min-w-0 flex-1 basis-60"><h2>{d.title}</h2><p className="text-sm">{d.location} · {d.reference}</p></div>
                    <div className="flex flex-wrap gap-2">
                      {d.departedAt ? <Badge tone={d.departureNote ? 'danger' : 'ok'}>{`Parti à ${formatClock(d.departedAt)}`}</Badge> : d.checklists.map((l) => <Badge key={l.id} tone={l.complete ? 'ok' : 'warn'}>{`${CHECKLIST_LABELS[l.id]} ${l.done}/${l.total}`}</Badge>)}
                    </div>
                    <Button aria-expanded={on} aria-label={`${on ? 'Fermer' : 'Ouvrir'} les listes : ${d.title}`} icon={on ? <ChevronUp className="h-5 w-5" aria-hidden /> : <ChevronDown className="h-5 w-5" aria-hidden />} onClick={() => setOpen(on ? null : d.id)}>{on ? 'Fermer' : 'Ouvrir'}</Button>
                  </div>
                  {d.departureNote && <p className="mt-3 font-semibold text-danger">Parti sans contrôle terminé. {d.departureNote}.</p>}
                  {on && (
                    <div className="mt-4 border-t border-line pt-4">
                      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">{d.checklists.map((l) => <ChecklistCard key={l.id} eventId={d.id} list={l} locked={d.departedAt !== null} onChange={update} />)}</div>
                      {d.canDepart && day === today && <Button className="mt-5 max-sm:w-full" icon={<Truck className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void leave(d.id)}>Enregistrer le départ</Button>}
                    </div>
                  )}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <ConfirmModal open={warning !== null} title="Partir avec une liste incomplète ?" message={warning ? `${warning.text}. Le CEO, le responsable événementiel et le maître d’hôtel seront prévenus.` : ''} confirmLabel="Partir quand même" danger onConfirm={() => warning && void leave(warning.id, true)} onCancel={() => setWarning(null)} />
    </div>
  )
}
