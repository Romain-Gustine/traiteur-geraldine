import { Banknote, BookOpen, CalendarDays, CalendarOff, CalendarRange, ChefHat, ClipboardList, FileText, FolderOpen, GitPullRequestArrow, LayoutDashboard, ListChecks, Package, Palette, ReceiptText, ShoppingCart, SlidersHorizontal, Truck, UserCheck, UsersRound, type LucideIcon } from 'lucide-react'
import type { ModuleId } from '../../domain/roles'

export const MODULE_ICONS: Record<ModuleId, LucideIcon> = {
  tableau_de_bord: LayoutDashboard,
  chiffre_affaires: Banknote,
  suivi: ListChecks,
  modifications: GitPullRequestArrow,
  dossiers: FolderOpen,
  catalogue: BookOpen,
  a_facturer: ReceiptText,
  rapports: FileText,
  planning: CalendarDays,
  mes_evenements: CalendarDays,
  affectations: UsersRound,
  planning_semaine: CalendarRange,
  absences_rh: UserCheck,
  mes_absences: CalendarOff,
  cuisine: ChefHat,
  achats: ShoppingCart,
  departs: Truck,
  materiel: Package,
  reglages: SlidersHorizontal,
  fiche_evenement: ClipboardList,
  styleguide: Palette,
}
