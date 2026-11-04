import { api } from './http'

export type Product = {
  id: string
  name: string
  category: string
  unit: string
  salePrice?: number // absent si le rôle n'a pas le droit de voir les prix (jamais envoyé par l'API)
}

// US12-3 : catalogue pour les lignes de devis.
export const listProducts = () => api<Product[]>('GET', '/products')
