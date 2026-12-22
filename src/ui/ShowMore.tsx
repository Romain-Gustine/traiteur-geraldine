import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from './Button'

// Listes longues : `size` éléments, puis « Voir plus ». `resetKey` (recherche, filtre) ramène au début de la liste.
export function usePaged<T>(items: readonly T[], size = 15, resetKey = ''): { shown: T[]; more: ReactNode } {
  const [state, setState] = useState({ key: resetKey, limit: size })
  const limit = state.key === resetKey ? state.limit : size
  const rest = items.length - limit
  return {
    shown: items.slice(0, limit),
    more:
      rest > 0 ? (
        <div className="flex justify-center print:hidden">
          <Button icon={<ChevronDown className="h-5 w-5" aria-hidden />} onClick={() => setState({ key: resetKey, limit: limit + size })}>
            Voir plus ({rest} de plus)
          </Button>
        </div>
      ) : null,
  }
}
