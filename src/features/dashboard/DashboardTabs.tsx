import { useNavigate } from 'react-router-dom'
import { Tabs } from '../../ui'

export function DashboardTabs({ value }: { value: 'semaine' | 'chiffre' }) {
  const navigate = useNavigate()
  return <Tabs label="Tableau de bord" value={value} onChange={(v) => navigate(v === 'chiffre' ? '/chiffre-affaires' : '/tableau-de-bord')} tabs={[{ id: 'semaine', label: 'La semaine' }, { id: 'chiffre', label: 'Chiffre d’affaires' }]} />
}
