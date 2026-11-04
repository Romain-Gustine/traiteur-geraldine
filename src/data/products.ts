import { supabase } from './supabase'

export type Product = {
  id: string
  name: string
  category: string
  unit: string
  salePrice: number | null // null si le rôle n'a pas accès aux prix
}

// US12-3 : catalogue pour les lignes de devis. Les prix viennent d'une table protégée (RLS).
export async function listProducts(): Promise<Product[]> {
  const [products, prices] = await Promise.all([
    supabase.from('products').select('id, name, category, unit').eq('active', true).order('category').order('name'),
    supabase.from('product_prices').select('product_id, sale_price'),
  ])
  if (products.error) throw products.error
  if (prices.error) throw prices.error
  const priceById = new Map(prices.data.map((p) => [p.product_id, Number(p.sale_price)]))
  return products.data.map((p) => ({ ...p, salePrice: priceById.get(p.id) ?? null }))
}
