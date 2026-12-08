import {
  Activity,
  Award,
  ClipboardCheck,
  FileCheck2,
  FolderOpen,
  BellRing,
  BookOpen,
  Calendar,
  CreditCard,
  GraduationCap,
  ReceiptText,
  Layers,
  Layers3,
  LayoutDashboard,
  MessageSquareQuote,
  Newspaper,
  Presentation,
  Settings,
  ShoppingBag,
  Siren,
  Sparkles,
  TrendingUp,
  Users,
  Users2,
  UserRound,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { SALES_NAV } from '../features/sales/navigation'
import { alertTypesFor } from '../features/classAlerts/api'
import { isAdminRole, type AppRole } from '../types/roles'

type NavigationGroup = {
  label: string
  items: readonly { id: string; label: string; icon: LucideIcon }[]
}

/**
 * The Dashboard, plus the Class alerts inbox for everyone alerts are routed
 * to (AC alerts: sales and admins; support: tech admins and admins; Need
 * help: admins). See src/features/classAlerts.
 */
function overviewFor(role: AppRole): NavigationGroup {
  return {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      ...(alertTypesFor(role).length > 0
        ? [{ id: 'class-alerts', label: 'Class alerts', icon: Siren }]
        : []),
    ],
  }
}
const settings = {
  label: 'System',
  items: [{ id: 'settings', label: 'Settings', icon: Settings }],
}

const studentGroups: NavigationGroup[] = [
  {
    label: 'Learning',
    items: [
      { id: 'classroom', label: 'My Classroom', icon: Presentation },
      { id: 'courses', label: 'My Courses', icon: BookOpen },
      { id: 'schedule', label: 'Schedule', icon: Calendar },
      { id: 'recordings', label: 'My Recordings', icon: Video },
      { id: 'exams', label: 'Exams', icon: FileCheck2 },
      { id: 'grades', label: 'Grades', icon: Award },
      { id: 'billing', label: 'Invoices & Payments', icon: ReceiptText },
    ],
  },
  {
    label: 'Showcase',
    items: [
      { id: 'portfolio', label: 'My Portfolio', icon: FolderOpen },
      { id: 'profile', label: 'My Profile', icon: UserRound },
    ],
  },
]
const tutorGroups: NavigationGroup[] = [
  {
    label: 'Teaching',
    items: [
      { id: 'classrooms', label: 'My Classrooms', icon: Presentation },
      { id: 'students', label: 'My Students', icon: Users },
      { id: 'schedule', label: 'My Schedule', icon: Calendar },
      { id: 'course-assignment', label: 'Course Assignment', icon: Layers },
      { id: 'recordings', label: 'Class Recordings', icon: Video },
    ],
  },
  {
    label: 'Growth',
    items: [{ id: 'training', label: 'Training', icon: GraduationCap }],
  },
]
const adminGroups: NavigationGroup[] = [
  {
    label: 'Sales',
    items: [
      { id: 'sales', label: 'Sales & Trials', icon: TrendingUp },
      { id: 'follow-ups', label: 'Reminders & Follow-ups', icon: BellRing },
      { id: 'invoices', label: 'Invoices', icon: ReceiptText },
    ],
  },
  {
    label: 'E-Commerce',
    items: [{ id: 'shop', label: 'Shop Management', icon: ShoppingBag }],
  },
  {
    label: 'Website',
    items: [
      { id: 'blog', label: 'Blog Management', icon: Newspaper },
      { id: 'pricing', label: 'Pricing Plans', icon: CreditCard },
      { id: 'testimonials', label: 'Testimonials', icon: MessageSquareQuote },
    ],
  },
  {
    label: 'Management',
    items: [
      { id: 'users', label: 'Users & Staff', icon: Users },
      { id: 'Leads', label: 'Leads', icon: Users2 },
      { id: 'courses-hub', label: 'Courses Hub', icon: Layers3 },
      { id: 'classroom', label: 'Classroom', icon: Presentation },
      { id: 'Live Class Monitor', label: 'Live Class Monitor', icon: Activity },
      { id: 'training', label: 'Tutor Training', icon: GraduationCap },
      { id: 'exams', label: 'Exams', icon: ClipboardCheck },
      { id: 'global-schedule', label: 'Global Schedule', icon: Calendar },
      { id: 'recordings', label: 'Recordings Manager', icon: Video },
      { id: 'showcase', label: 'Portfolios & Profiles', icon: Sparkles },
    ],
  },
]

export type DashboardNavigation = (
  view: string,
  options?: Record<string, string>,
) => void

export function dashboardNavigation(role: AppRole) {
  const groups = isAdminRole(role)
    ? adminGroups
    : role === 'student'
      ? studentGroups
      : role === 'tutor'
        ? tutorGroups
        : [
            {
              label: 'Sales',
              items: [
                ...SALES_NAV,
                {
                  id: 'follow-ups',
                  label: 'Reminders & Follow-ups',
                  icon: BellRing,
                },
              ],
            },
          ]
  return [overviewFor(role), ...groups, settings]
}

/**
 * Old view ids that moved, with where they live now. Links in emails and
 * notifications keep working.
 */
const MOVED_VIEWS: Record<
  string,
  { view: string; options: Record<string, string> }
> = {
  trials: { view: 'training', options: { section: 'trials' } },
}

/** Where an old `?view=` now lives, or null when it hasn't moved. */
export function movedDashboardView(value: string | null) {
  return value ? (MOVED_VIEWS[value] ?? null) : null
}

export function dashboardView(role: AppRole, value: string | null) {
  return dashboardNavigation(role).some((group) =>
    group.items.some((item) => item.id === value),
  )
    ? (value ?? 'dashboard')
    : 'dashboard'
}

export function dashboardViewUrl(
  role: AppRole,
  view: string,
  options?: Record<string, string>,
) {
  const params = new URLSearchParams(options)
  if (view !== 'dashboard') params.set('view', view)
  const search = params.toString()
  return `/${role}${search ? `?${search}` : ''}`
}
