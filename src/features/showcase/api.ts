import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import type { Tables } from '../../types/database'

/**
 * Student Portfolio (their work) and Profile (who they are). Tables and rules:
 * supabase/migrations/20261209130000_portfolio_profile.sql.
 */

export const PICTURE_BUCKET = 'portfolio'
const MISSING_SCHEMA = new Set(['PGRST202', 'PGRST205', '42883', '42P01'])

/** The database update hasn't been applied yet. */
export class ShowcaseNotSetUpError extends Error {
  constructor() {
    super(
      'Portfolios and profiles need their database update (migration 20261209130000).',
    )
  }
}

function fail(error: { code?: string; message: string }): never {
  if (error.code && MISSING_SCHEMA.has(error.code))
    throw new ShowcaseNotSetUpError()
  throw new Error(error.message)
}

/** Every column students can read (the consent token is never readable). */
export const PROFILE_COLUMNS =
  'student_id, handle, display_name, bio, interests, skills, show_avatar, wants_public, consent_name, consent_relationship, consent_method, consent_note, consent_at, review_status, review_note, reviewed_at, published, published_at, created_at, updated_at' as const

export type StudentProfile = Pick<
  Tables<'student_profiles'>,
  | 'student_id'
  | 'handle'
  | 'display_name'
  | 'bio'
  | 'interests'
  | 'skills'
  | 'show_avatar'
  | 'wants_public'
  | 'consent_name'
  | 'consent_relationship'
  | 'consent_method'
  | 'consent_note'
  | 'consent_at'
  | 'review_status'
  | 'review_note'
  | 'reviewed_at'
  | 'published'
  | 'published_at'
  | 'created_at'
  | 'updated_at'
>

export type PortfolioProject = Tables<'portfolio_projects'>

/** The picture in an approved copy (published jsonb), if any. */
export function publishedImage(published: unknown): string | null {
  if (typeof published !== 'object' || published === null) return null
  const value = Object.entries(published).find(
    ([key]) => key === 'image_path',
  )?.[1]
  return typeof value === 'string' ? value : null
}

export const pictureUrl = (path: string | null | undefined) =>
  path
    ? supabase.storage.from(PICTURE_BUCKET).getPublicUrl(path).data.publicUrl
    : null

/** Whether the profile shows at /u/<handle> right now. */
export const isLive = (profile: StudentProfile | null | undefined) =>
  Boolean(
    profile?.wants_public &&
    profile.consent_at &&
    profile.published &&
    profile.review_status !== 'hidden',
  )

// Student: profile ---------------------------------------------------------------

export function useMyProfile(userId: string) {
  return useQuery({
    queryKey: ['my-profile', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('student_profiles')
        .select(PROFILE_COLUMNS)
        .eq('student_id', userId)
        .maybeSingle()
      if (error) fail(error)
      return data
    },
  })
}

export type ProfileDraft = {
  handle: string
  displayName: string
  bio: string
  interests: string[]
  skills: string[]
  showAvatar: boolean
  wantsPublic: boolean
}

export function useSaveProfile(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      draft,
      exists,
    }: {
      draft: ProfileDraft
      exists: boolean
    }) => {
      const row = {
        handle: draft.handle.trim().toLowerCase(),
        display_name: draft.displayName.trim(),
        bio: draft.bio.trim(),
        interests: draft.interests,
        skills: draft.skills,
        show_avatar: draft.showAvatar,
        wants_public: draft.wantsPublic,
      }
      const { error } = exists
        ? await supabase
            .from('student_profiles')
            .update(row)
            .eq('student_id', userId)
        : await supabase
            .from('student_profiles')
            .insert({ ...row, student_id: userId })
      if (error) {
        if (error.code === '23505')
          throw new Error('That link is taken. Try another one.')
        if (error.code === '23514')
          throw new Error(
            'Check the link: 3 to 30 lowercase letters, numbers or single dashes.',
          )
        fail(error)
      }
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ['my-profile', userId] }),
  })
}

export function useShowcaseExtras(studentId: string) {
  return useQuery({
    queryKey: ['showcase-extras', studentId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('showcase_extras', {
        p_student_id: studentId,
      })
      if (error) fail(error)
      return data
    },
  })
}

