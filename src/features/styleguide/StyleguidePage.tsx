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
  ['Accent au survol', 'bg-accent-hover', '--c-accent-hover'],
  ['Accent clair (fonds actifs)', 'bg-accent-soft', '--c-accent-soft'],
  ['Contour des champs et boutons', 'bg-control', '--c-control'],
  ['En-têtes teintés', 'bg-tint', '--c-tint'],
  ['Succès', 'bg-ok', '--c-ok'],
  ['Attention', 'bg-warn', '--c-warn'],
  ['Erreur', 'bg-danger', '--c-danger'],
]

// Couples texte / fond : les ratios sont vérifiés à chaque test par server/contrast.test.ts (4,5:1 au moins, deux modes).
const contrasts = [
  ['Texte principal sur ivoire', 'text-ink', 'bg-page'],
  ['Texte secondaire sur ivoire', 'text-muted', 'bg-page'],
  ['Bouton principal', 'text-accent-contrast', 'bg-accent'],
  ['Lien sur ivoire', 'text-accent-ink', 'bg-page'],
  ['Statut OK', 'text-ok-on', 'bg-ok-bg'],
  ['Statut attention', 'text-warn-on', 'bg-warn-bg'],
  ['Statut problème', 'text-danger-on', 'bg-danger-bg'],
  ['Information', 'text-info-on', 'bg-info-bg'],
]

// Page réservée à admin_ceo : couleurs, typographies et composants.
export function StyleguidePage() {
  const toast = useToast()
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-8">
      <h1>Guide de style</h1>

      <Card title="Couleurs">
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {swatches.map(([name, cls, v]) => (
            <li key={v}>
              <div className={`h-14 rounded-ui border border-line ${cls}`} />
              <p className="mt-1 text-sm font-semibold">{name}</p>
              <p className="text-sm text-muted">{v}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Contrastes (WCAG AA : 4,5:1 minimum pour le texte)">
        <ul className="flex flex-wrap gap-3">{contrasts.map(([name, text, bg]) => <li key={name} className={`rounded-ui border border-line px-3 py-2 font-semibold ${text} ${bg}`}>{name}</li>)}</ul>
      </Card>

      <Card title="Typographies">
        <p className="font-display text-5xl font-bold">Cormorant Garamond : titres de page</p>
        <h2 className="mt-3">Jost 600, 20 px : titres de cartes et de sections</h2>
        <p className="mt-3">Jost 400, 17 px sur ordinateur et 18 px sur mobile : texte courant.</p>
        <p className="mt-3 text-sm text-muted">Jost 400, 15 px : texte secondaire, la plus petite taille autorisée.</p>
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
