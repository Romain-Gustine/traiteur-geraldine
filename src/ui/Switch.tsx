// Interrupteur : état lisible sans la couleur (position + mot « Activé / Désactivé »).
export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-14 w-full items-center gap-4 rounded-field border-2 border-control bg-surface px-4 py-3 text-left hover:bg-accent-soft">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className="shrink-0 text-sm font-semibold" aria-hidden>{checked ? 'Activé' : 'Désactivé'}</span>
      <span className={`relative h-8 w-14 shrink-0 rounded-full border-2 ${checked ? 'border-accent bg-accent' : 'border-control bg-tint'}`} aria-hidden>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full border-2 border-control bg-white ${checked ? 'right-0.5' : 'left-0.5'}`} />
      </span>
    </button>
  )
}
