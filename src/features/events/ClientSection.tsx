import { Save } from 'lucide-react'
import type { Client } from '../../data/clients'
import { CLIENT_SOURCE_LABELS } from '../../domain/clientSources'
import type { RequiredField } from '../../domain/eventRules'
import { formatDate, formatTime, formatWeekdayShort } from '../../domain/format'
import { SERVICE_TYPES, SERVICE_TYPE_LABELS, type ServiceType } from '../../domain/serviceTypes'
import { Button, Card, Input, Select, Textarea } from '../../ui'
import { ClientPicker } from './ClientPicker'
import type { FormState } from './formState'

const Row = ({ label, value, wide }: { label: string; value: string; wide?: boolean }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="text-lg font-semibold">{value || '—'}</dd>
  </div>
)

type Props = {
  form: FormState
  client: Client | null
  editable: boolean
  missing: readonly RequiredField[]
  saving: boolean
  set: (k: keyof FormState) => (e: { target: { value: string } }) => void
  onClient: (c: Client | null) => void
  onSave: () => void
}

// Onglet « Demande » : qui, quand, où, combien. Formulaire tant que le dossier est modifiable, simple lecture ensuite.
export function ClientSection({ form, client, editable, missing, saving, set, onClient, onSave }: Props) {
  const isMissing = (f: RequiredField) => missing.includes(f)
  if (!editable) {
    return (
      <Card title="Client et événement">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Row label="Client" value={client ? `${client.firstName} ${client.lastName}${client.company ? `, ${client.company}` : ''}` : ''} />
          <Row label="Nous a connus par" value={client?.source ? CLIENT_SOURCE_LABELS[client.source] : ''} />
          <Row label="Coordonnées" value={[client?.phone, client?.email].filter(Boolean).join(' · ')} />
          <Row label="Date et heures" value={form.eventDate ? `${formatWeekdayShort(form.eventDate).split(' ')[0]} ${formatDate(form.eventDate)}, ${formatTime(form.startTime)} – ${formatTime(form.endTime)}` : ''} />
          <Row label="Personnes" value={form.guestCount} />
          <Row label="Lieu" value={form.location} />
          <Row label="Contact sur place" value={form.onsiteContact} />
          <Row label="Prestation" value={form.serviceType ? SERVICE_TYPE_LABELS[form.serviceType as ServiceType] : ''} />
          {form.notes && <Row wide label="Remarques" value={form.notes} />}
        </dl>
      </Card>
    )
  }
  return (
    <Card title="Client et événement">
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-sm font-semibold">Client <span className="font-normal text-muted">(obligatoire)</span></p>
          <ClientPicker selected={client} missing={isMissing('clientId')} onSelect={onClient} />
        </div>
        <div className="grid gap-5 md:grid-cols-4">
          <Input label="Date souhaitée" required type="date" value={form.eventDate} onChange={set('eventDate')} missing={isMissing('eventDate')} />
          <Input label="Heure de début" type="time" value={form.startTime} onChange={set('startTime')} />
          <Input label="Heure de fin" type="time" value={form.endTime} onChange={set('endTime')} />
          <Input label="Nombre de personnes" required inputMode="numeric" value={form.guestCount} onChange={set('guestCount')} missing={isMissing('guestCount')} />
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Input label="Lieu (adresse)" required value={form.location} onChange={set('location')} missing={isMissing('location')} placeholder="Rue, numéro, code postal, commune" />
          <Select label="Type de prestation" required value={form.serviceType} onChange={set('serviceType')} missing={isMissing('serviceType')}>
            <option value="">Choisir…</option>
            {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t]}</option>)}
          </Select>
          <Input label="Contact sur place" value={form.onsiteContact} onChange={set('onsiteContact')} hint="Nom et téléphone, affichés à l’équipe le jour J" />
          <Textarea label="Remarques" rows={2} hint="Allergies, accès, souhaits particuliers" value={form.notes} onChange={set('notes')} />
        </div>
        <Button icon={<Save className="h-5 w-5" aria-hidden />} loading={saving} onClick={onSave}>Enregistrer le brouillon</Button>
      </div>
    </Card>
  )
}
