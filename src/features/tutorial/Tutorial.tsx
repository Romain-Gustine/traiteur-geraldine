import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { modulesForRole, type FieldSubtype, type Role } from '../../domain/roles'
import { Button } from '../../ui'
import { COMMON_STEPS, DRIVER_PLANNING, ROLE_TEXTS, SECTION_TEXTS } from './texts'

type Step = { id: string; title: string; text: string }
type Rect = { top: number; left: number; width: number; height: number }

export function stepsFor(role: Role, subtype: FieldSubtype | null): Step[] {
  const sections = modulesForRole(role, subtype).map((m) => ({ id: m.id as string, title: m.label, text: (m.id === 'planning' && subtype === 'chauffeur' ? DRIVER_PLANNING : undefined) ?? ROLE_TEXTS[role]?.[m.id] ?? SECTION_TEXTS[m.id] ?? '' }))
  return [...sections, ...COMMON_STEPS]
}

// Le menu existe deux fois dans la page (barre latérale, menu mobile) : on vise celui qui est affiché.
const findTarget = (id: string): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)].find((e) => e.getClientRects().length > 0) ?? null
const isMobile = () => window.matchMedia('(max-width: 767px)').matches
const GAP = 14
const EDGE = 12

// Tutoriel : l'écran est assombri, la section expliquée reste en lumière. Composant maison, sans dépendance.
// `setMenuOpen` : sur téléphone, le menu s'ouvre pour montrer la section (la cloche, elle, est dans l'en-tête).
export function Tutorial({ role, subtype, onClose, setMenuOpen }: { role: Role; subtype: FieldSubtype | null; onClose: () => void; setMenuOpen: (open: boolean) => void }) {
  const steps = useMemo(() => stepsFor(role, subtype), [role, subtype])
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<Rect | null>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const step = steps[index]

  const close = useCallback(() => {
    setMenuOpen(false)
    onClose()
  }, [onClose, setMenuOpen])

  const place = useCallback(() => {
    const target = findTarget(step.id)
    const tip = box.current
    if (!target || !tip) return
    const r = target.getBoundingClientRect()
    const s = { top: r.top - 4, left: r.left - 4, width: r.width + 8, height: r.height + 8 }
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    const beside = !isMobile() && s.left + s.width + GAP + w + EDGE <= window.innerWidth
    let top: number
    let left: number
    if (beside) {
      left = s.left + s.width + GAP
      top = s.top + s.height / 2 - h / 2
    } else {
      const below = s.top + s.height + GAP
      top = below + h + EDGE <= window.innerHeight ? below : s.top - GAP - h
      left = s.left
    }
    // L'infobulle ne sort jamais de l'écran.
    setSpot(s)
    setPos({ top: Math.max(EDGE, Math.min(top, window.innerHeight - h - EDGE)), left: Math.max(EDGE, Math.min(left, window.innerWidth - w - EDGE)) })
  }, [step.id])

  useLayoutEffect(() => {
    if (isMobile()) setMenuOpen(step.id !== 'notifications')
    // Le menu mobile vient peut-être de s'ouvrir : on attend son affichage avant de mesurer.
    const frame = requestAnimationFrame(() => {
      findTarget(step.id)?.scrollIntoView({ block: 'nearest' })
      place()
      box.current?.querySelector<HTMLElement>('[data-next]')?.focus({ preventScroll: true })
    })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [place, setMenuOpen, step.id])

  const last = index === steps.length - 1
  const next = useCallback(() => (last ? close() : setIndex((i) => i + 1)), [last, close])

  useEffect(() => {
    // Un clic sur une entrée du menu affiche son explication ; le reste de la page est neutralisé pendant le tutoriel.
    const onClick = (e: MouseEvent) => {
      const el = e.target as Element
      if (box.current?.contains(el)) return
      e.preventDefault()
      e.stopPropagation()
      const i = steps.findIndex((s) => s.id === el.closest<HTMLElement>('[data-tour]')?.dataset.tour)
      if (i >= 0) setIndex(i)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1))
      else if (e.key === 'Tab') {
        // Le focus reste dans l'infobulle.
        const list = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])]
        const at = list.indexOf(document.activeElement as HTMLElement)
        list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus()
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [steps, close, next])

  return (
    <div className="print:hidden">
      {/* Le grand contour assombrit tout, sauf la section expliquée. */}
      <div
        aria-hidden
        className="pointer-events-none fixed z-[60] rounded-ui border-[3px] border-white"
        style={spot ? { ...spot, boxShadow: '0 0 0 200vmax rgb(43 33 27 / 0.72)' } : { inset: 0, background: 'rgb(43 33 27 / 0.72)', border: 0 }}
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tuto-titre"
        aria-describedby="tuto-texte"
        className="fixed z-[61] w-[min(25rem,calc(100vw-1.5rem))] rounded-ui border-[3px] border-accent bg-surface p-5 shadow-lg"
        style={pos ? pos : { visibility: 'hidden', top: 0, left: 0 }}
      >
        <p className="text-sm font-semibold text-muted">{index + 1} sur {steps.length}</p>
        <h2 id="tuto-titre" className="mt-1">{step.title}</h2>
        <p id="tuto-texte" className="mt-2">{step.text}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!last && <Button variant="ghost" className="mr-auto" onClick={close}>Passer</Button>}
          <Button className={last ? 'ml-auto' : ''} disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>Précédent</Button>
          <Button data-next className="border-accent! bg-accent! text-accent-contrast!" onClick={next}>{last ? 'Terminer' : 'Suivant'}</Button>
        </div>
      </div>
    </div>
  )
}
