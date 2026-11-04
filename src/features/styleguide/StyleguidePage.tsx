import { useState } from 'react'
import { Plus } from 'lucide-react'
import { EVENT_STATUSES } from '../../domain/statuses'
import { Badge, Button, Card, ConfirmModal, EmptyState, Input, Select, StatusBadge, Table, Textarea, useToast } from '../../ui'

const swatches = [
  ['Fond ivoire', 'bg-page', '--c-page'],
  ['Surface', 'bg-surface', '--c-surface'],
  ['Texte', 'bg-ink', '--c-ink'],
  ['Texte secondaire', 'bg-muted', '--c-muted'],
  ['Bordure', 'bg-line', '--c-line'],
  ['Accent', 'bg-accent', '--c-accent'],
  ['Doré (filets)', 'bg-gold', '--c-gold'],
  ['Succès', 'bg-ok', '--c-ok'],
  ['Attention', 'bg-warn', '--c-warn'],
  ['Erreur', 'bg-danger', '--c-danger'],
]

// Page réservée à admin_ceo : couleurs, typographies et composants.
export function StyleguidePage() {
  const toast = useToast()
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-8">
      <h1 className="text-4xl">Guide de style</h1>

      <Card title="Couleurs">
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {swatches.map(([name, cls, v]) => (
            <li key={v}>
              <div className={`h-14 rounded-ui border border-line ${cls}`} />
              <p className="mt-1 text-sm font-medium">{name}</p>
              <p className="text-xs text-muted">{v}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Typographies">
        <p className="font-display text-5xl font-semibold">Cormorant Garamond — titres</p>
        <p className="mt-3">Jost 400 — texte et interface, 16 px sur ordinateur, 17 px sur mobile.</p>
        <p className="mt-3 text-2xl font-light">Jost 300 — uniquement au-delà de 20 px.</p>
        <p className="mt-3 text-muted">Texte secondaire en gris chaud.</p>
      </Card>

      <Card title="Boutons">
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" icon={<Plus className="h-5 w-5" aria-hidden />}>Action principale</Button>
          <Button>Action secondaire</Button>
          <Button variant="danger">Action irréversible</Button>
          <Button variant="ghost">Discret</Button>
          <Button variant="primary" loading>Chargement</Button>
          <Button disabled>Désactivé</Button>
        </div>
      </Card>

      <Card title="Champs">
        <div className="grid gap-5 md:grid-cols-2">
          <Input label="Champ texte" hint="Texte d’aide" placeholder="Exemple" />
          <Input label="Champ en erreur" error="Message d’erreur qui explique quoi faire." />
          <Input label="Champ à compléter" missing />
          <Select label="Liste"><option>Option A</option><option>Option B</option></Select>
          <Textarea label="Zone de texte" />
        </div>
      </Card>

      <Card title="Statuts">
        <div className="flex flex-wrap gap-3">
          {EVENT_STATUSES.map((s) => <StatusBadge key={s} status={s} />)}
          <Badge tone="ok">Complet</Badge>
          <Badge tone="warn">Incomplet</Badge>
          <Badge tone="danger">Bloqué</Badge>
        </div>
      </Card>

      <Card title="Tableau">
        <Table
          caption="Exemple de tableau"
          rows={[{ a: 'EV-2026-0001', b: 'Buffet froid' }, { a: 'EV-2026-0002', b: 'Mariage' }]}
          rowKey={(r) => r.a}
          columns={[{ header: 'Référence', cell: (r) => r.a }, { header: 'Prestation', cell: (r) => r.b }]}
        />
      </Card>

      <Card title="Retours à l’utilisateur">
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => toast.success('Le brouillon a été enregistré.')}>Afficher une confirmation</Button>
          <Button onClick={() => toast.error('L’enregistrement a échoué. Réessayez.')}>Afficher une erreur</Button>
          <Button onClick={() => setOpen(true)}>Ouvrir une confirmation</Button>
        </div>
        <div className="mt-6"><EmptyState title="Rien à afficher" text="Exemple d’état vide avec explication." /></div>
      </Card>

      <ConfirmModal open={open} title="Supprimer cet élément ?" message="Cette action est définitive." confirmLabel="Supprimer" danger onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
    </div>
  )
}
