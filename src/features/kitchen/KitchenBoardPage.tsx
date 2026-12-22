import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Eye, Maximize, Minimize, Printer, RotateCcw, WifiOff } from 'lucide-react'
import { getKitchen, markDish, seeAlert, type KitchenView } from '../../data/kitchen'
import { formatDate, formatDateTime, formatQuantity, formatTime } from '../../domain/format'
import type { Dish } from '../../domain/kitchen'
import { Alert, Button, EmptyState, PageHeader, useToast } from '../../ui'

const EVERY = 5_000
const slotText = (d: Dish) => d.slots.map((s) => (d.slots.length > 1 ? `${formatQuantity(s.quantity)} pour ${formatTime(s.time)}` : `Prêt à ${formatTime(s.time)}`)).join(' · ')

// 5 et 6.2 : écran partagé de la cuisine. Rien à saisir, rien à chercher : on lit, on touche une fois. Mise à jour toute seule.
export function KitchenBoardPage() {
  const toast = useToast()
  const [view, setView] = useState<KitchenView | null>(null)
  const [offline, setOffline] = useState(false)
  const [full, setFull] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const load = useCallback(() => getKitchen().then((v) => { setView(v); setOffline(false) }).catch(() => setOffline(true)), [])
  useEffect(() => {
    void load()
    const timer = setInterval(load, EVERY)
    const back = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [load])
  // Échap (ou le geste de la tablette) quitte le plein écran : l'affichage suit.
  useEffect(() => {
    const sync = () => !document.fullscreenElement && setFull(false)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const toggleFull = async () => {
    if (full) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined)
      return setFull(false)
    }
    setFull(true) // même si le navigateur refuse le vrai plein écran, le menu disparaît
    await box.current?.requestFullscreen?.().catch(() => undefined)
  }
  const act = async (id: string, run: () => Promise<KitchenView>) => {
    setBusy(id)
    try {
      setView(await run())
    } catch {
      toast.error('L’action n’a pas été enregistrée. Touchez à nouveau.')
    } finally {
      setBusy(null)
    }
  }

  if (!view) return offline ? <Alert tone="danger" title="La cuisine n’est pas joignable pour le moment">Nouvel essai automatique dans quelques secondes.</Alert> : <p>Chargement…</p>
  const todo = view.dishes.filter((d) => d.status !== 'fait')
  const done = view.dishes.filter((d) => d.status === 'fait')

  return (
    <div ref={box} className={full ? 'fixed inset-0 z-40 overflow-y-auto bg-page p-5' : ''}>
      <div className="space-y-5 print:hidden">
        <PageHeader title="Production du jour" text={`${formatDate(view.day)} · ${view.progress.done} plats prêts sur ${view.progress.total}`}>
          <Button icon={<Printer className="h-5 w-5" aria-hidden />} onClick={() => window.print()}>Imprimer</Button>
          <Button icon={full ? <Minimize className="h-5 w-5" aria-hidden /> : <Maximize className="h-5 w-5" aria-hidden />} onClick={() => void toggleFull()}>{full ? 'Quitter le plein écran' : 'Plein écran'}</Button>
        </PageHeader>

        {offline && <Alert tone="danger" title="Connexion perdue"><WifiOff className="mr-2 inline h-5 w-5" aria-hidden />Les quantités peuvent avoir changé. Nouvel essai automatique.</Alert>}

        {view.alerts.map((a) => (
          <section key={a.id} role="alert" className="flex flex-col gap-4 rounded-ui bg-danger-bg p-5 text-danger-on ring-4 ring-danger-line md:flex-row md:items-center">
            <div className="flex-1">
              <h2 className="text-2xl">Changement : {a.title}</h2>
              <ul className="mt-1 text-xl font-semibold">{a.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
            {view.canProduce ? (
              <button type="button" disabled={busy === a.id} onClick={() => void act(a.id, () => seeAlert(a.id))} className="inline-flex min-h-20 items-center justify-center gap-3 rounded-ui border-4 border-danger-line bg-surface px-8 text-2xl font-bold text-ink">
                <Eye className="h-8 w-8" aria-hidden /> J’ai vu
              </button>
            ) : <p className="font-semibold">Pas encore vu par la cuisine</p>}
          </section>
        ))}

        {view.dishes.length === 0 && <EmptyState title="Rien à produire aujourd’hui" text="Les plats apparaîtront ici dès qu’une commande est prévue pour aujourd’hui." />}
        {todo.length === 0 && done.length > 0 && <Alert tone="ok" title="Tout est prêt. Bravo !" />}

        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {todo.map((d) => (
            <li key={d.productId} className="flex flex-col gap-3 rounded-ui border-2 border-control bg-surface p-4 shadow-soft">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl leading-tight">{d.name}</h2>
                  <p className="mt-1 text-xl">{slotText(d)}</p>
                </div>
                <p className="shrink-0 text-right text-5xl font-bold leading-none tabular-nums">{formatQuantity(d.status === 'a_completer' ? d.remaining : d.total)}</p>
              </div>
              {d.status === 'a_completer' && <Alert tone="warn" title={`Encore ${formatQuantity(d.remaining)} à faire`}>{formatQuantity(d.done)} déjà faits, il en faut {formatQuantity(d.total)}.</Alert>}
              {view.canProduce && (
                <button type="button" disabled={busy === d.productId} aria-label={`C’est fait : ${d.name}`} onClick={() => void act(d.productId, () => markDish(d.productId, true))} className="mt-auto inline-flex min-h-20 w-full items-center justify-center gap-3 rounded-ui bg-accent text-2xl font-bold text-accent-contrast hover:bg-accent-hover disabled:opacity-60">
                  <Check className="h-9 w-9" aria-hidden /> C’est fait
                </button>
              )}
            </li>
          ))}
        </ul>

        {done.length > 0 && (
          <section>
            <h2 className="mb-3">Déjà fait</h2>
            <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {done.map((d) => (
                <li key={d.productId} className="flex items-center justify-between gap-3 rounded-ui border-l-8 border-l-ok-line bg-ok-bg p-3 text-ok-on">
                  <div className="flex items-center gap-3">
                    <Check className="h-8 w-8 shrink-0" aria-hidden />
                    <div><p className="text-lg font-semibold leading-tight">{d.name} · {formatQuantity(d.total)}</p>{d.doneAt && <p className="text-sm">{d.doneBy ?? 'Cuisine'} à {formatDateTime(d.doneAt).slice(-5)}</p>}</div>
                  </div>
                  {view.canProduce && <button type="button" disabled={busy === d.productId} aria-label={`Annuler : ${d.name}`} onClick={() => void act(d.productId, () => markDish(d.productId, false))} className="inline-flex min-h-16 shrink-0 items-center gap-2 rounded-ui border-2 border-ok-line bg-surface px-5 text-lg font-semibold text-ink"><RotateCcw className="h-6 w-6" aria-hidden /> Annuler</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Version imprimée : une page, une ligne par plat, une case à cocher. */}
      <div className="hidden print:block">
        <p className="text-2xl font-bold">Production du {formatDate(view.day)}</p>
        <table className="mt-3 w-full border-collapse text-left">
          <thead><tr>{['Fait', 'Plat', 'Quantité', 'Heure'].map((h) => <th key={h} className="border border-black px-2 py-1">{h}</th>)}</tr></thead>
          <tbody>
            {view.dishes.map((d) => (
              <tr key={d.productId}>
                <td className="w-12 border border-black px-2 py-1 text-center text-lg">{d.status === 'fait' ? '☑' : '☐'}</td>
                <td className="border border-black px-2 py-1 font-semibold">{d.name}</td>
                <td className="border border-black px-2 py-1 text-right font-semibold">{formatQuantity(d.total)}</td>
                <td className="border border-black px-2 py-1">{slotText(d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