// Student: portfolio ---------------------------------------------------------------

export function useMyProjects(userId: string) {
  return useQuery({
    queryKey: ['my-projects', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('portfolio_projects')
        .select('*')
        .eq('student_id', userId)
        .order('position')
        .order('created_at', { ascending: false })
      if (error) fail(error)
      return data
    },
  })
}

/** Projects handed in during class, to add to the portfolio. */
export function useMyClassProjects(userId: string) {
  return useQuery({
    queryKey: ['my-class-projects', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('classroom_project_submissions')
        .select('id, activity_title, project_url, note, created_at')
        .eq('student_id', userId)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw new Error(error.message)
      return data
    },
  })
}

export type ProjectDraft = {
  title: string
  description: string
  imagePath: string | null
  link: string
  skills: string[]
  completedOn: string
  isPublic: boolean
  submissionId: string | null
}

export function useProjectActions(userId: string) {
  const client = useQueryClient()
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['my-projects', userId] })
  const save = useMutation({
    mutationFn: async ({
      id,
      draft,
    }: {
      id: string | null
      draft: ProjectDraft
    }) => {
      const row = {
        title: draft.title.trim(),
        description: draft.description.trim(),
        image_path: draft.imagePath,
        link: draft.link.trim() || null,
        skills: draft.skills,
        completed_on: draft.completedOn || null,
        is_public: draft.isPublic,
      }
      const { error } = id
        ? await supabase.from('portfolio_projects').update(row).eq('id', id)
        : await supabase.from('portfolio_projects').insert({
            ...row,
            student_id: userId,
            submission_id: draft.submissionId,
          })
      if (error) {
        if (error.code === '23514')
          throw new Error(
            'Check the link: it has to start with https:// and have no spaces.',
          )
        fail(error)
      }
    },
    onSuccess: refresh,
  })
  const setPublic = useMutation({
    mutationFn: async ({ id, isPublic }: { id: string; isPublic: boolean }) => {
      const { error } = await supabase
        .from('portfolio_projects')
        .update({ is_public: isPublic })
        .eq('id', id)
      if (error) fail(error)
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async (project: PortfolioProject) => {
      const { error } = await supabase
        .from('portfolio_projects')
        .delete()
        .eq('id', project.id)
      if (error) fail(error)
      // Its pictures go too: the current one and the last approved one.
      const paths = [
        ...new Set(
          [project.image_path, publishedImage(project.published)].filter(
            (path): path is string => Boolean(path),
          ),
        ),
      ]
      if (paths.length)
        await supabase.storage.from(PICTURE_BUCKET).remove(paths)
    },
    onSuccess: refresh,
  })
  return { save, setPublic, remove }
}

const PICTURE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024

