import type { PoStatus } from '../domain/purchasing'
import { api } from './http'

export type PlanPreparation = { productId: string; name: string; portions: number; events: number }
export type PlanBlocked = { productId: string; name: string; portions: number; reason: string }
export type PlanPurchase = { ingredientId: string; name: string; unit: string; supplier: string | null; needed: number; stock: number; toBuy: number; minStock: number; belowMin: boolean }
export type Plan = {
  from: string
  to: string
  events: { id: string; reference: string; date: string; guests: number | null }[]
  preparations: PlanPreparation[]
  blocked: PlanBlocked[]
  purchases: PlanPurchase[]
  belowMinimum: { id: string; name: string; unit: string; stock: number; minStock: number }[]
  lastGenerated: { at: string; differences: string[] } | null
}

export type OrderSummary = { id: string; number: string; status: PoStatus; periodStart: string; periodEnd: string; createdAt: string; sentAt: string | null; supplier: string; lines: number }
export type OrderDetail = Omit<OrderSummary, 'lines'> & { contact: string | null; lines: { name: string; unit: string; quantity: number }[] }
export type IngredientRow = { id: string; name: string; unit: string; stock: number; minStock: number; supplier: string | null; belowMin: boolean }
export type RecipeRow = {
  productId: string
  name: string
  category: string
  prepared: boolean
  complete: boolean
  issue: string | null
  markedComplete: boolean
  lines: { ingredientId: string; name: string; unit: string; quantityPerPortion: number }[]
}

// US9 : routes réservées au responsable cuisine et à l'administrateur (contrôlé par le serveur). Aucun prix.
export const getPlan = (from: string, to: string) => api<Plan>('GET', `/purchasing/plan?from=${from}&to=${to}`)
export const generateOrders = (from: string, to: string) => api<{ orders: { id: string; number: string; supplier: string; lines: number }[]; blocked: PlanBlocked[] }>('POST', '/purchasing/orders/generate', { from, to })
export const listOrders = () => api<OrderSummary[]>('GET', '/purchasing/orders')
export const getOrder = (id: string) => api<OrderDetail>('GET', `/purchasing/orders/${id}`)
export const sendOrder = (id: string) => api<{ ok: true }>('POST', `/purchasing/orders/${id}/send`, {})
export const listIngredients = () => api<IngredientRow[]>('GET', '/purchasing/ingredients')
export const saveIngredient = (id: string, stock: number, minStock: number) => api<{ ok: true }>('PUT', `/purchasing/ingredients/${id}`, { stock, minStock })
export const listRecipes = () => api<RecipeRow[]>('GET', '/purchasing/recipes')
export const saveRecipe = (productId: string, complete: boolean, lines: { ingredientId: string; quantityPerPortion: number }[]) => api<{ ok: true }>('PUT', `/purchasing/recipes/${productId}`, { complete, lines })
