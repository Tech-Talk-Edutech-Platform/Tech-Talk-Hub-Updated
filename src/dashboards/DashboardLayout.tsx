import { lazy, Suspense } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { DashboardFrame } from './DashboardFrame'
import { DashboardViewBoundary } from './DashboardViewBoundary'
import {
  dashboardView,
  dashboardViewUrl,
  movedDashboardView,
  type DashboardNavigation,
} from './navigation'
import { Toaster } from 'react-hot-toast'
import type { DashboardIdentity } from '../types/dashboardIdentity'
import { isAdminRole } from '../types/roles'
import { isSalesView } from '../features/sales/navigation'
import { notifyDashboardTutor } from './notifyDashboardTutor'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { useNotificationCenter } from '../features/notifications/useNotificationCenter'
import { useEngineHeartbeat } from '../features/followUps/useEngineHeartbeat'
import { alertTypesFor, useOpenAlertCount } from '../features/classAlerts/api'

const AdminPricingPage = lazy(() => import('./views/admin/AdminPricingPage'))
const GlobalScheduleView = lazy(() => import('./views/GlobalScheduleView'))
const ClassRecordingsManager = lazy(
  () => import('./views/ClassRecordingsManager'),
)
const StudentCoursesView = lazy(
  () => import('./views/student/StudentCoursesView'),
)
const StudentSettingsView = lazy(
  () => import('./views/student/StudentSettingsView'),
)
const StudentHomeView = lazy(() => import('./views/student/StudentHomeView'))
const StudentClassroomView = lazy(
  () => import('./views/student/StudentClassroomView'),
)
const StudentExamsView = lazy(() => import('./views/student/StudentExamsView'))
const StudentExam = lazy(() => import('./views/student/StudentExam'))
const StudentGradesView = lazy(
  () => import('./views/student/StudentGradesView'),
)
const AdminExamsView = lazy(() => import('./views/admin/exams/AdminExamsView'))
const TutorHomeView = lazy(() => import('./views/tutor/TutorHomeView'))
const TutorStudentsView = lazy(() => import('./views/tutor/TutorStudentsView'))
const TutorCourseAssignmentView = lazy(
  () => import('./views/tutor/TutorCourseAssignmentView'),
)
const TutorClassroomsView = lazy(
  () => import('./views/tutor/TutorClassroomsView'),
)
const TutorTrainingHub = lazy(() => import('./views/tutor/TutorTrainingHub'))
const AdminHomeView = lazy(() => import('./views/admin/AdminHomeView'))
const AdminUsersView = lazy(() => import('./views/admin/AdminUsersView'))
const Student360View = lazy(
  () => import('../features/student360/Student360View'),
)
const PortfolioView = lazy(() => import('../features/showcase/PortfolioView'))
const ProfileView = lazy(() => import('../features/showcase/ProfileView'))
const ShowcaseReviewView = lazy(
  () => import('../features/showcase/ShowcaseReviewView'),
)
const AdminCoursesView = lazy(() => import('./views/admin/AdminCoursesView'))
const LiveClassMonitor = lazy(() => import('./views/admin/LiveClassMonitor'))
const ClassroomManager = lazy(
  () => import('./views/admin/classroom/ClassroomManager'),
)
const AdminSettingsView = lazy(() => import('./views/admin/AdminSettingsView'))
const LeadsPage = lazy(() => import('./views/admin/LeadsPage'))
const AdminShopPage = lazy(() => import('./views/admin/AdminShopPage'))
const AdminBlogPage = lazy(() => import('./views/admin/AdminBlogPage'))
const AdminTestimonialsPage = lazy(
  () => import('./views/admin/AdminTestimonialsPage'),
)
const AdminTrainingView = lazy(() => import('./views/admin/AdminTrainingView'))
// Alerts tutors send from the classroom (AC, support, Need help).
const ClassAlertsView = lazy(() =>
  import('../features/classAlerts/ClassAlertsView').then((module) => ({
    default: module.ClassAlertsView,
  })),
)

const AdminSalesView = lazy(() =>
  import('../features/sales/SalesDashboardViews').then((module) => ({
    default: module.AdminSalesView,
  })),
)
const FollowUpsView = lazy(() => import('../features/followUps/FollowUpsView'))
const InvoicesView = lazy(() => import('../features/invoices/InvoicesView'))
const StudentBillingView = lazy(
  () => import('../features/invoices/StudentBillingView'),
)
const SalesPortalView = lazy(() =>
  import('../features/sales/SalesDashboardViews').then((module) => ({
    default: module.SalesPortalView,
  })),
)

