import type { Tables } from '../types/database'

/**
 * The account columns a screen may load. Phone numbers are private: the
 * database gives them only to their owner (`my_phone()`) and the server, so
 * `select('*')` on users fails once migration 20261208140000 is applied.
 * Country is separate because older databases don't have the column yet.
 */
export const USER_COLUMNS =
  'id, email, full_name, username, role, avatar_url, theme, time_zone, assigned_course_id, assigned_tutor_id, badges, classes_per_week, classes_remaining, total_classes, created_at, is_active, meeting_provider, parent_id, personal_meet_link, skills, subscription_tier' as const

/** USER_COLUMNS plus country (migration 20261208130000). */
export const USER_COLUMNS_WITH_COUNTRY = `${USER_COLUMNS}, country` as const

/** An account as screens see it: no phone or push subscription. */
export type ListedUser = Omit<
  Tables<'users'>,
  'phone' | 'push_subscription' | 'country'
> & { country?: string | null }

/** Postgres: the column doesn't exist (its migration hasn't run). */
export const isMissingColumn = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '42703'
