import { GraduationCap } from 'lucide-react'
import { Badge, Button, Modal, Switch } from '../../ui'
import { usePreferences } from './preferences'

// « Paramètres » : pour tous les rôles, en bas du menu. Effet immédiat.
export function PreferencesModal({ open, onClose, onTutorial }: { open: boolean; onClose: () => void; onTutorial: () => void }) {
  const { prefs, set } = usePreferences()
  return (
    <Modal open={open} title="Paramètres" onClose={onClose}>
      <div className="space-y-6">
        <div className="space-y-3">
          <Switch label="Couleurs adaptées aux daltoniens" hint="Bleu, jaune et orange foncé à la place du vert et du rouge." checked={prefs.daltonien} onChange={(daltonien) => set({ daltonien })} />
          <div className="flex flex-wrap gap-2" aria-label="Aperçu des statuts">
            <Badge tone="ok">Prêt</Badge>
            <Badge tone="warn">Attention</Badge>
            <Badge tone="danger">Problème</Badge>
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold">Taille du texte</legend>
          <div className="grid grid-cols-2 gap-3">
            {([[false, 'Normale'], [true, 'Grande']] as const).map(([value, label]) => (
              <label key={label} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-ui border-2 px-4 font-semibold ${prefs.grandTexte === value ? 'border-accent bg-accent-soft' : 'border-control bg-surface'}`}>
                <input type="radio" name="taille" className="h-5 w-5 accent-[var(--c-accent)]" checked={prefs.grandTexte === value} onChange={() => set({ grandTexte: value })} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Button className="w-full" icon={<GraduationCap className="h-5 w-5" aria-hidden />} onClick={onTutorial}>Revoir le tutoriel</Button>
        <p className="text-sm text-muted">Ces choix sont gardés sur cet appareil, même si vous changez de rôle.</p>
      </div>
    </Modal>
  )
}
