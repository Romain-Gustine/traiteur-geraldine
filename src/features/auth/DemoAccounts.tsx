import { FIELD_SUBTYPE_LABELS, ROLE_LABELS } from '../../domain/roles'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoData'

// Toujours affiché, y compris en ligne (projet entièrement fictif) : une carte par rôle, connexion en un clic.
export default function DemoAccounts({ disabled, onPick }: { disabled: boolean; onPick: (email: string, password: string) => void }) {
  return (
    <section aria-labelledby="demo-titre" className="rounded-ui border border-line bg-surface p-5 shadow-soft md:p-6">
      <h2 id="demo-titre">Comptes de démonstration</h2>
      <p className="mt-1">Choisissez un rôle pour entrer en un clic.</p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.email}>
            <button type="button" disabled={disabled} onClick={() => onPick(a.email, DEMO_PASSWORD)} className="min-h-14 w-full rounded-ui border-2 border-control bg-surface px-4 py-1.5 text-left leading-snug hover:bg-accent-soft disabled:opacity-60">
              <span className="block font-semibold">{a.fieldSubtype ? FIELD_SUBTYPE_LABELS[a.fieldSubtype] : ROLE_LABELS[a.role]}</span>
              <span className="block text-sm">{a.firstName} {a.lastName}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
