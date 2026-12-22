import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ApiError } from '../../data/http'
import { listIngredients, listRecipes, saveRecipe, type IngredientRow, type RecipeRow } from '../../data/purchasing'
import { parseDecimal } from '../../domain/format'
import { Badge, Button, EmptyState, Input, Modal, Search, Select, Table, Tabs, matches, usePaged, useToast } from '../../ui'

type Line = { ingredientId: string; quantity: string }

// Fiches recettes : un plat, ses ingrédients et leur quantité par portion. Une fiche incomplète bloque le calcul de ce plat.
export function RecipesTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast()
  const [recipes, setRecipes] = useState<RecipeRow[] | null>(null)
  const [ingredients, setIngredients] = useState<IngredientRow[]>([])
  const [editing, setEditing] = useState<RecipeRow | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'toutes' | 'incompletes'>('toutes')

  const load = () => listRecipes().then((r) => setRecipes(r.filter((x) => x.prepared))).catch(() => setRecipes([]))
  useEffect(() => {
    void load()
    listIngredients().then(setIngredients).catch(() => undefined)
  }, [])

  const edit = (r: RecipeRow) => {
    setEditing(r)
    setComplete(r.markedComplete)
    setLines(r.lines.map((l) => ({ ingredientId: l.ingredientId, quantity: String(l.quantityPerPortion).replace('.', ',') })))
  }
  const save = async () => {
    const parsed = lines.map((l) => ({ ingredientId: l.ingredientId, quantityPerPortion: parseDecimal(l.quantity) }))
    if (parsed.some((l) => !l.ingredientId || !(l.quantityPerPortion > 0))) return toast.error('Choisissez un ingrédient et une quantité supérieure à 0 pour chaque ligne.')
    setBusy(true)
    try {
      await saveRecipe(editing!.productId, complete, parsed)
      toast.success('La recette est enregistrée.')
      setEditing(null)
      await load()
      onChanged()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La recette n’a pas pu être enregistrée.')
    } finally {
      setBusy(false)
    }
  }
  const change = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const list = (recipes ?? []).filter((r) => (tab === 'toutes' || !r.complete) && matches(query, r.name, r.category))
  const { shown, more } = usePaged(list, 10, `${tab}${query}`)

  if (!recipes) return <p>Chargement…</p>
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Recettes" value={tab} onChange={setTab} tabs={[{ id: 'toutes', label: 'Toutes' }, { id: 'incompletes', label: 'Incomplètes', count: recipes.filter((r) => !r.complete).length }]} />
        <Search className="lg:ml-auto lg:w-80" label="Chercher un plat" value={query} onChange={setQuery} />
      </div>
      {list.length === 0 ? <EmptyState title="Aucune recette" /> : (
        <Table caption="Fiches recettes" rows={shown} rowKey={(r) => r.productId} columns={[
          { header: 'Plat', cell: (r) => <span className="font-semibold">{r.name}</span> },
          { header: 'Catégorie', cell: (r) => r.category, secondary: true },
          { header: 'Ingrédients', cell: (r) => r.lines.length, numeric: true, secondary: true },
          { header: 'Recette', cell: (r) => <Badge tone={r.complete ? 'ok' : 'danger'}>{r.complete ? 'Complète' : 'Incomplète'}</Badge> },
          { header: 'Action', cell: (r) => <Button aria-label={`Ouvrir la recette ${r.name}`} onClick={() => edit(r)}>Ouvrir</Button> },
        ]} />
      )}
      {more}
      <Modal open={editing !== null} wide title={editing?.name ?? ''} onClose={() => setEditing(null)}>
        <div className="space-y-4">
          <p>Quantités pour une portion.</p>
          <ul className="space-y-3">
            {lines.map((l, i) => (
              <li key={i} className="grid grid-cols-[1fr_7rem_auto] items-end gap-3">
                <Select label="Ingrédient" value={l.ingredientId} onChange={(e) => change(i, { ingredientId: e.target.value })}>
                  <option value="">Choisir…</option>
                  {ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}
                </Select>
                <Input label="Quantité" inputMode="decimal" value={l.quantity} onChange={(e) => change(i, { quantity: e.target.value })} />
                <button type="button" aria-label="Retirer cet ingrédient" className="inline-flex h-12 w-11 items-center justify-center rounded-ui hover:bg-accent-soft" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 className="h-5 w-5" aria-hidden /></button>
              </li>
            ))}
          </ul>
          <Button icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => setLines((ls) => [...ls, { ingredientId: '', quantity: '' }])}>Ajouter un ingrédient</Button>
          <label className="flex min-h-12 items-center gap-3 text-lg">
            <input type="checkbox" className="h-7 w-7 accent-[var(--c-accent)]" checked={complete} onChange={(e) => setComplete(e.target.checked)} />
            La recette est complète
          </label>
          <Button variant="primary" className="w-full" loading={busy} onClick={() => void save()}>Enregistrer la recette</Button>
        </div>
      </Modal>
    </>
  )
}
