import { useState, useEffect } from 'react'
import {
  BookOpen,
  Search,
  FileText,
  CheckCircle2,
  AlertCircle,
  Unlock,
  Lock,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { supabase } from '../../../supabase'
import { toast } from 'react-hot-toast'
import type { Tables } from '../../../types/database'
import {
  isMissingColumn,
  USER_COLUMNS,
  USER_COLUMNS_WITH_COUNTRY,
} from '../../../lib/userColumns'
import { parseQuizAnswers, quizOptions } from '../../../lib/quiz'
import type { QuizAnswerReview } from '../../../lib/quiz'
import { byLessonPosition, isLessonUnlocked } from '../../../lib/lessonLocks'
import { Avatar } from '../../../components/ui/Avatar'
import { StudentProfileCard } from './StudentProfileCard'

interface Student {
  id: string
  full_name: string | null
  email?: string | null
  assigned_course_id?: string | null
  avatar_url?: string | null
  name?: string | null
  picture?: string | null
  user_metadata?: Record<string, unknown>
  time_zone?: string | null
  country?: string | null
  parent_id?: string | null
  created_at?: string | null
  subscription_tier?: string | null
  classes_per_week?: number | null
  classes_remaining?: number | null
  is_active?: boolean | null
}

type TutorStudentsViewProps = {
  userId: string
  /** Opens Course Assignment, where homework is set and reviewed. */
  onOpenHomework: () => void
  /** Opens a student's full record (Student 360). */
  onOpenRecord?: (studentId: string) => void
}

interface Course {
  id: string
  title: string
  thumbnail_url?: string | null
}

interface Lesson {
  id: string
  title: string
  position?: number | null
  quiz?: { id: string; title: string; passing_score?: number | null } | null
}

interface Phase {
  id: string
  phase_number: number | null
  title: string
  course_lessons: Lesson[]
}

interface StudentAttempt {
  id: string
  quiz_id: string | null
  score: number
  passed: boolean
  completed_at: string | null
}

interface LessonDetails {
  notes: {
    title?: string | null
    content?: string | null
    video_url?: string | null
  } | null
  quiz: { id: string; title: string; passing_score?: number | null } | null
  questions: Tables<'quiz_questions'>[]
}

/** How a student's answer to one option reads in the tutor's review. */
function reviewOptionStyle(
  question: QuizAnswerReview,
  optionIdx: number,
): { className: string; note: string } {
  const chosen = question.chosenIndex === optionIdx
  const correct = question.correctIndex === optionIdx
  if (chosen && correct) {
    return {
      className:
        'border-emerald-500/30 bg-emerald-500/10 font-bold text-emerald-600',
      note: '✓ Student’s answer',
    }
  }
  if (chosen) {
    return {
      className: 'border-rose-500/30 bg-rose-500/10 font-bold text-rose-600',
      note: '✗ Student’s answer',
    }
  }
  if (correct) {
    return {
      className:
        'border-dashed border-emerald-500/40 text-emerald-600 dark:text-emerald-400',
      note: 'Correct answer',
    }
  }
  return {
    className:
      'border-gray-200 text-gray-600 dark:border-white/10 dark:text-gray-400',
    note: '',
  }
}

/** The student's answers on an attempt, marked right or wrong. */
function QuizAnswersReview({ review }: { review: QuizAnswerReview[] }) {
  const correctCount = review.filter(
    (q) => q.chosenIndex !== null && q.chosenIndex === q.correctIndex,
  ).length

  return (
    <div className="space-y-2.5">
      <p className="text-[11px] font-bold text-gray-600 dark:text-gray-300">
        Student’s answers: {correctCount} of {review.length} correct
      </p>
      <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {review.map((q, idx) => {
          const isRight =
            q.chosenIndex !== null && q.chosenIndex === q.correctIndex
          return (
            <div
              key={q.questionId || idx}
              className="space-y-1.5 rounded-xl bg-gray-50 p-3 text-xs dark:bg-white/5"
            >
              <p className="font-bold text-gray-900 dark:text-white">
                <span
                  className={isRight ? 'text-emerald-600' : 'text-rose-600'}
                  aria-label={isRight ? 'Correct' : 'Wrong'}
                >
                  {isRight ? '✓' : '✗'}
                </span>{' '}
                Q{idx + 1}. {q.questionText}
              </p>
              {q.chosenIndex === null && (
                <p className="pl-3 text-[11px] font-bold text-rose-600">
                  No answer given
                </p>
              )}
              <div className="grid grid-cols-1 gap-1.5 pl-3 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => {
                  const { className, note } = reviewOptionStyle(q, optIdx)
                  return (
                    <span
                      // oxlint-disable-next-line react/no-array-index-key -- a question's options are a fixed list that is never reordered, so the position is the option's identity
                      key={optIdx}
                      className={`rounded-lg border p-1.5 text-[11px] ${className}`}
                    >
                      {optIdx + 1}. {opt}
                      {note && (
                        <span className="block text-[10px] font-bold">
                          {note}
                        </span>
                      )}
                    </span>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function TutorStudentsView({
  userId,
  onOpenHomework,
  onOpenRecord,
}: TutorStudentsViewProps) {
  const [students, setStudents] = useState<Student[]>([])
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)

  // Multi-course support state
  const [studentCourses, setStudentCourses] = useState<Course[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState('')

  const [studentPhases, setStudentPhases] = useState<Phase[]>([])
  const [studentAttempts, setStudentAttempts] = useState<StudentAttempt[]>([])
  const [completedLessonIds, setCompletedLessonIds] = useState<
    Set<string | null>
  >(new Set())
  const [loadingStudents, setLoadingStudents] = useState(true)
  const [loadingData, setLoadingData] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [unlockingLessonId, setUnlockingLessonId] = useState<string | null>(
    null,
  )

  // Sidebar collapsed state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)

  // Track collapsed state per phase (auto-collapsed if complete)
  const [collapsedPhases, setCollapsedPhases] = useState<
    Record<string, boolean | undefined>
  >({})

  // Track expanded lesson details inline view for notes & quizzes
  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(null)
  const [lessonContentMap, setLessonContentMap] = useState<
    Record<string, LessonDetails>
  >({})
  // The student's saved answers, by attempt id; null when none were saved
  // (attempts from before answers were kept only have a score).
  const [attemptAnswers, setAttemptAnswers] = useState<
    Record<string, QuizAnswerReview[] | null>
  >({})

  useEffect(() => {
    const fetchAssignedStudents = async () => {
      if (!userId) return
      setLoadingStudents(true)
      try {
        const withCountry = await supabase
          .from('users')
          .select(USER_COLUMNS_WITH_COUNTRY)
          .eq('assigned_tutor_id', userId)
          .eq('role', 'student')
        // No country column until migration 20261208130000 is applied.
        const { data, error } = isMissingColumn(withCountry.error)
          ? await supabase
              .from('users')
              .select(USER_COLUMNS)
              .eq('assigned_tutor_id', userId)
              .eq('role', 'student')
          : withCountry

        if (error) throw error
        setStudents(data || [])
        if (data && data.length > 0) {
          setSelectedStudent(data[0])
        }
      } catch (err) {
        console.error('Error fetching assigned students:', err)
      } finally {
        setLoadingStudents(false)
      }
    }

    void fetchAssignedStudents()
  }, [userId])

  // Fetch student's enrolled courses when selectedStudent changes
  useEffect(() => {
    const fetchStudentCourses = async () => {
      if (!selectedStudent?.id) {
        setStudentCourses([])
        setSelectedCourseId('')
        return
      }

      try {
        // 1. Fetch from student_enrollments
        const { data: enrollments, error } = await supabase
          .from('student_enrollments')
          .select('course_id, courses(id, title, thumbnail_url)')
          .eq('student_id', selectedStudent.id)

        if (error) throw error

        let enrolledCourses: Course[] = (enrollments || []).flatMap(
          (enrollment) => enrollment.courses ?? [],
        )

        // 2. Fallback to assigned_course_id if enrollments are empty
        if (
          enrolledCourses.length === 0 &&
          selectedStudent.assigned_course_id
        ) {
          const { data: courseData } = await supabase
            .from('courses')
            .select('id, title, thumbnail_url')
            .eq('id', selectedStudent.assigned_course_id)
            .maybeSingle()

          if (courseData) {
            enrolledCourses = [courseData]
          }
        }

        setStudentCourses(enrolledCourses)
        if (enrolledCourses.length > 0) {
          setSelectedCourseId(enrolledCourses[0].id)
        } else {
          setSelectedCourseId('')
          setStudentPhases([])
        }
      } catch (err) {
        console.error('Error loading student courses:', err)
        setStudentCourses([])
        setSelectedCourseId('')
      }
    }

    void fetchStudentCourses()
  }, [selectedStudent])

  // Fetch academic data (progress, syllabus, quiz attempts) when selectedStudent or selectedCourseId changes
  useEffect(() => {
    const fetchStudentAcademicData = async () => {
      if (!selectedStudent?.id || !selectedCourseId) {
        setStudentPhases([])
        return
      }

      setLoadingData(true)
      setExpandedLessonId(null)
      try {
        const { data: progressData } = await supabase
          .from('student_lesson_progress')
          .select('lesson_id, status')
          .eq('student_id', selectedStudent.id)
          .eq('status', 'completed')

        const completedSet = new Set(
          (progressData || []).map((p) => p.lesson_id),
        )
        setCompletedLessonIds(completedSet)

        const { data: phaseData } = await supabase
          .from('course_phases')
          .select(
            `
            id,
            phase_number,
            title,
            focus,
            course_lessons (
              id,
              title,
              position
            )
          `,
          )
          .eq('course_id', selectedCourseId)
          .order('phase_number', { ascending: true })

        const { data: quizzesData } = await supabase
          .from('quizzes')
          .select('id, title, passing_score, lesson_id')
          .eq('course_id', selectedCourseId)

        const enrichedPhases: Phase[] = (phaseData || []).map((phase) => ({
          id: phase.id,
          phase_number: phase.phase_number,
          title: phase.title,
          course_lessons: phase.course_lessons
            .toSorted(byLessonPosition)
            .map((lesson) => ({
              id: lesson.id,
              title: lesson.title,
              position: lesson.position,
              quiz:
                (quizzesData || []).find((q) => q.lesson_id === lesson.id) ||
                null,
            })),
        }))

        setStudentPhases(enrichedPhases)

        const initialCollapseState: Record<string, boolean> = {}
        enrichedPhases.forEach((phase) => {
          const lessons = phase.course_lessons || []
          const allComplete =
            lessons.length > 0 && lessons.every((l) => completedSet.has(l.id))
          initialCollapseState[phase.id] = allComplete
        })
        setCollapsedPhases(initialCollapseState)

        const { data: attemptsData } = await supabase
          .from('student_quiz_attempts')
          .select('*')
          .eq('student_id', selectedStudent.id)
          .order('completed_at', { ascending: false })

        setStudentAttempts(attemptsData || [])
      } catch (err) {
        console.error('Error fetching student academic data:', err)
      } finally {
        setLoadingData(false)
      }
    }

    void fetchStudentAcademicData()
  }, [selectedStudent, selectedCourseId])

  /** The answers the student gave on one attempt (loaded once per attempt). */
  const loadAttemptAnswers = async (attemptId: string) => {
    if (attemptId in attemptAnswers) return
    const { data, error } = await supabase
      .from('student_quiz_attempt_answers')
      .select('answers')
      .eq('attempt_id', attemptId)
      .maybeSingle()
    if (error) console.error('Error loading the student’s quiz answers:', error)
    setAttemptAnswers((prev) => ({
      ...prev,
      [attemptId]: data ? parseQuizAnswers(data.answers) : null,
    }))
  }

  const handleLessonClick = async (
    lessonId: string,
    isUnlocked: boolean,
    attemptId: string | null,
  ) => {
    if (!isUnlocked) {
      toast.error('Lesson is locked. Unlock it first to inspect content.')
      return
    }

    if (expandedLessonId === lessonId) {
      setExpandedLessonId(null)
      return
    }

    setExpandedLessonId(lessonId)
    if (attemptId) void loadAttemptAnswers(attemptId)

    if (lessonContentMap[lessonId]) return

    try {
      const { data: notesData } = await supabase
        .from('notes')
        .select('*')
        .eq('lesson_id', lessonId)
        .maybeSingle()

      const { data: quizData } = await supabase
        .from('quizzes')
        .select('id, title, passing_score')
        .eq('lesson_id', lessonId)
        .maybeSingle()

      let questions: LessonDetails['questions'] = []
      if (quizData?.id) {
        const { data: qData } = await supabase
          .from('quiz_questions')
          .select('*')
          .eq('quiz_id', quizData.id)
          .order('position', { ascending: true })
        questions = qData || []
      }

      setLessonContentMap((prev) => ({
        ...prev,
        [lessonId]: {
          notes: notesData || null,
          quiz: quizData || null,
          questions: questions,
        },
      }))
    } catch (err) {
      console.error('Error loading lesson details:', err)
      toast.error('Failed to load lesson notes/quiz.')
    }
  }

  const handleToggleLock = async (
    lessonId: string,
    isCurrentlyCompleted: boolean,
    phaseId: string,
    lessonsInPhase: Lesson[],
  ) => {
    setUnlockingLessonId(lessonId)
    try {
      const newStatus = isCurrentlyCompleted ? 'in_progress' : 'completed'

      const { error } = await supabase.from('student_lesson_progress').upsert(
        {
          student_id: selectedStudent!.id,
          lesson_id: lessonId,
          status: newStatus,
          completed_at: isCurrentlyCompleted ? null : new Date().toISOString(),
        },
        { onConflict: 'student_id,lesson_id' },
      )

      if (error) throw error

      const nextCompletedSet = new Set(completedLessonIds)
      if (isCurrentlyCompleted) {
        nextCompletedSet.delete(lessonId)
      } else {
        nextCompletedSet.add(lessonId)
      }
      setCompletedLessonIds(nextCompletedSet)

      const allNowComplete =
        lessonsInPhase.length > 0 &&
        lessonsInPhase.every((l) => nextCompletedSet.has(l.id))
      if (allNowComplete) {
        setCollapsedPhases((prev) => ({ ...prev, [phaseId]: true }))
      }

      toast.success(
        isCurrentlyCompleted
          ? 'Lesson locked successfully!'
          : 'Lesson manually unlocked & marked complete!',
      )
    } catch (err) {
      console.error('Toggle lock error:', err)
      toast.error(
        'Failed to update lesson status: ' +
          (err instanceof Error ? err.message : 'Unknown error'),
      )
    } finally {
      setUnlockingLessonId(null)
    }
  }

  const togglePhaseCollapse = (phaseId: string) => {
    setCollapsedPhases((prev) => ({
      ...prev,
      [phaseId]: !prev[phaseId],
    }))
  }

  const filteredStudents = students.filter(
    (student) =>
      (student.full_name || student.name)
        ?.toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      student.email?.toLowerCase().includes(searchTerm.toLowerCase()),
  )

  const selectedCourse =
    studentCourses.find((course) => course.id === selectedCourseId) ?? null
  const courseLessons = studentPhases.flatMap((phase) => phase.course_lessons)
  const courseQuizIds = new Set(
    courseLessons.flatMap((lesson) => (lesson.quiz ? [lesson.quiz.id] : [])),
  )
  const progress =
    selectedCourse && !loadingData
      ? {
          title: selectedCourse.title,
          lessonsDone: courseLessons.filter((lesson) =>
            completedLessonIds.has(lesson.id),
          ).length,
          lessonsTotal: courseLessons.length,
          quizzesPassed: new Set(
            studentAttempts
              .filter(
                (attempt) =>
                  attempt.passed &&
                  attempt.quiz_id !== null &&
                  courseQuizIds.has(attempt.quiz_id),
              )
              .map((attempt) => attempt.quiz_id),
          ).size,
          quizzesTotal: courseQuizIds.size,
        }
      : null

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white">
          My Students
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Each student’s details, family contact, progress and homework, plus
          their course lessons, notes and quizzes.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Sidebar Container */}
        <div
          className={`transition-all duration-300 ${isSidebarCollapsed ? 'w-20 px-3 lg:col-span-1' : 'lg:col-span-4'} relative space-y-4 rounded-[32px] border border-gray-100 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-white/5`}
        >
          {/* Collapse/Expand Toggle Button */}
          <button
            type="button"
            aria-label={
              isSidebarCollapsed ? 'Show student list' : 'Hide student list'
            }
            aria-expanded={!isSidebarCollapsed}
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="absolute top-6 -right-3 z-10 flex hidden h-7 w-7 items-center justify-center rounded-full bg-purple-600 text-white shadow-md transition-colors hover:bg-purple-700 lg:flex"
            title={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isSidebarCollapsed ? (
              <ChevronRight size={14} />
            ) : (
              <ChevronLeft size={14} />
            )}
          </button>

          {!isSidebarCollapsed && (
            <div className="relative">
              <Search
                size={16}
                className="absolute top-3.5 left-4 text-gray-400"
              />
              <input
                type="search"
                aria-label="Search students"
                placeholder="Search students..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-2xl border border-gray-200 bg-gray-50 py-3 pr-4 pl-11 text-xs font-medium focus:border-purple-500 focus:outline-hidden dark:border-white/10 dark:bg-white/5"
              />
            </div>
          )}

          {loadingStudents ? (
            <div className="py-12 text-center text-xs text-gray-400">
              {!isSidebarCollapsed && 'Loading students...'}
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-400">
              {!isSidebarCollapsed && 'No assigned students found.'}
            </div>
          ) : (
            <div className="max-h-[500px] space-y-2 overflow-y-auto pr-1">
              {filteredStudents.map((student) => {
                const isSelected = selectedStudent?.id === student.id
                const studentName =
                  student.full_name || student.name || 'Student'
                const avatarImg =
                  student.avatar_url ||
                  (typeof student.user_metadata?.avatar_url === 'string'
                    ? student.user_metadata.avatar_url
                    : undefined) ||
                  student.picture

                return (
                  <button
                    key={student.id}
                    onClick={() => setSelectedStudent(student)}
                    title={studentName}
                    className={`flex w-full items-center rounded-2xl p-2.5 transition-all ${
                      isSidebarCollapsed ? 'justify-center' : 'gap-3 text-left'
                    } ${
                      isSelected
                        ? 'bg-purple-600 text-white shadow-md shadow-purple-500/20'
                        : 'text-gray-900 hover:bg-gray-50 dark:text-white dark:hover:bg-white/5'
                    }`}
                  >
                    <Avatar
                      name={studentName}
                      src={avatarImg}
                      userRole="student"
                      size={36}
                      className={
                        isSelected
                          ? 'ring-2 ring-white/40'
                          : 'ring-1 ring-purple-500/20'
                      }
                    />

                    {!isSidebarCollapsed && (
                      <div className="overflow-hidden">
                        <h4 className="truncate text-sm font-bold">
                          {studentName}
                        </h4>
                        <p
                          className={`truncate text-[10px] ${isSelected ? 'text-purple-100' : 'text-gray-400'}`}
                        >
                          {student.email}
                        </p>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Main Curriculum Content Area */}
        <div
          className={`transition-all duration-300 ${isSidebarCollapsed ? 'lg:col-span-11' : 'lg:col-span-8'} space-y-6`}
        >
          {selectedStudent ? (
            <div className="space-y-6">
              <StudentProfileCard
                tutorId={userId}
                student={{
                  id: selectedStudent.id,
                  name:
                    selectedStudent.full_name ||
                    selectedStudent.name ||
                    'Student',
                  email: selectedStudent.email ?? null,
                  avatarUrl: selectedStudent.avatar_url ?? null,
                  timeZone: selectedStudent.time_zone ?? null,
                  country: selectedStudent.country ?? null,
                  parentId: selectedStudent.parent_id ?? null,
                  joinedAt: selectedStudent.created_at ?? null,
                  plan: selectedStudent.subscription_tier ?? null,
                  classesPerWeek: selectedStudent.classes_per_week ?? null,
                  classesRemaining: selectedStudent.classes_remaining ?? null,
                  isActive: selectedStudent.is_active ?? null,
                }}
                progress={progress}
                onOpenHomework={onOpenHomework}
                onOpenRecord={
                  onOpenRecord
                    ? () => onOpenRecord(selectedStudent.id)
                    : undefined
                }
              />
              {/* Course Selection Tabs for Student */}
              {studentCourses.length > 0 && (
                <div className="flex scrollbar-none items-center gap-3 overflow-x-auto pb-2">
                  {studentCourses.map((course) => {
                    const isSelected = selectedCourseId === course.id
                    return (
                      <button
                        key={course.id}
                        onClick={() => setSelectedCourseId(course.id)}
                        className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition-all ${
                          isSelected
                            ? 'border-purple-500 bg-purple-600 text-white shadow-md shadow-purple-500/20'
                            : 'border-gray-200 bg-white text-gray-700 hover:border-purple-500/40 dark:border-white/10 dark:bg-white/4 dark:text-gray-200'
                        }`}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-purple-500/20 text-xs font-bold">
                          {course.thumbnail_url ? (
                            <img
                              src={course.thumbnail_url}
                              alt={course.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <BookOpen
                              size={16}
                              className={
                                isSelected ? 'text-white' : 'text-purple-500'
                              }
                            />
                          )}
                        </div>
                        <span className="max-w-[180px] truncate text-sm font-bold">
                          {course.title}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {loadingData ? (
                <div className="rounded-[32px] border border-gray-100 bg-white p-12 text-center text-xs text-gray-400 dark:border-white/10 dark:bg-white/5">
                  Loading student curriculum data...
                </div>
              ) : studentPhases.length === 0 ? (
                <div className="rounded-[32px] border border-gray-100 bg-white p-12 text-center dark:border-white/10 dark:bg-white/5">
                  <FileText size={40} className="mx-auto mb-3 text-gray-300" />
                  <p className="text-sm font-bold text-gray-500">
                    No course assigned or syllabus found for this track.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {studentPhases.map((phase) => {
                    const lessons = phase.course_lessons || []
                    const isPhaseComplete =
                      lessons.length > 0 &&
                      lessons.every((l) => completedLessonIds.has(l.id))
                    const isCollapsed = collapsedPhases[phase.id] ?? false

                    return (
                      <div
                        key={phase.id}
                        className="space-y-3 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs transition-all dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3 dark:border-white/5">
                          <div className="flex items-center gap-2.5">
                            {isPhaseComplete && (
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600">
                                <CheckCircle2 size={14} />
                              </div>
                            )}
                            <div>
                              <span className="text-[10px] font-black tracking-wider text-purple-600 uppercase">
                                Phase {phase.phase_number}
                              </span>
                              <h4 className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                                {phase.title}
                              </h4>
                            </div>
                          </div>

                          <button
                            onClick={() => togglePhaseCollapse(phase.id)}
                            className="flex items-center gap-1 rounded-xl bg-gray-50 px-3 py-1.5 text-xs font-bold text-gray-400 transition-all hover:text-purple-600 dark:bg-white/5"
                          >
                            {isCollapsed ? (
                              <>
                                <span>Expand</span> <ChevronDown size={14} />
                              </>
                            ) : (
                              <>
                                <span>Collapse</span> <ChevronUp size={14} />
                              </>
                            )}
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div className="space-y-3 pt-1">
                            {lessons.map((lesson, lessonIdx, lessonsArray) => {
                              const isCompleted = completedLessonIds.has(
                                lesson.id,
                              )
                              const isUnlocked = isLessonUnlocked(
                                lessonsArray,
                                lessonIdx,
                                completedLessonIds,
                              )

                              const quiz = lesson.quiz
                              const attempt = quiz
                                ? studentAttempts.find(
                                    (a) => a.quiz_id === quiz.id,
                                  )
                                : null

                              const attemptCount = quiz
                                ? studentAttempts.filter(
                                    (a) => a.quiz_id === quiz.id,
                                  ).length
                                : 0
                              // undefined while loading; null when none were saved
                              const answerReview:
                                QuizAnswerReview[] | null | undefined =
                                attempt && attempt.id in attemptAnswers
                                  ? attemptAnswers[attempt.id]
                                  : attempt
                                    ? undefined
                                    : null

                              const isExpanded = expandedLessonId === lesson.id
                              const lessonDetails = lessonContentMap[lesson.id]

                              return (
                                <div
                                  key={lesson.id}
                                  className={`rounded-xl border bg-gray-50/60 p-3.5 transition-all dark:bg-white/2 ${
                                    !isUnlocked
                                      ? 'border-dashed border-gray-300 opacity-60 dark:border-white/10'
                                      : 'border-gray-200/60 dark:border-white/5'
                                  }`}
                                >
                                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleLessonClick(
                                          lesson.id,
                                          isUnlocked,
                                          attempt?.id ?? null,
                                        )
                                      }
                                      className={`flex-1 space-y-1 text-left ${isUnlocked ? 'group cursor-pointer' : 'cursor-not-allowed'}`}
                                    >
                                      <div className="flex items-center gap-2">
                                        {isCompleted ? (
                                          <CheckCircle2
                                            size={16}
                                            className="shrink-0 text-emerald-500"
                                          />
                                        ) : isUnlocked ? (
                                          <AlertCircle
                                            size={16}
                                            className="shrink-0 text-amber-500 transition-colors group-hover:text-purple-600"
                                          />
                                        ) : (
                                          <Lock
                                            size={16}
                                            className="shrink-0 text-gray-400"
                                          />
                                        )}
                                        <span className="flex items-center gap-1.5 text-xs font-bold text-gray-900 transition-colors group-hover:text-purple-600 dark:text-white">
                                          {lesson.title}{' '}
                                          {!isUnlocked && '(Locked)'}
                                          {isUnlocked && (
                                            <span className="text-[10px] font-normal text-purple-500 underline">
                                              (
                                              {isExpanded
                                                ? 'Hide Content'
                                                : 'View Notes & Quiz'}
                                              )
                                            </span>
                                          )}
                                        </span>
                                      </div>

                                      {quiz ? (
                                        <p className="pl-6 text-[11px] text-gray-500 dark:text-gray-400">
                                          Quiz:{' '}
                                          <span className="font-semibold">
                                            {quiz.title}
                                          </span>{' '}
                                          —{' '}
                                          {attempt ? (
                                            <span
                                              className={
                                                attempt.passed
                                                  ? 'font-bold text-emerald-600'
                                                  : 'font-bold text-rose-600'
                                              }
                                            >
                                              Score: {attempt.score}% (
                                              {attempt.passed
                                                ? 'Passed'
                                                : 'Failed'}
                                              )
                                            </span>
                                          ) : (
                                            <span className="text-gray-400 italic">
                                              Not attempted yet
                                            </span>
                                          )}
                                        </p>
                                      ) : (
                                        <p className="pl-6 text-[11px] text-gray-400 italic">
                                          No quiz attached
                                        </p>
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleLock(
                                          lesson.id,
                                          isCompleted,
                                          phase.id,
                                          lessons,
                                        )
                                      }
                                      disabled={unlockingLessonId === lesson.id}
                                      className={`flex shrink-0 items-center gap-1.5 self-end rounded-lg px-3 py-1.5 text-xs font-bold shadow-xs transition-all disabled:opacity-50 sm:self-center ${
                                        isCompleted
                                          ? 'border border-rose-500/20 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20'
                                          : 'bg-purple-600 text-white hover:bg-purple-700'
                                      }`}
                                    >
                                      {isCompleted ? (
                                        <Lock size={13} />
                                      ) : (
                                        <Unlock size={13} />
                                      )}
                                      {unlockingLessonId === lesson.id
                                        ? 'Updating...'
                                        : isCompleted
                                          ? 'Lock Lesson'
                                          : 'Unlock Lesson'}
                                    </button>
                                  </div>

                                  {isUnlocked && isExpanded && (
                                    <div className="animate-fade-in mt-4 space-y-4 border-t border-gray-200 pt-4 dark:border-white/10">
                                      {!lessonDetails ? (
                                        <div className="py-6 text-center text-xs text-gray-400">
                                          Loading lesson content...
                                        </div>
                                      ) : (
                                        <>
                                          <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 dark:border-white/5 dark:bg-white/5">
                                            <h5 className="flex items-center gap-1.5 text-xs font-black tracking-wider text-purple-600 uppercase">
                                              <FileText size={14} /> Lesson
                                              Notes Content
                                            </h5>
                                            {lessonDetails.notes ? (
                                              <div className="space-y-2">
                                                <p className="text-xs font-bold text-gray-800 dark:text-gray-200">
                                                  {lessonDetails.notes.title}
                                                </p>
                                                <p className="max-h-48 overflow-y-auto rounded-xl bg-gray-50 p-3 text-xs leading-relaxed whitespace-pre-wrap text-gray-600 dark:bg-white/5 dark:text-gray-300">
                                                  {lessonDetails.notes
                                                    .content ||
                                                    'No detailed text content provided.'}
                                                </p>
                                                {lessonDetails.notes
                                                  .video_url && (
                                                  <a
                                                    href={
                                                      lessonDetails.notes
                                                        .video_url
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-purple-600 hover:underline"
                                                  >
                                                    <ExternalLink size={12} />{' '}
                                                    Watch Video Material
                                                  </a>
                                                )}
                                              </div>
                                            ) : (
                                              <p className="text-xs text-gray-400 italic">
                                                No notes uploaded for this
                                                lesson.
                                              </p>
                                            )}
                                          </div>

                                          <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-white/5 dark:bg-white/5">
                                            <h5 className="flex items-center gap-1.5 text-xs font-black tracking-wider text-pink-600 uppercase">
                                              <HelpCircle size={14} /> Attached
                                              Quiz & Questions (
                                              {lessonDetails.questions.length})
                                            </h5>
                                            {lessonDetails.quiz ? (
                                              <div className="space-y-3">
                                                <p className="text-xs font-bold text-gray-800 dark:text-gray-200">
                                                  {lessonDetails.quiz.title}{' '}
                                                  (Passing Score:{' '}
                                                  {
                                                    lessonDetails.quiz
                                                      .passing_score
                                                  }
                                                  %)
                                                </p>
                                                {attempt && (
                                                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                                    Latest attempt:{' '}
                                                    <span
                                                      className={
                                                        attempt.passed
                                                          ? 'font-bold text-emerald-600'
                                                          : 'font-bold text-rose-600'
                                                      }
                                                    >
                                                      {attempt.score}% (
                                                      {attempt.passed
                                                        ? 'Passed'
                                                        : 'Failed'}
                                                      )
                                                    </span>
                                                    {attemptCount > 1 &&
                                                      ` · ${attemptCount} attempts`}
                                                    {attempt.completed_at &&
                                                      ` · ${new Date(
                                                        attempt.completed_at,
                                                      ).toLocaleString(
                                                        undefined,
                                                        {
                                                          dateStyle: 'medium',
                                                          timeStyle: 'short',
                                                        },
                                                      )}`}
                                                  </p>
                                                )}
                                                {attempt &&
                                                answerReview === undefined ? (
                                                  <p className="text-xs text-gray-400">
                                                    Loading the student’s
                                                    answers…
                                                  </p>
                                                ) : answerReview &&
                                                  answerReview.length > 0 ? (
                                                  <QuizAnswersReview
                                                    review={answerReview}
                                                  />
                                                ) : lessonDetails.questions
                                                    .length > 0 ? (
                                                  <div className="space-y-2.5">
                                                    <p className="rounded-lg bg-amber-500/10 p-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                                      {attempt
                                                        ? 'This attempt was taken before answers were saved, so only its score is available. Answers show here for attempts from now on.'
                                                        : 'Not attempted yet. The student’s answers will show here once they take the quiz.'}
                                                    </p>
                                                    <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                                                      {lessonDetails.questions.map(
                                                        (q, idx) => (
                                                          <div
                                                            key={q.id}
                                                            className="space-y-1.5 rounded-xl bg-gray-50 p-3 text-xs dark:bg-white/5"
                                                          >
                                                            <p className="font-bold text-gray-900 dark:text-white">
                                                              Q{idx + 1}.{' '}
                                                              {q.question_text}
                                                            </p>
                                                            <div className="grid grid-cols-1 gap-1.5 pl-3 sm:grid-cols-2">
                                                              {quizOptions(
                                                                q.options,
                                                              ).map(
                                                                (
                                                                  opt,
                                                                  optIdx,
                                                                ) => (
                                                                  <span
                                                                    // oxlint-disable-next-line react/no-array-index-key -- a question's options are a fixed list that is never reordered, so the position is the option's identity
                                                                    key={optIdx}
                                                                    className="rounded-lg border border-gray-200 p-1.5 text-[11px] text-gray-600 dark:border-white/10 dark:text-gray-400"
                                                                  >
                                                                    {optIdx + 1}
                                                                    . {opt}
                                                                  </span>
                                                                ),
                                                              )}
                                                            </div>
                                                          </div>
                                                        ),
                                                      )}
                                                    </div>
                                                  </div>
                                                ) : (
                                                  <p className="text-xs text-gray-400 italic">
                                                    No questions added to this
                                                    quiz yet.
                                                  </p>
                                                )}
                                              </div>
                                            ) : (
                                              <p className="text-xs text-gray-400 italic">
                                                No quiz attached to this lesson.
                                              </p>
                                            )}
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[32px] border border-gray-100 bg-white p-16 text-center dark:border-white/10 dark:bg-white/5">
              <BookOpen size={40} className="mx-auto mb-3 text-gray-300" />
              <p className="text-sm font-bold text-gray-500">
                Select a student
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
