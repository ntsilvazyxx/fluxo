import { Archive, ClipboardList, Columns3, FileCheck, Users, UsersRound } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.tsx';
import { NavItem } from './NavItem.tsx';

export function NavHorizontal() {
  const { user } = useAuth();
  const roleCode = user?.role?.code;

  const canManageUsers = ['ADMIN_MASTER', 'SECRETARY'].includes(roleCode);

  const items = [
    { to: '/kanban', label: 'Kanban', icon: Columns3, end: true },
    { to: '/historico', label: 'Arquivadas', icon: Archive },
    ...(canManageUsers ? [{ to: '/usuarios', label: 'Usuários', icon: Users }] : []),
    ...(['SECRETARY', 'MANAGER'].includes(roleCode) ? [
      { to: '/deliberacoes', label: 'Deliberações', icon: FileCheck },
    ] : []),
    ...(['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN'].includes(roleCode) ? [{ to: '/diligencias', label: 'Diligências', icon: ClipboardList }] : []),
    ...(['SECRETARY', 'MANAGER', 'ADMIN_MASTER'].includes(roleCode) ? [{ to: '/processos-e-prazos', label: 'Processos e Prazos', icon: ClipboardList }] : []),
    { to: '/equipes', label: 'Equipes', icon: UsersRound },
  ];

  return (
    <nav aria-label="Navegação principal" className="w-full flex justify-center overflow-x-auto no-scrollbar">
      <ul className="flex items-center justify-center gap-2 sm:gap-3 md:gap-5 min-w-max mx-auto px-4 sm:px-6">
        {items.map((item) => (
          <li key={item.to}>
            <NavItem to={item.to} label={item.label} icon={item.icon} end={item.end} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
