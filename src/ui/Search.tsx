import { Search as SearchIcon } from 'lucide-react'

// Champ de recherche d'une liste. `label` est lu par les lecteurs d'écran et sert d'indication dans le champ.
export function Search({ label, value, onChange, className = '' }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2" aria-hidden />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-12 w-full rounded-ui border-2 border-control bg-surface py-2 pl-11 pr-3 placeholder:text-muted md:min-h-11"
      />
    </div>
  )
}

export const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
export const matches = (query: string, ...fields: (string | null | undefined)[]): boolean => normalize(fields.filter(Boolean).join(' ')).includes(normalize(query))
