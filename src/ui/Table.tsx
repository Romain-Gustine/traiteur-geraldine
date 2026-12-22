import type { ReactNode } from 'react'

export type Column<T> = {
  header: string
  cell: (row: T) => ReactNode
  numeric?: boolean // aligné à droite, chiffres de même largeur
  secondary?: boolean // masquée quand la place manque
  className?: string
}

type Props<T> = { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; caption: string }

// Tableau : en-têtes teintés et fixes (longues listes), lignes alternées de 48 px. Sur téléphone, une fiche par ligne (index.css).
export function Table<T>({ columns, rows, rowKey, caption }: Props<T>) {
  const long = rows.length > 15
  const cls = (c: Column<T>) => `${c.numeric ? 'md:text-right tabular-nums' : ''} ${c.secondary ? 'max-md:hidden md:max-xl:hidden' : ''} ${c.className ?? ''}`
  return (
    <div className={`overflow-auto rounded-ui border border-line bg-surface shadow-soft ${long ? 'md:max-h-[75vh]' : ''}`}>
      <table className="table-fiches w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className={`sticky top-0 z-10 border-b-2 border-control bg-tint px-4 py-2.5 text-sm font-semibold ${cls(c)}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="odd:bg-surface even:bg-stripe hover:bg-accent-soft max-md:border-b max-md:border-line">
              {columns.map((c) => (
                <td key={c.header} data-label={c.header} className={`h-12 px-4 py-2 align-middle md:border-b md:border-line ${cls(c)}`}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
