import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import type { ReportDraft } from './model'

/** The database update hasn't been applied (20261209120000–140000). */
export class NotSetUpError extends Error {}
const MISSING_SCHEMA = new Set(['PGRST202', 'PGRST205', '42883', '42P01'])

export function useStudent360(studentId: string) {
  return useQuery({
    queryKey: ['student-360', studentId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('student_360', {
        p_student_id: studentId,
      })
      if (error) {
        if (MISSING_SCHEMA.has(error.code)) {
          throw new NotSetUpError(
            'Student 360 needs its database update before it can open.',
          )
        }
        throw new Error(error.message)
      }
      return data
    },
  })
}

export function useReportActions(studentId: string) {
  const client = useQueryClient()
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['student-360', studentId] })
  const save = useMutation({
    mutationFn: async ({
      id,
      draft,
    }: {
      id: string | null
      draft: ReportDraft
    }) => {
      const row = {
        level: draft.level,
        summary: draft.summary.trim(),
        can_do: draft.canDo,
        skills: draft.skills,
        strengths: draft.strengths.trim() || null,
        improvements: draft.improvements.trim() || null,
        is_baseline: draft.isBaseline,
        shared_with_family: draft.sharedWithFamily,
      }
      const { error } = id
        ? await supabase
            .from('student_progress_reports')
            .update(row)
            .eq('id', id)
        : await supabase
            .from('student_progress_reports')
            .insert({ ...row, student_id: studentId })
      if (error) throw new Error(error.message)
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('student_progress_reports')
        .delete()
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: refresh,
  })
  return { save, remove }
}
