import type { ReactNode } from 'react'

export type Column<T> = { header: string; cell: (row: T) => ReactNode; className?: string }

type Props<T> = {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  caption: string // lu par les lecteurs d'écran
}

// Tableau sobre ; défile horizontalement sur petit écran plutôt que de casser la mise en page.
export function Table<T>({ columns, rows, rowKey, caption }: Props<T>) {
  return (
    <div className="overflow-x-auto rounded-ui border border-line bg-surface shadow-soft">
      <table className="w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            {columns.map((c) => (
              <th key={c.header} scope="col" className={`px-4 py-3 font-medium ${c.className ?? ''}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-line last:border-0 hover:bg-accent-soft">
              {columns.map((c) => (
                <td key={c.header} className={`px-4 py-3 align-middle ${c.className ?? ''}`}>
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
