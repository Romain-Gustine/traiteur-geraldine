import { useCallback, useEffect, useState } from 'react'
import { CalendarPlus, Pencil } from 'lucide-react'
import { getTeamDay, removeShift, saveHours, saveShift, type DayPerson } from '../../data/assignments'
import { ApiError } from '../../data/http'
import { ASSIGN_ROLE_LABELS } from '../../domain/assignments'
import { formatTime, formatWeekdayShort } from '../../domain/format'
import { SHIFT_PLACES, SHIFT_PLACE_LABELS, type ShiftPlace } from '../../domain/shifts'
import { Alert, Badge, Button, Disclosure, Input, Modal, Search, Select, matches, useToast } from '../../ui'

// Personnes groupées par poste (6.2), dans un ordre toujours identique.
const GROUPS: { id: string; label: string; is: (p: DayPerson) => boolean }[] = [
  { id: 'maitre', label: 'Maîtres d’hôtel', is: (p) => p.role === 'maitre_hotel' },
  { id: 'serveur', label: 'Serveurs', is: (p) => p.fieldSubtype === 'serveur' },
  { id: 'chauffeur', label: 'Chauffeurs', is: (p) => p.fieldSubtype === 'chauffeur' },
  { id: 'cuisinier', label: 'Cuisiniers', is: (p) => p.fieldSubtype === 'cuisinier' },
  { id: 'flexi', label: 'Flexi-jobs', is: (p) => p.fieldSubtype === 'flexi_job' },
]
type Editing = { person: DayPerson; assignmentId?: string; what: string; start: string; end: string; place: ShiftPlace; shiftId?: string }

// 6.2 : qui fait quoi ce jour-là, et à quelles heures. Les RH encodent aussi la journée du personnel sans événement (cuisiniers,
// dépôt) ; un flexi-job « cuisinier » se planifie ici un jour en cuisine.
export function TeamDay({ day }: { day: string }) {
  const toast = useToast()
  const [people, setPeople] = useState<DayPerson[] | null>(null)
  const [query, setQuery] = useState('')
  const [edit, setEdit] = useState<Editing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => getTeamDay(day).then((r) => setPeople(r.people)).catch(() => {
    setPeople([])
    toast.error('Impossible de charger les heures de l’équipe.')
  }), [day, toast])
  useEffect(() => {
    void load()
  }, [load])
  if (!people) return <p>Chargement…</p>

  const open = (e: Editing) => {
    setError(null)
    setEdit(e)
  }
  const places = (p: DayPerson): ShiftPlace[] => (p.fieldSubtype === 'cuisinier' ? ['cuisine'] : p.fieldSubtype === 'flexi_job' ? [...SHIFT_PLACES] : SHIFT_PLACES.filter((x) => x !== 'cuisine'))
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      toast.success(done)
      setEdit(null)
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.')
    } finally {
      setBusy(false)
    }
  }
  const save = (e: Editing) => run(() => (e.assignmentId ? saveHours(e.assignmentId, e.start, e.end) : saveShift({ userId: e.person.id, day, start: e.start, end: e.end, place: e.place })), `Les heures de ${e.person.name} sont enregistrées.`)

  return (
    <div className="space-y-3">
      <Search className="max-w-md" label="Chercher un nom" value={query} onChange={setQuery} />
      {GROUPS.map((g) => {
        const list = people.filter((p) => g.is(p) && matches(query, p.name))
        const working = list.filter((p) => p.events.length > 0 || p.shift)
        if (list.length === 0) return null
        // Ceux qui travaillent d'abord, puis les disponibles, puis les absents.
        const rank = (p: DayPerson) => (p.events.length > 0 || p.shift ? 0 : p.absent ? 3 : p.available ? 1 : 2)
        return (
          <Disclosure key={`${g.id}${query}`} open={query !== ''} summary={<span className="flex flex-wrap items-center justify-between gap-3"><span className="text-lg">{g.label}</span><span className="font-normal">{working.length} au travail sur {list.length}</span></span>}>
            <ul className="divide-y divide-line">
              {[...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr')).map((p) => (
                <li key={p.id} className="grid items-center gap-x-6 gap-y-1 py-2 md:grid-cols-[14rem_1fr]">
                  <p className="font-semibold">{p.name}</p>
                  <div className="space-y-1">
                    {p.events.map((w) => (
                      <p key={w.assignmentId} className="flex flex-wrap items-center gap-x-4">
                        <strong className="tabular-nums">{formatTime(w.start)} – {formatTime(w.end)}</strong>
                        <span className="min-w-0 flex-1">{w.title}, {ASSIGN_ROLE_LABELS[w.role].toLowerCase()}{!w.encoded && ' (heures proposées)'}</span>
                        {!w.closed && <Button variant="ghost" icon={<Pencil className="h-5 w-5" aria-hidden />} aria-label={`Modifier les heures de ${p.name}`} onClick={() => open({ person: p, assignmentId: w.assignmentId, what: w.title, start: w.start, end: w.end, place: 'depot' })}>Heures</Button>}
                      </p>
                    ))}
                    {p.shift && (
                      <p className="flex flex-wrap items-center gap-x-4">
                        <strong className="tabular-nums">{formatTime(p.shift.start)} – {formatTime(p.shift.end)}</strong>
                        <span className="min-w-0 flex-1">{SHIFT_PLACE_LABELS[p.shift.place]}</span>
                        <Button variant="ghost" icon={<Pencil className="h-5 w-5" aria-hidden />} aria-label={`Modifier les heures de ${p.name}`} onClick={() => open({ person: p, what: formatWeekdayShort(day), start: p.shift!.start, end: p.shift!.end, place: p.shift!.place, shiftId: p.shift!.id })}>Heures</Button>
                      </p>
                    )}
                    {p.events.length === 0 && !p.shift && (
                      <p className="flex flex-wrap items-center justify-between gap-x-4">
                        {p.absent ? <Badge tone="danger">Congé validé</Badge> : !p.available ? <span>Pas de disponibilité validée</span> : <span>Libre</span>}
                        {!p.absent && p.available && <Button variant="ghost" icon={<CalendarPlus className="h-5 w-5" aria-hidden />} aria-label={`Planifier la journée de ${p.name}`} onClick={() => open({ person: p, what: formatWeekdayShort(day), start: '08:00', end: '16:00', place: places(p)[0] })}>Planifier</Button>}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Disclosure>
        )
      })}

      <Modal open={edit !== null} title={edit ? `Heures de ${edit.person.name}` : ''} onClose={() => setEdit(null)}>
        {edit && (
          <div className="space-y-4">
            <p className="font-semibold">{edit.what}</p>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Début" type="time" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} />
              <Input label="Fin" type="time" value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} />
            </div>
            {!edit.assignmentId && places(edit.person).length > 1 && (
              <Select label="Lieu de travail" value={edit.place} onChange={(e) => setEdit({ ...edit, place: e.target.value as ShiftPlace })}>
                {places(edit.person).map((x) => <option key={x} value={x}>{SHIFT_PLACE_LABELS[x]}</option>)}
              </Select>
            )}
            {error && <Alert live tone="danger">{error}</Alert>}
            <Button variant="primary" className="w-full" loading={busy} onClick={() => void save(edit)}>Enregistrer les heures</Button>
            {edit.shiftId && <Button variant="ghost" className="w-full" disabled={busy} onClick={() => void run(() => removeShift(edit.shiftId!), 'La journée est retirée du planning.')}>Retirer cette journée</Button>}
          </div>
        )}
      </Modal>
    </div>
  )
}
