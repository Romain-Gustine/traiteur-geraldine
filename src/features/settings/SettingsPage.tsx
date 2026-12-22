import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { ApiError } from '../../data/http'
import { getSettings, saveSettings } from '../../data/settings'
import { ROLE_LABELS } from '../../domain/roles'
import { DELEGATE_ROLES, NUMBER_SETTINGS, type DelegateRole, type NumberSettingKey, type Settings } from '../../domain/settings'
import { Alert, Button, Card, Input, PageHeader, Select, Tabs, useToast } from '../../ui'

type Group = 'modifications' | 'propositions' | 'devis'

// 6.4 : réglages du CEO. Délais, seuils, règles de calcul, délégation de l'accord des modifications.
export function SettingsPage() {
  const toast = useToast()
  const [saved, setSaved] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [group, setGroup] = useState<Group>('modifications')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = (s: Settings) => {
    setSaved(s)
    setDraft(Object.fromEntries([...NUMBER_SETTINGS.map((d) => [d.key, String(s[d.key])]), ['change_approver_role', s.change_approver_role ?? '']]))
  }
  useEffect(() => {
    getSettings().then(apply).catch(() => toast.error('Impossible de charger les réglages.'))
  }, [toast])
  if (!saved) return <p>Chargement…</p>

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const numbers = Object.fromEntries(NUMBER_SETTINGS.map((d) => [d.key, draft[d.key].trim() === '' ? NaN : Number(draft[d.key])])) as Record<NumberSettingKey, number>
      apply(await saveSettings({ ...numbers, change_approver_role: (draft.change_approver_role || null) as DelegateRole | null }))
      toast.success('Les réglages sont enregistrés. Ils s’appliquent dès maintenant.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Les réglages n’ont pas pu être enregistrés. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Réglages" text="Réservé au CEO." />
      <Tabs label="Réglages" value={group} onChange={setGroup} tabs={[{ id: 'modifications', label: 'Modifications de commande' }, { id: 'propositions', label: 'Règles de calcul' }, { id: 'devis', label: 'Devis' }]} />
      <Card>
        <div className="grid gap-6 md:grid-cols-2">
          {NUMBER_SETTINGS.filter((d) => d.group === group).map((d) => (
            <Input key={d.key} label={`${d.label} (${d.unit})`} hint={`${d.hint} Par défaut : ${d.default}.`} inputMode="numeric" value={draft[d.key]} onChange={(e) => setDraft((s) => ({ ...s, [d.key]: e.target.value }))} />
          ))}
          {group === 'modifications' && (
            <Select label="Qui peut accepter une modification hors délai ?" hint="Un prix sous le minimum reste toujours une décision du CEO." value={draft.change_approver_role} onChange={(e) => setDraft((s) => ({ ...s, change_approver_role: e.target.value }))}>
              <option value="">Le CEO seul</option>
              {DELEGATE_ROLES.map((r) => <option key={r} value={r}>Le CEO et le rôle « {ROLE_LABELS[r]} »</option>)}
            </Select>
          )}
        </div>
        {error && <Alert live tone="danger" className="mt-5">{error}</Alert>}
        <Button variant="primary" className="mt-6 w-full sm:w-auto" icon={<Save className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void save()}>Enregistrer les réglages</Button>
      </Card>
    </div>
  )
}
