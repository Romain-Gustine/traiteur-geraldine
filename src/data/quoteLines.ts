import { supabase } from './supabase'

export type QuoteLine = {
  id: string
  eventId: string
  productId: string
  label: string
  quantity: number
  unitPrice: number
}

type Row = {
  id: string
  event_id: string
  product_id: string
  label: string
  quantity: number
  quote_line_prices: { unit_price: number } | { unit_price: number }[] | null
}

const unitPriceOf = (p: Row['quote_line_prices']): number => {
  const one = Array.isArray(p) ? p[0] : p
  return Number(one?.unit_price ?? 0)
}

const SELECT = 'id, event_id, product_id, label, quantity, quote_line_prices(unit_price)'

// US12-3 : lignes du devis d'un dossier (un seul devis par dossier).
export async function listQuoteLines(eventId: string): Promise<QuoteLine[]> {
  const { data, error } = await supabase.from('quote_lines').select(SELECT).eq('event_id', eventId).order('position').order('created_at')
  if (error) throw error
  return (data as unknown as Row[]).map((r) => ({
    id: r.id,
    eventId: r.event_id,
    productId: r.product_id,
    label: r.label,
    quantity: Number(r.quantity),
    unitPrice: unitPriceOf(r.quote_line_prices),
  }))
}

export type QuoteLineInput = { productId: string; label: string; quantity: number; unitPrice: number }

export async function addQuoteLine(eventId: string, input: QuoteLineInput, position: number): Promise<void> {
  const { data, error } = await supabase
    .from('quote_lines')
    .insert({ event_id: eventId, product_id: input.productId, label: input.label, quantity: input.quantity, position })
    .select('id')
    .single()
  if (error) throw error
  const { error: priceError } = await supabase.from('quote_line_prices').insert({ quote_line_id: data.id, unit_price: input.unitPrice })
  if (priceError) {
    await supabase.from('quote_lines').delete().eq('id', data.id) // pas de ligne sans prix
    throw priceError
  }
}

export async function updateQuoteLine(id: string, quantity: number, unitPrice: number): Promise<void> {
  const a = await supabase.from('quote_lines').update({ quantity }).eq('id', id)
  if (a.error) throw a.error
  const b = await supabase.from('quote_line_prices').update({ unit_price: unitPrice }).eq('quote_line_id', id)
  if (b.error) throw b.error
}

export async function deleteQuoteLine(id: string): Promise<void> {
  const { error } = await supabase.from('quote_lines').delete().eq('id', id)
  if (error) throw error
}
