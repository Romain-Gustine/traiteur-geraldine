// Référence de dossier EV-AAAA-NNNN.
// L'ATTRIBUTION est faite par la base (trigger + compteur annuel, contrainte UNIQUE) :
// ce fichier ne fait que formater et valider.

const REFERENCE_PATTERN = /^EV-(\d{4})-(\d{4,})$/

// US12-5 (référence unique)
export function formatReference(year: number, counter: number): string {
  return `EV-${year}-${String(counter).padStart(4, '0')}`
}

// US12-5 : sert à reconnaître une référence saisie dans la recherche.
export function isValidReference(value: string): boolean {
  return REFERENCE_PATTERN.test(value.trim().toUpperCase())
}

export function parseReference(value: string): { year: number; counter: number } | null {
  const m = REFERENCE_PATTERN.exec(value.trim().toUpperCase())
  return m ? { year: Number(m[1]), counter: Number(m[2]) } : null
}
