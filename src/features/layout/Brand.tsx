// Nom de la maison. Le filet orange et vert reprend les deux accents de la marque : décor uniquement.
export function Brand({ large }: { large?: boolean }) {
  return (
    <div>
      <span className="flex gap-1" aria-hidden><span className="h-1 w-8 rounded-full bg-brand-orange" /><span className="h-1 w-4 rounded-full bg-brand-green" /></span>
      <p className={`mt-1 font-display font-bold leading-[1.05] ${large ? 'text-[3.25rem]' : 'whitespace-nowrap text-xl'}`}>Traiteur Géraldine</p>
    </div>
  )
}