export default function DashboardLayout({
  user,
  onProfileSaved,
}: {
  user: DashboardIdentity
  onProfileSaved?: () => void
}) {
  const { role } = user
  // One per dashboard: the bell in the sidebar and the one in the mobile top
  // bar share it, so a new notification pops up once.
  const notificationCenter = useNotificationCenter(user.id)
  // Admin and sales dashboards nudge the reminder engine while open.
  useEngineHeartbeat(isAdminRole(role) || role === 'marketer')
  // Sales, tech admins and admins each get the classroom alerts routed to
  // them; the sidebar shows how many are still open.
  const getsAlerts = alertTypesFor(role).length > 0
  const openAlerts = useOpenAlertCount(getsAlerts)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const activeView = dashboardView(role, params.get('view'))
  const setActiveView: DashboardNavigation = (view, options) => {
    void navigate(dashboardViewUrl(role, dashboardView(role, view), options))
  }
  const isAdmin = isAdminRole(role)
  const openRecordings = () => setActiveView('recordings')
  const moved = movedDashboardView(params.get('view'))
  if (moved) {
    return (
      <Navigate
        to={dashboardViewUrl(role, moved.view, moved.options)}
        replace
      />
    )
  }

  function renderMainContent() {
    if (activeView === 'class-alerts' && getsAlerts) {
      return <ClassAlertsView role={role} />
    }

    // Role-specific settings
    if (activeView === 'settings') {
      if (isAdmin) {
        return <AdminSettingsView user={user} onProfileSaved={onProfileSaved} />
      }

      return <StudentSettingsView user={user} onProfileSaved={onProfileSaved} />
    }

    // Shared recordings manager
    if (activeView === 'recordings') {
      return <ClassRecordingsManager userId={user.id} role={role} />
    }

    // Student views
    if (role === 'student') {
      switch (activeView) {
        case 'courses':
          return (
            <StudentCoursesView
              key={`${params.get('course')}/${params.get('lesson')}`}
              userId={user.id}
              requestedCourseId={params.get('course')}
              requestedLessonId={params.get('lesson')}
            />
          )

        case 'schedule':
          return (
            <GlobalScheduleView
              onBack={() => setActiveView('dashboard')}
              leadId={params.get('lead')}
              onClearLead={() => setActiveView(activeView)}
            />
          )

        case 'classroom':
          return <StudentClassroomView userId={user.id} />

        case 'exams': {
          const examId = params.get('exam')
          return examId ? (
            <StudentExam
              key={examId}
              userId={user.id}
              examId={examId}
              onExit={() => setActiveView('exams')}
            />
          ) : (
            <StudentExamsView
              userId={user.id}
              onOpenExam={(id) => setActiveView('exams', { exam: id })}
              onOpenGrades={() => setActiveView('grades')}
            />
          )
        }

        case 'grades':
          return <StudentGradesView userId={user.id} />

        case 'portfolio':
          return (
            <PortfolioView
              userId={user.id}
              onOpenProfile={() => setActiveView('profile')}
            />
          )

        case 'profile':
          return (
            <ProfileView
              userId={user.id}
              onOpenPortfolio={() => setActiveView('portfolio')}
            />
          )

        case 'billing':
          return (
            <StudentBillingView
              userId={user.id}
              invoiceId={params.get('invoice')}
            />
          )

        case 'dashboard':
        default:
          return (
            <StudentHomeView
              userId={user.id}
              onNavigate={setActiveView}
              onOpenRecordings={openRecordings}
            />
          )
      }
    }

    // Tutor views
    if (role === 'tutor') {
      switch (activeView) {
        case 'students':
          return params.get('student') ? (
            <Student360View
              key={params.get('student')}
              studentId={params.get('student') ?? ''}
              viewerId={user.id}
              backLabel="My students"
              onBack={() => setActiveView('students')}
            />
          ) : (
            <TutorStudentsView
              userId={user.id}
              onOpenHomework={() => setActiveView('course-assignment')}
              onOpenRecord={(id) => setActiveView('students', { student: id })}
            />
          )

        case 'schedule':
          return (
            <GlobalScheduleView
              onBack={() => setActiveView('dashboard')}
              leadId={params.get('lead')}
              onClearLead={() => setActiveView(activeView)}
            />
          )

        case 'course-assignment':
          return <TutorCourseAssignmentView userId={user.id} />

        case 'classrooms':
          return <TutorClassroomsView userId={user.id} />

        case 'training':
          return (
            <TutorTrainingHub
              userId={user.id}
              section={params.get('section') === 'trials' ? 'trials' : 'course'}
              onSectionChange={(section) =>
                setActiveView(
                  'training',
                  section === 'trials' ? { section } : undefined,
                )
              }
            />
          )

        case 'dashboard':
        default:
          return (
            <TutorHomeView
              userId={user.id}
              user={user}
              onNavigate={setActiveView}
              onOpenRecordings={openRecordings}
            />
          )
      }
    }

    // Marketer (sales team) views
    if (role === 'marketer') {
      if (activeView === 'follow-ups') {
        return <FollowUpsView userId={user.id} isAdmin={false} />
      }
      return (
        <SalesPortalView
          userId={user.id}
          name={user.full_name || ''}
          view={isSalesView(activeView) ? activeView : 'dashboard'}
          onNavigate={setActiveView}
        />
      )
    }

    // Admin views
    if (isAdmin) {
      switch (activeView) {
        case 'showcase':
          return (
            <ShowcaseReviewView
              onOpenStudent={(id) => setActiveView('users', { student: id })}
            />
          )

        case 'users':
          return params.get('student') ? (
            <Student360View
              key={params.get('student')}
              studentId={params.get('student') ?? ''}
              viewerId={user.id}
              backLabel="Users & staff"
              onBack={() => setActiveView('users')}
            />
          ) : (
            <AdminUsersView
              onOpenStudent={(id) => setActiveView('users', { student: id })}
            />
          )

        case 'Leads':
          return <LeadsPage />

        case 'follow-ups':
          return <FollowUpsView userId={user.id} isAdmin />

        case 'invoices':
          return (
            <InvoicesView
              userId={user.id}
              role={role}
              invoiceId={params.get('invoice')}
            />
          )

        case 'courses-hub':
          return <AdminCoursesView />

        case 'Live Class Monitor':
          return <LiveClassMonitor notifyTutor={notifyDashboardTutor} />

        case 'classroom':
          return <ClassroomManager />

        case 'global-schedule':
          return (
            <GlobalScheduleView
              onBack={() => setActiveView('dashboard')}
              leadId={params.get('lead')}
              onClearLead={() => setActiveView(activeView)}
            />
          )

        case 'shop':
          return <AdminShopPage />

        case 'blog':
          return <AdminBlogPage userId={user.id} role={role} />

        case 'sales':
          return (
            <AdminSalesView
              key={params.get('booking') ?? params.get('section') ?? 'all'}
              bookingId={params.get('booking')}
              showBookings={params.get('section') === 'bookings'}
              onClearBooking={() =>
                setActiveView('sales', { section: 'bookings' })
              }
            />
          )

        case 'testimonials':
          return <AdminTestimonialsPage />
        case 'training':
          return <AdminTrainingView />
        case 'exams':
          return (
            <AdminExamsView
              key={params.get('exam') ?? 'list'}
              userId={user.id}
              examId={params.get('exam')}
              onOpenExam={(id) =>
                setActiveView('exams', id ? { exam: id } : undefined)
              }
            />
          )
        case 'pricing':
          return <AdminPricingPage />
        case 'dashboard':
        default:
          return (
            <AdminHomeView
              userId={user.id}
              onNavigate={setActiveView}
              onOpenRecordings={openRecordings}
            />
          )
      }
    }

    return null
  }

  const scheduleView = isAdmin
    ? 'global-schedule'
    : role === 'marketer'
      ? null
      : 'schedule'
  const scheduleHref = scheduleView
    ? dashboardViewUrl(role, scheduleView)
    : undefined

  return (
    <DashboardFrame
      role={role}
      activeView={activeView}
      pending={false}
      badges={{ 'class-alerts': openAlerts }}
      notifications={{
        sidebar: (
          <NotificationBell
            center={notificationCenter}
            align="left"
            scheduleHref={scheduleHref}
          />
        ),
        header: (
          <NotificationBell
            center={notificationCenter}
            align="right"
            scheduleHref={scheduleHref}
          />
        ),
      }}
    >
      {activeView !== 'sales' &&
        activeView !== 'global-schedule' &&
        activeView !== 'schedule' &&
        role !== 'marketer' && <Toaster position="top-right" />}
      {role === 'marketer' &&
        (activeView === 'settings' ||
          activeView === 'follow-ups' ||
          activeView === 'class-alerts') && <Toaster position="top-right" />}
      <DashboardViewBoundary key={activeView}>
        <Suspense
          fallback={
            <output className="block p-6">Loading dashboard view…</output>
          }
        >
          {renderMainContent()}
        </Suspense>
      </DashboardViewBoundary>
    </DashboardFrame>
  )
}
