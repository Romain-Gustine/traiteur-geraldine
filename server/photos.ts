// 6.5 : photos des rapports, enregistrées sur le disque du serveur, à côté de la base (UPLOAD_DIR pour choisir un autre dossier).
// Le nom du fichier est attribué ici : rien de ce qu'envoie le navigateur n'est utilisé pour construire un chemin.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Db } from './db.ts'

export function photoDir(db: Db): string {
  const dir = process.env.UPLOAD_DIR ?? (db.memory ? join(tmpdir(), `traiteur-photos-${process.pid}`) : join(dirname(db.name), 'photos'))
  mkdirSync(dir, { recursive: true })
  return dir
}
export const writePhoto = (db: Db, file: string, bytes: Uint8Array): void => writeFileSync(join(photoDir(db), file), bytes)
export const readPhoto = (db: Db, file: string): Buffer | null => (existsSync(join(photoDir(db), file)) ? readFileSync(join(photoDir(db), file)) : null)
export const deletePhoto = (db: Db, file: string): void => rmSync(join(photoDir(db), file), { force: true })
