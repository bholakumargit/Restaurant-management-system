import {
  BarChart3,
  ChefHat,
  ClipboardList,
  Clock,
  Grid2X2,
  LayoutDashboard,
  Receipt,
  Sparkles,
  Users,
  UtensilsCrossed,
} from 'lucide-react';

export const ALL_ROLES = ['admin', 'manager', 'chef', 'waiter', 'cleaner', 'cashier'];

export const NAV = [
  {
    path: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['admin', 'manager'],
  },
  {
    path: '/tables',
    label: 'Tables',
    icon: Grid2X2,
    roles: ALL_ROLES,
  },
  {
    path: '/orders',
    label: 'Orders',
    icon: ClipboardList,
    roles: ['admin', 'manager', 'waiter', 'cashier'],
  },
  {
    path: '/kitchen',
    label: 'Kitchen',
    icon: ChefHat,
    roles: ['admin', 'manager', 'chef', 'waiter'],
  },
  {
    path: '/billing',
    label: 'Billing',
    icon: Receipt,
    roles: ['admin', 'manager', 'cashier'],
  },
  {
    path: '/cleaning',
    label: 'Cleaning',
    icon: Sparkles,
    roles: ['admin', 'manager', 'cleaner'],
  },
  {
    path: '/menu',
    label: 'Menu',
    icon: UtensilsCrossed,
    roles: ['admin', 'manager', 'chef'],
  },
  {
    path: '/staff',
    label: 'Staff',
    icon: Users,
    roles: ['admin', 'manager'],
  },
  {
    path: '/analytics',
    label: 'Analytics',
    icon: BarChart3,
    roles: ['admin', 'manager'],
  },
  {
    path: '/my-shift',
    label: 'My Shift',
    icon: Clock,
    roles: ALL_ROLES,
  },
];

export function homeFor(role) {
  switch (role) {
    case 'admin':
    case 'manager':
      return '/dashboard';
    case 'waiter':
      return '/tables';
    case 'chef':
      return '/kitchen';
    case 'cashier':
      return '/billing';
    case 'cleaner':
      return '/cleaning';
    default:
      return '/my-shift';
  }
}

export function rolesFor(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const item = NAV.find((entry) => entry.path === normalized);
  return item ? item.roles : ALL_ROLES;
}
