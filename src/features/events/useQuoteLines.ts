import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../data/http'
import { deleteQuoteLine, listQuoteLines, updateQuoteLine, type QuoteLine } from '../../data/quoteLines'
import { parseDecimal } from '../../domain/format'
import { isValidLine } from '../../domain/quote'
import { useToast } from '../../ui'

export const money = (n: number) => n.toFixed(2).replace('.', ',')
export const comma = (n: number) => String(n).replace('.', ',')

// Lignes du dossier, partagées par « Menu » (plats et quantités) et « Finances » (prix) : une seule liste, deux regards.
export function useQuoteLines(eventId: string, refreshKey: number, onChanged: () => void) {
  const toast = useToast()
  const [lines, setLines] = useState<QuoteLine[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { q: string; p: string }>>({})

  const reload = useCallback(async () => {
    try {
      setLines(await listQuoteLines(eventId))
    } catch {
      setLines((l) => l ?? [])
      toast.error('Impossible de charger les lignes du dossier.')
    }
  }, [eventId, toast])
  useEffect(() => {
    void reload()
  }, [reload, refreshKey])

  const changed = async () => {
    await reload()
    onChanged()
  }
  const field = (l: QuoteLine) => drafts[l.id] ?? { q: comma(l.quantity), p: money(l.unitPrice) }
  const edit = (l: QuoteLine, key: 'q' | 'p', value: string) => setDrafts((d) => ({ ...d, [l.id]: { ...field(l), [key]: value } }))
  const forget = (id: string) => setDrafts(({ [id]: _, ...rest }) => rest)

  const update = async (line: QuoteLine, quantity: number, price: number, message = 'La ligne a été enregistrée.') => {
    try {
      await updateQuoteLine(line.id, quantity, price)
      toast.success(message)
      forget(line.id)
      await changed()
      return true
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La ligne n’a pas pu être enregistrée.')
      return false
    }
  }
  const save = async (line: QuoteLine) => {
    const d = drafts[line.id]
    if (!d) return
    const q = parseDecimal(d.q)
    const p = parseDecimal(d.p)
    if (!isValidLine({ quantity: q, unitPrice: p })) {
      toast.error('Indiquez une quantité supérieure à 0 et un prix de 0 € ou plus.')
      return forget(line.id)
    }
    if (q === line.quantity && p === line.unitPrice) return forget(line.id)
    await update(line, q, p)
  }
  const remove = async (line: QuoteLine) => {
    try {
      await deleteQuoteLine(line.id)
      toast.success('La ligne a été supprimée.')
      await changed()
    } catch {
      toast.error('La ligne n’a pas pu être supprimée.')
    }
  }
  return { lines, field, edit, save, update, remove, changed }
}
export type QuoteLinesApi = ReturnType<typeof useQuoteLines>
