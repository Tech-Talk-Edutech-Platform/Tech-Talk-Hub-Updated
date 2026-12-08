/**
 * What the portfolio and profile functions return
 * (supabase/migrations/20261209130000_portfolio_profile.sql).
 */

export type ProgressLevel = 'beginner' | 'developing' | 'confident' | 'advanced'

export type ReviewStatus = 'draft' | 'pending' | 'approved' | 'hidden'

/** Earned on the platform; nothing here is typed by the student. */
export type ShowcaseExtras = {
  level: ProgressLevel | null
  programme: string | null
  /** "2026-05" */
  member_since: string | null
  xp: number
  badges: { name: string; icon: string | null; count: number }[]
  certificates: {
    title: string | null
    course: string | null
    date: string | null
    label: string | null
  }[]
}

export type PublicProfile = ShowcaseExtras & {
  handle: string
  display_name: string
  bio: string
  interests: string[]
  skills: string[]
  avatar_url: string | null
  /** How many projects the portfolio shows. */
  projects: number
}

/** A project as approved: what the public portfolio shows. */
export type PublishedProject = {
  id: string
  title: string
  description: string
  image_path: string | null
  link: string | null
  skills: string[]
  completed_on: string | null
}

export type PublicPortfolio = {
  handle: string
  display_name: string
  avatar_url: string | null
  projects: PublishedProject[]
}

/** What a parent sees on the consent page. */
export type ConsentRequest = {
  display_name: string
  handle: string
  bio: string
  interests: string[]
  skills: string[]
  show_avatar: boolean
  wants_public: boolean
  public_projects: number
  consent_name: string | null
  consent_at: string | null
}
