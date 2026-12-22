import { useEffect, useState } from 'react'
import { Search, UserPlus } from 'lucide-react'
import { ApiError } from '../../data/http'
import { createClientRecord, searchClients, type Client } from '../../data/clients'
import { CLIENT_SOURCES, CLIENT_SOURCE_LABELS, type ClientSource } from '../../domain/clientSources'
import { isValidEmail } from '../../domain/eventRules'
import { Button, Input, Select, useToast } from '../../ui'

type Props = {
  selected: Client | null
  onSelect: (client: Client | null) => void
  missing: boolean
  disabled?: boolean
}

const blank = { lastName: '', firstName: '', company: '', phone: '', email: '', source: '' }

// US12-1 : retrouver un client existant ou en créer un, sans le retaper à chaque dossier.
export function ClientPicker({ selected, onSelect, missing, disabled }: Props) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Client[]>([])
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState<Partial<Record<keyof typeof blank, string>>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (selected || creating) return
    const t = setTimeout(() => {
      searchClients(query).then(setResults).catch(() => toast.error('La recherche de clients a échoué. Réessayez dans un instant.'))
    }, 250)
    return () => clearTimeout(t)
  }, [query, selected, creating, toast])

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const saveNew = async () => {
    const next: typeof errors = {}
    if (!form.lastName.trim()) next.lastName = 'Indiquez le nom du client.'
    if (!form.firstName.trim()) next.firstName = 'Indiquez le prénom du client.'
    if (form.email.trim() && !isValidEmail(form.email)) next.email = 'Cette adresse e-mail semble incomplète (exemple : nom@societe.be).'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSaving(true)
    try {
      const client = await createClientRecord({
        lastName: form.lastName.trim(),
        firstName: form.firstName.trim(),
        company: form.company.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        source: (form.source || null) as ClientSource | null,
      })
      toast.success('Le nouveau client a été enregistré.')
      setCreating(false)
      setForm(blank)
      onSelect(client)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Impossible d’enregistrer ce client. Réessayez.')
    } finally {
      setSaving(false)
    }
  }

  if (selected) {
    return (
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-ui border-2 p-4 ${missing ? 'border-warn-line' : 'border-line'}`}>
        <div><p className="text-lg font-semibold">{selected.firstName} {selected.lastName}{selected.company ? `, ${selected.company}` : ''}</p>
        <p>{[selected.phone, selected.email].filter(Boolean).join(' · ') || 'Pas de coordonnées enregistrées'}</p>
        {selected.source && <p className="text-sm">Nous a connus par : {CLIENT_SOURCE_LABELS[selected.source]}</p>}</div>
        {!disabled && <Button onClick={() => onSelect(null)}>Choisir un autre client</Button>}
      </div>
    )
  }

  if (creating) {
    return (
      <div className="space-y-4 rounded-ui border border-line p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Nom" required value={form.lastName} onChange={set('lastName')} error={errors.lastName} />
          <Input label="Prénom" required value={form.firstName} onChange={set('firstName')} error={errors.firstName} />
          <Input label="Société" hint="Facultatif" value={form.company} onChange={set('company')} />
          <Input label="Téléphone" type="tel" value={form.phone} onChange={set('phone')} />
          <Input label="Adresse e-mail" type="email" value={form.email} onChange={set('email')} error={errors.email} />
          <Select label="Comment nous a-t-il connus ?" value={form.source} onChange={set('source')}>
            <option value="">Non renseigné</option>
            {CLIENT_SOURCES.map((o) => <option key={o} value={o}>{CLIENT_SOURCE_LABELS[o]}</option>)}
          </Select>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void saveNew()} loading={saving}>Enregistrer ce client</Button>
          <Button variant="ghost" onClick={() => setCreating(false)}>Annuler</Button>
        </div>
      </div>
    )
  }

  return (
    <div className={`space-y-3 rounded-ui border-2 p-4 ${missing ? 'border-warn-line border-dashed' : 'border-line'}`}>
      <Input
        label="Rechercher un client existant"
        hint="Tapez un nom, un prénom, une société ou une adresse e-mail."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Exemple : Martin"
        disabled={disabled}
      />
      {query.trim() && (
      <ul className="max-h-52 divide-y divide-line overflow-auto rounded-ui border border-line">
        {results.length === 0 && <li className="px-3 py-3"><Search className="mr-2 inline h-4 w-4" aria-hidden />Aucun client trouvé.</li>}
        {results.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onSelect(c)} className="min-h-11 w-full px-3 py-2 text-left hover:bg-accent-soft">
              <span className="font-semibold">{c.firstName} {c.lastName}</span>
              {c.company && <span> · {c.company}</span>}
            </button>
          </li>
        ))}
      </ul>
      )}
      {!disabled && (
        <Button icon={<UserPlus className="h-5 w-5" aria-hidden />} onClick={() => setCreating(true)}>
          Créer un nouveau client
        </Button>
      )}
      {missing && <p className="text-sm font-semibold text-warn">À compléter avant de préparer le devis.</p>}
    </div>
  )
}
