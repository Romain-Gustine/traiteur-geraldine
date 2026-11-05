import { FIELD_SUBTYPE_LABELS, ROLE_LABELS } from '../../domain/roles'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoData'

// Toujours affiché (projet entièrement fictif). Connexion en un clic avec un compte de chaque rôle.
export default function DemoAccounts({ disabled, onPick }: { disabled: boolean; onPick: (email: string, password: string) => void }) {
  return (
    <details className="mt-6 rounded-ui border border-line bg-surface p-4 text-sm">
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-muted">Comptes de démonstration</summary>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.email}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(a.email, DEMO_PASSWORD)}
              className="min-h-11 w-full rounded-ui border border-line px-3 py-2 text-left hover:bg-accent-soft disabled:opacity-60"
            >
              <span className="block font-medium">{a.firstName} {a.lastName}</span>
              <span className="block text-muted">
                {ROLE_LABELS[a.role]}
                {a.fieldSubtype ? ` · ${FIELD_SUBTYPE_LABELS[a.fieldSubtype]}` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
