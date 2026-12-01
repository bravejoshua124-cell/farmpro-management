import {
  BarChart3,
  Beef,
  Boxes,
  Building2,
  CheckSquare,
  Egg,
  GitBranch,
  HeartPulse,
  LayoutDashboard,
  PackageCheck,
  Receipt,
  ShoppingCart,
  Truck,
  type LucideIcon,
} from 'lucide-react'

export interface AppModule {
  path: string
  title: string
  shortTitle: string
  description: string
  icon: LucideIcon
}

export const appModules: AppModule[] = [
  {
    path: '/dashboard',
    title: 'Dashboard',
    shortTitle: 'Overview',
    description: 'A current view of your farm activity.',
    icon: LayoutDashboard,
  },
  {
    path: '/farms',
    title: 'Farm Management',
    shortTitle: 'Farm management',
    description: 'Set your farm name, currency, and timezone.',
    icon: Building2,
  },
  {
    path: '/livestock',
    title: 'Livestock',
    shortTitle: 'Livestock',
    description: 'Individual animal records and history.',
    icon: Beef,
  },
  {
    path: '/poultry',
    title: 'Poultry',
    shortTitle: 'Poultry',
    description: 'Flock records, counts, and event history.',
    icon: Egg,
  },
  {
    path: '/inventory',
    title: 'Inventory',
    shortTitle: 'Inventory',
    description: 'Items, quantities, and stock movements.',
    icon: Boxes,
  },
  {
    path: '/production',
    title: 'Production',
    shortTitle: 'Production',
    description: 'Production records by item and source.',
    icon: PackageCheck,
  },
  {
    path: '/health',
    title: 'Health',
    shortTitle: 'Health',
    description: 'Health and treatment history.',
    icon: HeartPulse,
  },
  {
    path: '/breeding',
    title: 'Breeding',
    shortTitle: 'Breeding',
    description: 'Breeding events and parent records.',
    icon: GitBranch,
  },
  {
    path: '/sales',
    title: 'Sales and Customers',
    shortTitle: 'Sales',
    description: 'Sale records, customers, and receipts.',
    icon: ShoppingCart,
  },
  {
    path: '/purchases',
    title: 'Purchases and Suppliers',
    shortTitle: 'Purchases',
    description: 'Received purchases and supplier records.',
    icon: Truck,
  },
  {
    path: '/finance',
    title: 'Expenses and Finance',
    shortTitle: 'Finance',
    description: 'Operating expenses and payment balances.',
    icon: Receipt,
  },
  {
    path: '/tasks',
    title: 'Tasks and Activities',
    shortTitle: 'Tasks',
    description: 'Farm reminders and completion history.',
    icon: CheckSquare,
  },
  {
    path: '/reports',
    title: 'Reports',
    shortTitle: 'Reports',
    description: 'Farm records summarized for review.',
    icon: BarChart3,
  },
]