/** Uploads a project picture; returns its path in the bucket. */
export async function uploadPicture(userId: string, file: File) {
  const extension = PICTURE_TYPES[file.type]
  if (!extension) throw new Error('Use a PNG, JPG, WebP or GIF picture.')
  if (file.size > MAX_PICTURE_BYTES)
    throw new Error('Pictures can be up to 5 MB.')
  const path = `${userId}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage
    .from(PICTURE_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  return path
}

// Public pages ------------------------------------------------------------------------

export function usePublicProfile(handle: string) {
  return useQuery({
    queryKey: ['public-profile', handle],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('public_student_profile', {
        p_handle: handle,
      })
      if (error) fail(error)
      return data
    },
    retry: false,
  })
}

export function usePublicPortfolio(handle: string) {
  return useQuery({
    queryKey: ['public-portfolio', handle],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('public_student_portfolio', {
        p_handle: handle,
      })
      if (error) fail(error)
      return data
    },
    retry: false,
  })
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function useConsentRequest(token: string) {
  return useQuery({
    queryKey: ['profile-consent', token],
    enabled: UUID_PATTERN.test(token),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('profile_consent_request', {
        p_token: token,
      })
      if (error) fail(error)
      return data
    },
    retry: false,
  })
}

export function useConsentAnswer(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (answer: {
      agree: boolean
      name?: string
      relationship?: string
    }) => {
      const { data, error } = await supabase.rpc('profile_consent_answer', {
        p_token: token,
        p_agree: answer.agree,
        p_name: answer.name,
        p_relationship: answer.relationship,
      })
      if (error) fail(error)
      return data
    },
    onSuccess: (data) => client.setQueryData(['profile-consent', token], data),
  })
}

// Admin review ---------------------------------------------------------------------------

export type QueueStudent = {
  full_name: string | null
  avatar_url: string | null
}

export function useShowcaseQueue() {
  return useQuery({
    queryKey: ['showcase-queue'],
    queryFn: async () => {
      const [profiles, projects] = await Promise.all([
        supabase
          .from('student_profiles')
          .select(PROFILE_COLUMNS)
          .order('updated_at', { ascending: false })
          .limit(500),
        supabase
          .from('portfolio_projects')
          .select('*')
          .eq('is_public', true)
          .order('updated_at', { ascending: false })
          .limit(500),
      ])
      if (profiles.error) fail(profiles.error)
      if (projects.error) fail(projects.error)
      const ids = [
        ...new Set([
          ...profiles.data.map((row) => row.student_id),
          ...projects.data.map((row) => row.student_id),
        ]),
      ]
      const chunks: string[][] = []
      for (let index = 0; index < ids.length; index += 100)
        chunks.push(ids.slice(index, index + 100))
      const found = await Promise.all(
        chunks.map((chunk) =>
          supabase
            .from('users')
            .select('id, full_name, avatar_url')
            .in('id', chunk),
        ),
      )
      const people = new Map<string, QueueStudent>()
      for (const { data, error } of found) {
        if (error) throw new Error(error.message)
        for (const row of data) people.set(row.id, row)
      }
      const handles = new Map(
        profiles.data.map((row) => [row.student_id, row.handle]),
      )
      return {
        profiles: profiles.data,
        projects: projects.data,
        people,
        handles,
      }
    },
  })
}

export function useShowcaseAdmin() {
  const client = useQueryClient()
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['showcase-queue'] })
  const review = useMutation({
    mutationFn: async (input: {
      kind: 'profile' | 'project'
      id: string
      action: 'approve' | 'hide'
      note?: string
    }) => {
      const { error } = await supabase.rpc('showcase_review', {
        p_kind: input.kind,
        p_id: input.id,
        p_action: input.action,
        p_note: input.note,
      })
      if (error) fail(error)
    },
    onSuccess: refresh,
  })
  const recordConsent = useMutation({
    mutationFn: async (input: {
      studentId: string
      agree: boolean
      name?: string
      relationship?: string
      note?: string
    }) => {
      const { error } = await supabase.rpc('record_profile_consent', {
        p_student_id: input.studentId,
        p_agree: input.agree,
        p_name: input.name,
        p_relationship: input.relationship,
        p_note: input.note,
      })
      if (error) fail(error)
    },
    onSuccess: refresh,
  })
  const removeProject = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('portfolio_projects')
        .delete()
        .eq('id', id)
      if (error) fail(error)
    },
    onSuccess: refresh,
  })
  return { review, recordConsent, removeProject }
}

export async function consentLink(studentId: string) {
  const { data, error } = await supabase.rpc('profile_consent_token', {
    p_student_id: studentId,
  })
  if (error) fail(error)
  if (!data) throw new Error('This student hasn’t made a profile yet.')
  return `${window.location.origin}/consent/${data}`
}

export function useParentContact(studentId: string | null) {
  return useQuery({
    queryKey: ['showcase-parent', studentId],
    enabled: Boolean(studentId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('showcase_parent_contact', {
        p_student_id: studentId ?? '',
      })
      if (error) fail(error)
      return data
    },
  })
}

/** The student's own name and photo, for defaults and the preview. */
export function useMyAccount(userId: string) {
  return useQuery({
    queryKey: ['my-account-card', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('full_name, avatar_url')
        .eq('id', userId)
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data
    },
  })
}

/** Deletes uploaded pictures that ended up unused (best effort). */
export async function removePictures(paths: (string | null | undefined)[]) {
  const unique = [
    ...new Set(paths.filter((path): path is string => Boolean(path))),
  ]
  if (unique.length) await supabase.storage.from(PICTURE_BUCKET).remove(unique)
}
