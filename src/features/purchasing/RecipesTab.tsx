import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ApiError } from '../../data/http'
import { listIngredients, listRecipes, saveRecipe, type IngredientRow, type RecipeRow } from '../../data/purchasing'
import { formatQuantity, parseDecimal } from '../../domain/format'
import { Badge, Button, Card, Select, Input, useToast } from '../../ui'

type Line = { ingredientId: string; quantity: string }

// Fiches recettes : un produit du catalogue → des ingrédients, avec une quantité par portion. Une fiche incomplète bloque le
// calcul du produit concerné (onglet « Production et achats »).
export function RecipesTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast()
  const [recipes, setRecipes] = useState<RecipeRow[] | null>(null)
  const [ingredients, setIngredients] = useState<IngredientRow[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = () => listRecipes().then(setRecipes).catch(() => setRecipes([]))
  useEffect(() => {
    void load()
    listIngredients().then(setIngredients).catch(() => undefined)
  }, [])

  const edit = (r: RecipeRow) => {
    setEditing(r.productId)
    setComplete(r.markedComplete)
    setLines(r.lines.map((l) => ({ ingredientId: l.ingredientId, quantity: String(l.quantityPerPortion).replace('.', ',') })))
  }
  const save = async () => {
    const parsed = lines.map((l) => ({ ingredientId: l.ingredientId, quantityPerPortion: parseDecimal(l.quantity) }))
    if (parsed.some((l) => !l.ingredientId || !(l.quantityPerPortion > 0))) return toast.error('Choisissez un ingrédient et une quantité par portion supérieure à 0 pour chaque ligne.')
    setBusy(true)
    try {
      await saveRecipe(editing!, complete, parsed)
      toast.success('La fiche recette est enregistrée.')
      setEditing(null)
      await load()
      onChanged()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'La fiche n’a pas pu être enregistrée.')
    } finally {
      setBusy(false)
    }
  }

  if (!recipes) return <p className="text-muted">Chargement…</p>
  return (
    <Card title="Fiches recettes">
      <ul className="divide-y divide-line">
        {recipes.filter((r) => r.prepared).map((r) => (
          <li key={r.productId} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{r.name} <span className="text-sm font-normal text-muted">{r.category}</span></p>
                {r.lines.length > 0 && <p className="text-sm text-muted">{r.lines.map((l) => `${l.name} ${formatQuantity(l.quantityPerPortion)} ${l.unit}`).join(' · ')} par portion</p>}
                {r.issue && <p className="text-sm text-danger">{r.issue}</p>}
              </div>
              <div className="flex items-center gap-3">
                {r.complete ? <Badge tone="ok">Fiche complète</Badge> : <Badge tone="danger">Fiche incomplète</Badge>}
                <Button onClick={() => (editing === r.productId ? setEditing(null) : edit(r))}>{editing === r.productId ? 'Fermer' : 'Modifier la fiche'}</Button>
              </div>
            </div>

            {editing === r.productId && (
              <div className="mt-4 space-y-4 rounded-ui border border-line p-4">
                <ul className="space-y-3">
                  {lines.map((l, i) => (
                    <li key={i} className="grid gap-3 md:grid-cols-[1fr_9rem_auto] md:items-end">
                      <Select label="Ingrédient" value={l.ingredientId} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))}>
                        <option value="">Choisir…</option>
                        {ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}
                      </Select>
                      <Input label="Quantité par portion" inputMode="decimal" value={l.quantity} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                      <Button variant="ghost" icon={<Trash2 className="h-5 w-5" aria-hidden />} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Retirer</Button>
                    </li>
                  ))}
                </ul>
                <Button icon={<Plus className="h-5 w-5" aria-hidden />} onClick={() => setLines((ls) => [...ls, { ingredientId: '', quantity: '' }])}>Ajouter un ingrédient</Button>
                <label className="flex min-h-11 items-center gap-3 text-lg">
                  <input type="checkbox" className="h-6 w-6" checked={complete} onChange={(e) => setComplete(e.target.checked)} />
                  Cette fiche est complète (tous les ingrédients sont listés)
                </label>
                <Button variant="primary" loading={busy} onClick={save}>Enregistrer la fiche</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
