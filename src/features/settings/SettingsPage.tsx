import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { ApiError } from '../../data/http'
import { getSettings, saveSettings } from '../../data/settings'
import { NUMBER_SETTINGS, type Settings } from '../../domain/settings'
import { Alert, Button, Card, Input, PageHeader, useToast } from '../../ui'

// 6.3 et 6.7 : les délais que le CEO peut changer sans toucher au code.
export function SettingsPage() {
  const toast = useToast()
  const [draft, setDraft] = useState<Record<string, string> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = (s: Settings) => setDraft(Object.fromEntries(NUMBER_SETTINGS.map((d) => [d.key, String(s[d.key])])))
  useEffect(() => {
    getSettings().then(apply).catch(() => toast.error('Impossible de charger les réglages.'))
  }, [toast])
  if (!draft) return <p>Chargement…</p>

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      apply(await saveSettings(Object.fromEntries(NUMBER_SETTINGS.map((d) => [d.key, draft[d.key].trim() === '' ? NaN : Number(draft[d.key])]))))
      toast.success('Les réglages sont enregistrés. Ils s’appliquent dès maintenant.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Les réglages n’ont pas pu être enregistrés. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Réglages" />
      <Card>
        <div className="grid gap-6 md:grid-cols-3">
          {NUMBER_SETTINGS.map((d) => <Input key={d.key} label={`${d.label} (${d.unit})`} hint={`${d.hint} Par défaut : ${d.default}.`} inputMode="numeric" value={draft[d.key]} onChange={(e) => setDraft((s) => ({ ...s, [d.key]: e.target.value }))} />)}
        </div>
        {error && <Alert live tone="danger" className="mt-5">{error}</Alert>}
        <Button variant="primary" className="mt-6 w-full sm:w-auto" icon={<Save className="h-5 w-5" aria-hidden />} loading={busy} onClick={() => void save()}>Enregistrer les réglages</Button>
      </Card>
    </div>
  )
}
