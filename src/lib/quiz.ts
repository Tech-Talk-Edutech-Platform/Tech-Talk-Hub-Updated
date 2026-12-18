import type { Json } from '../types/database'

/**
 * A quiz question's answer choices. `quiz_questions.options` is stored as JSON;
 * anything that isn't a list of strings or numbers reads as no options.
 */
export function quizOptions(options: unknown): string[] {
  if (!Array.isArray(options)) return []

  return options.map((option) =>
    typeof option === 'string' || typeof option === 'number'
      ? String(option)
      : '',
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionIndex(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null
}

/** A question as students get it: no correct answer. */
export interface StudentQuizQuestion {
  id: string
  question_text: string
  options: string[]
}

export interface StudentLessonQuiz {
  id: string
  passing_score: number | null
  quiz_questions: StudentQuizQuestion[]
}

/** The student's latest attempt at a quiz, as the quiz functions report it. */
export interface QuizResult {
  score: number
  passed: boolean
  attemptsCount: number
  /** When a failed quiz opens again (ISO time); null once passed. */
  nextRetakeAt: string | null
}

/** Reads `dashboard_quiz_result` (also what `submit_dashboard_quiz` returns). */
export function parseQuizResult(value: unknown): QuizResult | null {
  if (!isRecord(value) || typeof value.score !== 'number') return null
  return {
    score: value.score,
    passed: value.passed === true,
    attemptsCount:
      typeof value.attemptsCount === 'number' ? value.attemptsCount : 1,
    nextRetakeAt:
      typeof value.nextRetakeAt === 'string' ? value.nextRetakeAt : null,
  }
}

/** Reads `dashboard_lesson_quiz`: the lesson's quiz (if any) and the latest result. */
export function parseLessonQuiz(value: Json): {
  quiz: StudentLessonQuiz | null
  result: QuizResult | null
} {
  if (!isRecord(value)) return { quiz: null, result: null }
  const raw = value.quiz
  const quiz: StudentLessonQuiz | null =
    isRecord(raw) && typeof raw.id === 'string'
      ? {
          id: raw.id,
          passing_score:
            typeof raw.passing_score === 'number' ? raw.passing_score : null,
          quiz_questions: (Array.isArray(raw.quiz_questions)
            ? raw.quiz_questions
            : []
          ).flatMap((question: unknown) =>
            isRecord(question) && typeof question.id === 'string'
              ? [
                  {
                    id: question.id,
                    question_text:
                      typeof question.question_text === 'string'
                        ? question.question_text
                        : '',
                    options: quizOptions(question.options),
                  },
                ]
              : [],
          ),
        }
      : null
  return { quiz, result: parseQuizResult(value.result) }
}

/** One question of a submitted attempt, as the student saw and answered it. */
export interface QuizAnswerReview {
  questionId: string
  questionText: string
  options: string[]
  /** The option the student picked; null when they left it blank. */
  chosenIndex: number | null
  correctIndex: number | null
}

/** Reads `student_quiz_attempt_answers.answers`. */
export function parseQuizAnswers(value: Json): QuizAnswerReview[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    isRecord(item)
      ? [
          {
            questionId:
              typeof item.question_id === 'string' ? item.question_id : '',
            questionText:
              typeof item.question_text === 'string' ? item.question_text : '',
            options: quizOptions(item.options),
            chosenIndex: optionIndex(item.chosen_index),
            correctIndex: optionIndex(item.correct_index),
          },
        ]
      : [],
  )
}
