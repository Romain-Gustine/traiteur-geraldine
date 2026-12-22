import { FIELD_SUBTYPE_LABELS, ROLE_LABELS } from '../../domain/roles'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoData'

// Toujours affiché, y compris en ligne (projet entièrement fictif) : une carte par rôle, connexion en un clic.
export default function DemoAccounts({ disabled, onPick }: { disabled: boolean; onPick: (email: string, password: string) => void }) {
  return (
    <section aria-labelledby="demo-titre" className="w-full max-w-2xl rounded-card border border-line bg-surface p-5 shadow-card md:p-8">
      <h2 id="demo-titre" className="text-[2rem]">Comptes de démonstration</h2>
      <p className="mt-1">Choisissez un rôle pour entrer en un clic.</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.email}>
            <button type="button" disabled={disabled} onClick={() => onPick(a.email, DEMO_PASSWORD)} className="min-h-14 w-full rounded-ui border-2 border-control bg-button px-5 py-2 text-left leading-snug hover:bg-accent-soft disabled:opacity-60">
              <span className="block font-semibold">{a.fieldSubtype ? FIELD_SUBTYPE_LABELS[a.fieldSubtype] : ROLE_LABELS[a.role]}</span>
              <span className="block text-sm">{a.firstName} {a.lastName}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
