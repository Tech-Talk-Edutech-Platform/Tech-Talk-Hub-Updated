import type {
  ConsentRequest,
  PublicPortfolio,
  PublicProfile,
  ShowcaseExtras,
} from '../features/showcase/types'
import type { Student360 } from '../features/student360/types'

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.1'
  }
  public: {
    Tables: {
      answers: {
        Row: {
          answer: string
          attempt_id: string
          file_path: string | null
          id: string
          marks_awarded: number | null
          rubric_scores: Json | null
          question_id: string
          updated_at: string
        }
        Insert: {
          answer?: string
          attempt_id: string
          file_path?: string | null
          id?: string
          marks_awarded?: number | null
          rubric_scores?: Json | null
          question_id: string
          updated_at?: string
        }
        Update: {
          answer?: string
          attempt_id?: string
          file_path?: string | null
          id?: string
          marks_awarded?: number | null
          rubric_scores?: Json | null
          question_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'answers_attempt_id_fkey'
            columns: ['attempt_id']
            isOneToOne: false
            referencedRelation: 'attempts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'answers_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'questions'
            referencedColumns: ['id']
          },
        ]
      }
      attempts: {
        Row: {
          auto_score: number | null
          end_time: string | null
          exam_id: string
          feedback: string | null
          id: string
          marked_at: string | null
          marked_by: string | null
          score: number | null
          start_time: string
          student_id: string
        }
        Insert: {
          auto_score?: number | null
          end_time?: string | null
          exam_id: string
          feedback?: string | null
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          score?: number | null
          start_time?: string
          student_id: string
        }
        Update: {
          auto_score?: number | null
          end_time?: string | null
          exam_id?: string
          feedback?: string | null
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          score?: number | null
          start_time?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'attempts_exam_id_fkey'
            columns: ['exam_id']
            isOneToOne: false
            referencedRelation: 'exams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'attempts_marked_by_fkey'
            columns: ['marked_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'attempts_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      blog_posts: {
        Row: {
          author_id: string | null
          category: string | null
          content: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          published_at: string | null
          slug: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          author_id?: string | null
          category?: string | null
          content: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          slug: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          category?: string | null
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          slug?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          availability_series_id: string | null
          booking_status: string
          class_id: string | null
          class_material_url: string | null
          class_type: Database['public']['Enums']['class_type'] | null
          created_at: string | null
          end_time: string
          ended_at: string | null
          id: string
          meet_link: string | null
          merged_class: boolean
          notes: string | null
          recording_url: string | null
          session_status: string
          start_time: string
          started_at: string | null
          title: string
          tutor_id: string | null
        }
        Insert: {
          availability_series_id?: string | null
          booking_status?: string
          class_id?: string | null
          class_material_url?: string | null
          class_type?: Database['public']['Enums']['class_type'] | null
          created_at?: string | null
          end_time: string
          ended_at?: string | null
          id?: string
          meet_link?: string | null
          merged_class?: boolean
          notes?: string | null
          recording_url?: string | null
          session_status?: string
          start_time: string
          started_at?: string | null
          title: string
          tutor_id?: string | null
        }
        Update: {
          availability_series_id?: string | null
          booking_status?: string
          class_id?: string | null
          class_material_url?: string | null
          class_type?: Database['public']['Enums']['class_type'] | null
          created_at?: string | null
          end_time?: string
          ended_at?: string | null
          id?: string
          meet_link?: string | null
          merged_class?: boolean
          notes?: string | null
          recording_url?: string | null
          session_status?: string
          start_time?: string
          started_at?: string | null
          title?: string
          tutor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'calendar_events_class_id_fkey'
            columns: ['class_id']
            isOneToOne: false
            referencedRelation: 'classes'
            referencedColumns: ['id']
          },
        ]
      }
      class_booking_requests: {
        Row: {
          calendar_event_id: string | null
          created_at: string
          id: string
          requested_end: string
          requested_start: string
          responded_at: string | null
          status: string
          student_id: string
          tutor_id: string
          tutor_response: string | null
        }
        Insert: {
          calendar_event_id?: string | null
          created_at?: string
          id?: string
          requested_end: string
          requested_start: string
          responded_at?: string | null
          status?: string
          student_id: string
          tutor_id: string
          tutor_response?: string | null
        }
        Update: {
          calendar_event_id?: string | null
          created_at?: string
          id?: string
          requested_end?: string
          requested_start?: string
          responded_at?: string | null
          status?: string
          student_id?: string
          tutor_id?: string
          tutor_response?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'class_booking_requests_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'calendar_events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_booking_requests_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'v_upcoming_student_classes'
            referencedColumns: ['event_id']
          },
          {
            foreignKeyName: 'class_booking_requests_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_booking_requests_tutor_id_fkey'
            columns: ['tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      class_recordings: {
        Row: {
          class_kind: string | null
          classroom_session_id: string | null
          created_at: string | null
          id: string
          recording_url: string
          student_id: string | null
          thumbnail_url: string | null
          title: string
          tutor_id: string | null
          visibility: string
        }
        Insert: {
          class_kind?: string | null
          classroom_session_id?: string | null
          created_at?: string | null
          id?: string
          recording_url: string
          student_id?: string | null
          thumbnail_url?: string | null
          title: string
          tutor_id?: string | null
          visibility?: string
        }
        Update: {
          class_kind?: string | null
          classroom_session_id?: string | null
          created_at?: string | null
          id?: string
          recording_url?: string
          student_id?: string | null
          thumbnail_url?: string | null
          title?: string
          tutor_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: 'class_recordings_classroom_session_id_fkey'
            columns: ['classroom_session_id']
            isOneToOne: false
            referencedRelation: 'classroom_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_recordings_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_recordings_tutor_id_fkey'
            columns: ['tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      class_resources: {
        Row: {
          created_at: string
          event_id: string
          file_url: string
          id: string
          resource_type: string
          title: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          event_id: string
          file_url: string
          id?: string
          resource_type: string
          title: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          event_id?: string
          file_url?: string
          id?: string
          resource_type?: string
          title?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: 'class_resources_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'calendar_events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_resources_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'v_upcoming_student_classes'
            referencedColumns: ['event_id']
          },
          {
            foreignKeyName: 'class_resources_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      classes: {
        Row: {
          class_material_url: string | null
          class_type: Database['public']['Enums']['class_type'] | null
          completed: boolean | null
          created_at: string | null
          duration_minutes: number | null
          ended_at: string | null
          id: string
          recording_url: string | null
          scheduled_at: string
          started_at: string | null
          status: string
          student_id: string | null
          tutor_id: string | null
        }
        Insert: {
          class_material_url?: string | null
          class_type?: Database['public']['Enums']['class_type'] | null
          completed?: boolean | null
          created_at?: string | null
          duration_minutes?: number | null
          ended_at?: string | null
          id?: string
          recording_url?: string | null
          scheduled_at: string
          started_at?: string | null
          status?: string
          student_id?: string | null
          tutor_id?: string | null
        }
        Update: {
          class_material_url?: string | null
          class_type?: Database['public']['Enums']['class_type'] | null
          completed?: boolean | null
          created_at?: string | null
          duration_minutes?: number | null
          ended_at?: string | null
          id?: string
          recording_url?: string | null
          scheduled_at?: string
          started_at?: string | null
          status?: string
          student_id?: string | null
          tutor_id?: string | null
        }
        Relationships: []
      }
      classroom_activities: {
        Row: {
          created_at: string
          id: string
          material_id: string
          outline: string
          position: number
          project_url: string | null
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          material_id: string
          outline?: string
          position?: number
          project_url?: string | null
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          material_id?: string
          outline?: string
          position?: number
          project_url?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_activities_material_id_fkey'
            columns: ['material_id']
            isOneToOne: false
            referencedRelation: 'classroom_materials'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_alerts: {
        Row: {
          alert_type: string
          created_at: string
          id: string
          message: string | null
          resolved_at: string | null
          resolved_by: string | null
          sent_by: string | null
          session_id: string
          topic: string | null
        }
        Insert: {
          alert_type: string
          created_at?: string
          id?: string
          message?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sent_by?: string | null
          session_id: string
          topic?: string | null
        }
        Update: {
          alert_type?: string
          created_at?: string
          id?: string
          message?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sent_by?: string | null
          session_id?: string
          topic?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_alerts_resolved_by_fkey'
            columns: ['resolved_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_alerts_sent_by_fkey'
            columns: ['sent_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_alerts_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'classroom_sessions'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_badge_awards: {
        Row: {
          awarded_by: string | null
          badge_id: string
          created_at: string
          id: string
          session_id: string
          session_student_id: string
          student_id: string | null
        }
        Insert: {
          awarded_by?: string | null
          badge_id: string
          created_at?: string
          id?: string
          session_id: string
          session_student_id: string
          student_id?: string | null
        }
        Update: {
          awarded_by?: string | null
          badge_id?: string
          created_at?: string
          id?: string
          session_id?: string
          session_student_id?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_badge_awards_awarded_by_fkey'
            columns: ['awarded_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_badge_awards_badge_id_fkey'
            columns: ['badge_id']
            isOneToOne: false
            referencedRelation: 'classroom_badges'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_badge_awards_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'classroom_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_badge_awards_session_student_id_fkey'
            columns: ['session_student_id']
            isOneToOne: false
            referencedRelation: 'classroom_session_students'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_badge_awards_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_badges: {
        Row: {
          created_at: string
          icon: string
          id: string
          is_active: boolean
          name: string
          ornament: string
          position: number
          slug: string
        }
        Insert: {
          created_at?: string
          icon: string
          id?: string
          is_active?: boolean
          name: string
          ornament?: string
          position?: number
          slug: string
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          ornament?: string
          position?: number
          slug?: string
        }
        Relationships: []
      }
      classroom_materials: {
        Row: {
          agenda: Json
          agenda_warning_body: string
          agenda_warning_title: string
          course_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          links: Json
          outcomes: string[]
          outline: string
          title: string
          updated_at: string
        }
        Insert: {
          agenda?: Json
          agenda_warning_body?: string
          agenda_warning_title?: string
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          links?: Json
          outcomes?: string[]
          outline?: string
          title: string
          updated_at?: string
        }
        Update: {
          agenda?: Json
          agenda_warning_body?: string
          agenda_warning_title?: string
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          links?: Json
          outcomes?: string[]
          outline?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_materials_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_materials_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_project_submissions: {
        Row: {
          activity_id: string | null
          activity_title: string
          created_at: string
          id: string
          note: string | null
          project_url: string
          session_id: string
          session_student_id: string
          student_id: string | null
          submitted_by: string | null
        }
        Insert: {
          activity_id?: string | null
          activity_title: string
          created_at?: string
          id?: string
          note?: string | null
          project_url: string
          session_id: string
          session_student_id: string
          student_id?: string | null
          submitted_by?: string | null
        }
        Update: {
          activity_id?: string | null
          activity_title?: string
          created_at?: string
          id?: string
          note?: string | null
          project_url?: string
          session_id?: string
          session_student_id?: string
          student_id?: string | null
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_project_submissions_activity_id_fkey'
            columns: ['activity_id']
            isOneToOne: false
            referencedRelation: 'classroom_activities'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_project_submissions_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'classroom_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_project_submissions_session_student_id_fkey'
            columns: ['session_student_id']
            isOneToOne: false
            referencedRelation: 'classroom_session_students'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_project_submissions_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_project_submissions_submitted_by_fkey'
            columns: ['submitted_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_session_students: {
        Row: {
          attended: boolean | null
          city: string | null
          country: string | null
          created_at: string
          display_name: string
          email: string | null
          grade: string | null
          id: string
          interests: string[]
          language: string | null
          lead_id: string | null
          phone: string | null
          position: number
          session_id: string
          source: string | null
          special_requirement: string | null
          student_code: string | null
          student_id: string | null
          time_zone: string
        }
        Insert: {
          attended?: boolean | null
          city?: string | null
          country?: string | null
          created_at?: string
          display_name: string
          email?: string | null
          grade?: string | null
          id?: string
          interests?: string[]
          language?: string | null
          lead_id?: string | null
          phone?: string | null
          position?: number
          session_id: string
          source?: string | null
          special_requirement?: string | null
          student_code?: string | null
          student_id?: string | null
          time_zone?: string
        }
        Update: {
          attended?: boolean | null
          city?: string | null
          country?: string | null
          created_at?: string
          display_name?: string
          email?: string | null
          grade?: string | null
          id?: string
          interests?: string[]
          language?: string | null
          lead_id?: string | null
          phone?: string | null
          position?: number
          session_id?: string
          source?: string | null
          special_requirement?: string | null
          student_code?: string | null
          student_id?: string | null
          time_zone?: string
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_session_students_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_session_students_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'classroom_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_session_students_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      classroom_sessions: {
        Row: {
          calendar_event_id: string | null
          class_type: Database['public']['Enums']['class_type']
          created_at: string
          created_by: string | null
          duration_minutes: number | null
          elapsed_seconds: number | null
          end_details: string | null
          end_reason: string | null
          ended_at: string | null
          id: string
          material_id: string | null
          page_title: string
          room_code: string
          scheduled_at: string | null
          started_at: string | null
          status: string
          title: string
          trial_booking_id: string | null
          tutor_id: string | null
          updated_at: string
        }
        Insert: {
          calendar_event_id?: string | null
          class_type?: Database['public']['Enums']['class_type']
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          elapsed_seconds?: number | null
          end_details?: string | null
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          material_id?: string | null
          page_title?: string
          room_code: string
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          title: string
          trial_booking_id?: string | null
          tutor_id?: string | null
          updated_at?: string
        }
        Update: {
          calendar_event_id?: string | null
          class_type?: Database['public']['Enums']['class_type']
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          elapsed_seconds?: number | null
          end_details?: string | null
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          material_id?: string | null
          page_title?: string
          room_code?: string
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          title?: string
          trial_booking_id?: string | null
          tutor_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'classroom_sessions_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'calendar_events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_sessions_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'v_upcoming_student_classes'
            referencedColumns: ['event_id']
          },
          {
            foreignKeyName: 'classroom_sessions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_sessions_material_id_fkey'
            columns: ['material_id']
            isOneToOne: false
            referencedRelation: 'classroom_materials'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_sessions_trial_booking_id_fkey'
            columns: ['trial_booking_id']
            isOneToOne: false
            referencedRelation: 'trial_bookings'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'classroom_sessions_tutor_id_fkey'
            columns: ['tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      course_lessons: {
        Row: {
          created_at: string | null
          id: string
          phase_id: string | null
          position: number | null
          title: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          phase_id?: string | null
          position?: number | null
          title: string
        }
        Update: {
          created_at?: string | null
          id?: string
          phase_id?: string | null
          position?: number | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: 'course_lessons_phase_id_fkey'
            columns: ['phase_id']
            isOneToOne: false
            referencedRelation: 'course_phases'
            referencedColumns: ['id']
          },
        ]
      }
      course_phases: {
        Row: {
          course_id: string | null
          created_at: string | null
          focus: string | null
          id: string
          phase_number: number | null
          title: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string | null
          focus?: string | null
          id?: string
          phase_number?: number | null
          title: string
        }
        Update: {
          course_id?: string | null
          created_at?: string | null
          focus?: string | null
          id?: string
          phase_number?: number | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: 'course_phases_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
        ]
      }
      courses: {
        Row: {
          created_at: string | null
          description: string | null
          duration_lessons: number | null
          id: string
          is_active: boolean | null
          notes_file_url: string | null
          notes_text: string | null
          thumbnail_url: string | null
          title: string
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          duration_lessons?: number | null
          id?: string
          is_active?: boolean | null
          notes_file_url?: string | null
          notes_text?: string | null
          thumbnail_url?: string | null
          title: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          duration_lessons?: number | null
          id?: string
          is_active?: boolean | null
          notes_file_url?: string | null
          notes_text?: string | null
          thumbnail_url?: string | null
          title?: string
        }
        Relationships: []
      }
      dashboard_receipt_deliveries: {
        Row: {
          first_attempt_at: string | null
          issued_by: string | null
          payload: Json
          receipt_id: string
          receipt_number: string
          sent_at: string | null
        }
        Insert: {
          first_attempt_at?: string | null
          issued_by?: string | null
          payload: Json
          receipt_id: string
          receipt_number: string
          sent_at?: string | null
        }
        Update: {
          first_attempt_at?: string | null
          issued_by?: string | null
          payload?: Json
          receipt_id?: string
          receipt_number?: string
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'dashboard_receipt_deliveries_issued_by_fkey'
            columns: ['issued_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'dashboard_receipt_deliveries_receipt_id_fkey'
            columns: ['receipt_id']
            isOneToOne: true
            referencedRelation: 'receipts'
            referencedColumns: ['id']
          },
        ]
      }
      dashboard_report_shares: {
        Row: {
          expires_at: string
          report_id: string
          share_token: string
        }
        Insert: {
          expires_at?: string
          report_id: string
          share_token?: string
        }
        Update: {
          expires_at?: string
          report_id?: string
          share_token?: string
        }
        Relationships: [
          {
            foreignKeyName: 'dashboard_report_shares_report_id_fkey'
            columns: ['report_id']
            isOneToOne: true
            referencedRelation: 'student_results'
            referencedColumns: ['id']
          },
        ]
      }
      event_attendance: {
        Row: {
          created_at: string | null
          event_id: string | null
          id: string
          student_id: string | null
        }
        Insert: {
          created_at?: string | null
          event_id?: string | null
          id?: string
          student_id?: string | null
        }
        Update: {
          created_at?: string | null
          event_id?: string | null
          id?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'event_attendance_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'calendar_events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'event_attendance_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'v_upcoming_student_classes'
            referencedColumns: ['event_id']
          },
        ]
      }
      exam_students: {
        Row: {
          assigned_at: string
          exam_id: string
          student_id: string
        }
        Insert: {
          assigned_at?: string
          exam_id: string
          student_id: string
        }
        Update: {
          assigned_at?: string
          exam_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'exam_students_exam_id_fkey'
            columns: ['exam_id']
            isOneToOne: false
            referencedRelation: 'exams'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'exam_students_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      exams: {
        Row: {
          closes_at: string | null
          course_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          duration_minutes: number
          id: string
          opens_at: string | null
          results_published: boolean
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          closes_at?: string | null
          course_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          duration_minutes: number
          id?: string
          opens_at?: string | null
          results_published?: boolean
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          course_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          id?: string
          opens_at?: string | null
          results_published?: boolean
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'exams_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'exams_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      grade_categories: {
        Row: {
          grades: string[]
          id: string
          label: string
          sort_order: number
        }
        Insert: {
          grades: string[]
          id: string
          label: string
          sort_order?: number
        }
        Update: {
          grades?: string[]
          id?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      leads: {
        Row: {
          assigned_tutor_id: string | null
          class_date: string | null
          class_time: string | null
          country: string | null
          created_at: string | null
          email: string | null
          follow_up_missed: boolean | null
          grade: string | null
          id: string
          last_contacted_at: string | null
          lead_source: string | null
          marketer_id: string | null
          next_follow_up_at: string | null
          notes: string | null
          parent_name: string | null
          personal_meet_link: string | null
          phone: string | null
          referal_code: string | null
          status: string | null
          student_name: string | null
          student_user_id: string | null
          time_zone: string | null
        }
        Insert: {
          assigned_tutor_id?: string | null
          class_date?: string | null
          class_time?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          follow_up_missed?: boolean | null
          grade?: string | null
          id?: string
          last_contacted_at?: string | null
          lead_source?: string | null
          marketer_id?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          parent_name?: string | null
          personal_meet_link?: string | null
          phone?: string | null
          referal_code?: string | null
          status?: string | null
          student_name?: string | null
          student_user_id?: string | null
          time_zone?: string | null
        }
        Update: {
          assigned_tutor_id?: string | null
          class_date?: string | null
          class_time?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          follow_up_missed?: boolean | null
          grade?: string | null
          id?: string
          last_contacted_at?: string | null
          lead_source?: string | null
          marketer_id?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          parent_name?: string | null
          personal_meet_link?: string | null
          phone?: string | null
          referal_code?: string | null
          status?: string | null
          student_name?: string | null
          student_user_id?: string | null
          time_zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'leads_marketer_id_fkey'
            columns: ['marketer_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'leads_student_user_id_fkey'
            columns: ['student_user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      mentor_grade_categories: {
        Row: {
          category_id: string
          mentor_id: string
        }
        Insert: {
          category_id: string
          mentor_id: string
        }
        Update: {
          category_id?: string
          mentor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'mentor_grade_categories_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'grade_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mentor_grade_categories_mentor_id_fkey'
            columns: ['mentor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      messages: {
        Row: {
          content: string
          created_at: string | null
          id: string
          is_read: boolean | null
          receiver_id: string | null
          sender_id: string | null
        }
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          receiver_id?: string | null
          sender_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          receiver_id?: string | null
          sender_id?: string | null
        }
        Relationships: []
      }
      notes: {
        Row: {
          content: string | null
          course_id: string | null
          created_at: string | null
          id: string
          lesson_id: string | null
          lesson_order: number | null
          thumbnail_url: string | null
          title: string
          video_url: string | null
        }
        Insert: {
          content?: string | null
          course_id?: string | null
          created_at?: string | null
          id?: string
          lesson_id?: string | null
          lesson_order?: number | null
          thumbnail_url?: string | null
          title: string
          video_url?: string | null
        }
        Update: {
          content?: string | null
          course_id?: string | null
          created_at?: string | null
          id?: string
          lesson_id?: string | null
          lesson_order?: number | null
          thumbnail_url?: string | null
          title?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'notes_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notes_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'course_lessons'
            referencedColumns: ['id']
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          id: string
          message: string
          read: boolean | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          message: string
          read?: boolean | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          message?: string
          read?: boolean | null
          user_id?: string | null
        }
        Relationships: []
      }
      portfolio_projects: {
        Row: {
          completed_on: string | null
          created_at: string
          description: string
          id: string
          image_path: string | null
          is_public: boolean
          link: string | null
          position: number
          published: Json | null
          published_at: string | null
          review_status: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          skills: string[]
          student_id: string
          submission_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          completed_on?: string | null
          created_at?: string
          description?: string
          id?: string
          image_path?: string | null
          is_public?: boolean
          link?: string | null
          position?: number
          published?: Json | null
          published_at?: string | null
          review_status?: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          skills?: string[]
          student_id: string
          submission_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          completed_on?: string | null
          created_at?: string
          description?: string
          id?: string
          image_path?: string | null
          is_public?: boolean
          link?: string | null
          position?: number
          published?: Json | null
          published_at?: string | null
          review_status?: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          skills?: string[]
          student_id?: string
          submission_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      pricing_plans: {
        Row: {
          classes_per_week: number
          created_at: string
          description: string | null
          display_order: number
          features: string[]
          id: string
          is_active: boolean
          is_popular: boolean
          monthly_kes: number
          monthly_usd: number
          name: string
          quarterly_discount: number
          quarterly_kes: number
          quarterly_usd: number
          session_duration_minutes: number
          slug: string
          updated_at: string
          yearly_discount: number
          yearly_kes: number
          yearly_usd: number
        }
        Insert: {
          classes_per_week: number
          created_at?: string
          description?: string | null
          display_order?: number
          features?: string[]
          id?: string
          is_active?: boolean
          is_popular?: boolean
          monthly_kes: number
          monthly_usd: number
          name: string
          quarterly_discount?: number
          quarterly_kes: number
          quarterly_usd: number
          session_duration_minutes?: number
          slug: string
          updated_at?: string
          yearly_discount?: number
          yearly_kes: number
          yearly_usd: number
        }
        Update: {
          classes_per_week?: number
          created_at?: string
          description?: string | null
          display_order?: number
          features?: string[]
          id?: string
          is_active?: boolean
          is_popular?: boolean
          monthly_kes?: number
          monthly_usd?: number
          name?: string
          quarterly_discount?: number
          quarterly_kes?: number
          quarterly_usd?: number
          session_duration_minutes?: number
          slug?: string
          updated_at?: string
          yearly_discount?: number
          yearly_kes?: number
          yearly_usd?: number
        }
        Relationships: []
      }
      program_courses: {
        Row: {
          course_id: string
          created_at: string | null
          display_order: number | null
          id: string
          program_id: string
        }
        Insert: {
          course_id: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          program_id: string
        }
        Update: {
          course_id?: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          program_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'program_courses_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'program_courses_program_id_fkey'
            columns: ['program_id']
            isOneToOne: false
            referencedRelation: 'programs'
            referencedColumns: ['id']
          },
        ]
      }
      programs: {
        Row: {
          age_range: string | null
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          is_active: boolean | null
          name: string
          slug: string
          updated_at: string | null
        }
        Insert: {
          age_range?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name: string
          slug: string
          updated_at?: string | null
        }
        Update: {
          age_range?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name?: string
          slug?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      questions: {
        Row: {
          correct_answer: string | null
          created_at: string | null
          exam_id: string
          id: string
          marks: number | null
          options: Json | null
          position: number
          rubric: Json | null
          question_text: string
          type: string | null
        }
        Insert: {
          correct_answer?: string | null
          created_at?: string | null
          exam_id: string
          id?: string
          marks?: number | null
          options?: Json | null
          position?: number
          rubric?: Json | null
          question_text: string
          type?: string | null
        }
        Update: {
          correct_answer?: string | null
          created_at?: string | null
          exam_id?: string
          id?: string
          marks?: number | null
          options?: Json | null
          position?: number
          rubric?: Json | null
          question_text?: string
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'questions_exam_id_fkey'
            columns: ['exam_id']
            isOneToOne: false
            referencedRelation: 'exams'
            referencedColumns: ['id']
          },
        ]
      }
      quiz_questions: {
        Row: {
          correct_option_index: number
          id: string
          options: Json
          position: number | null
          question_text: string
          quiz_id: string | null
        }
        Insert: {
          correct_option_index: number
          id?: string
          options: Json
          position?: number | null
          question_text: string
          quiz_id?: string | null
        }
        Update: {
          correct_option_index?: number
          id?: string
          options?: Json
          position?: number | null
          question_text?: string
          quiz_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'quiz_questions_quiz_id_fkey'
            columns: ['quiz_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id']
          },
        ]
      }
      quizzes: {
        Row: {
          course_id: string | null
          created_at: string | null
          id: string
          lesson_id: string | null
          passing_score: number | null
          title: string
          type: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string | null
          id?: string
          lesson_id?: string | null
          passing_score?: number | null
          title: string
          type: string
        }
        Update: {
          course_id?: string | null
          created_at?: string | null
          id?: string
          lesson_id?: string | null
          passing_score?: number | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quizzes_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quizzes_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: true
            referencedRelation: 'course_lessons'
            referencedColumns: ['id']
          },
        ]
      }
      receipts: {
        Row: {
          amount: number | null
          created_at: string | null
          customer_name: string | null
          discount: number | null
          id: string
          payment_method: string | null
          phone: string | null
          receipt_number: string | null
          total_paid: number | null
          transaction_code: string | null
        }
        Insert: {
          amount?: number | null
          created_at?: string | null
          customer_name?: string | null
          discount?: number | null
          id?: string
          payment_method?: string | null
          phone?: string | null
          receipt_number?: string | null
          total_paid?: number | null
          transaction_code?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string | null
          customer_name?: string | null
          discount?: number | null
          id?: string
          payment_method?: string | null
          phone?: string | null
          receipt_number?: string | null
          total_paid?: number | null
          transaction_code?: string | null
        }
        Relationships: []
      }
      sales: {
        Row: {
          amount_kes: number
          closed_at: string
          id: string
          marketer_id: string | null
          plan: string
          recorded_by: string | null
          student_name: string
          trial_booking_id: string | null
        }
        Insert: {
          amount_kes: number
          closed_at?: string
          id?: string
          marketer_id?: string | null
          plan: string
          recorded_by?: string | null
          student_name: string
          trial_booking_id?: string | null
        }
        Update: {
          amount_kes?: number
          closed_at?: string
          id?: string
          marketer_id?: string | null
          plan?: string
          recorded_by?: string | null
          student_name?: string
          trial_booking_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'sales_marketer_id_fkey'
            columns: ['marketer_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_recorded_by_fkey'
            columns: ['recorded_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_trial_booking_id_fkey'
            columns: ['trial_booking_id']
            isOneToOne: true
            referencedRelation: 'trial_bookings'
            referencedColumns: ['id']
          },
        ]
      }
      sales_targets: {
        Row: {
          marketer_id: string
          month: string
          target_sales: number
        }
        Insert: {
          marketer_id: string
          month: string
          target_sales: number
        }
        Update: {
          marketer_id?: string
          month?: string
          target_sales?: number
        }
        Relationships: [
          {
            foreignKeyName: 'sales_targets_marketer_id_fkey'
            columns: ['marketer_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      shop_order_items: {
        Row: {
          created_at: string | null
          id: string
          line_total: number
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          unit_price: number
        }
        Insert: {
          created_at?: string | null
          id?: string
          line_total: number
          order_id: string
          product_id?: string | null
          product_name: string
          quantity?: number
          unit_price: number
        }
        Update: {
          created_at?: string | null
          id?: string
          line_total?: number
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: 'shop_order_items_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'shop_orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shop_order_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'shop_products'
            referencedColumns: ['id']
          },
        ]
      }
      shop_orders: {
        Row: {
          county: string | null
          created_at: string | null
          currency: string
          customer_email: string | null
          customer_name: string
          customer_phone: string
          delivery_address: string | null
          delivery_fee: number
          id: string
          notes: string | null
          order_number: string
          order_status: string
          payment_provider: string | null
          payment_reference: string | null
          payment_status: string
          subtotal: number
          total_amount: number
          town: string | null
          updated_at: string | null
        }
        Insert: {
          county?: string | null
          created_at?: string | null
          currency?: string
          customer_email?: string | null
          customer_name: string
          customer_phone: string
          delivery_address?: string | null
          delivery_fee?: number
          id?: string
          notes?: string | null
          order_number: string
          order_status?: string
          payment_provider?: string | null
          payment_reference?: string | null
          payment_status?: string
          subtotal?: number
          total_amount?: number
          town?: string | null
          updated_at?: string | null
        }
        Update: {
          county?: string | null
          created_at?: string | null
          currency?: string
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          delivery_fee?: number
          id?: string
          notes?: string | null
          order_number?: string
          order_status?: string
          payment_provider?: string | null
          payment_reference?: string | null
          payment_status?: string
          subtotal?: number
          total_amount?: number
          town?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      shop_products: {
        Row: {
          badge: string | null
          category: string
          compare_at_price: number | null
          created_at: string | null
          currency: string
          description: string | null
          display_order: number | null
          gallery_urls: string[] | null
          id: string
          image_url: string | null
          is_active: boolean | null
          is_featured: boolean | null
          name: string
          price: number
          program: string | null
          short_description: string | null
          slug: string
          stock_quantity: number | null
          track_inventory: boolean | null
          updated_at: string | null
        }
        Insert: {
          badge?: string | null
          category: string
          compare_at_price?: number | null
          created_at?: string | null
          currency?: string
          description?: string | null
          display_order?: number | null
          gallery_urls?: string[] | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          name: string
          price: number
          program?: string | null
          short_description?: string | null
          slug: string
          stock_quantity?: number | null
          track_inventory?: boolean | null
          updated_at?: string | null
        }
        Update: {
          badge?: string | null
          category?: string
          compare_at_price?: number | null
          created_at?: string | null
          currency?: string
          description?: string | null
          display_order?: number | null
          gallery_urls?: string[] | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          name?: string
          price?: number
          program?: string | null
          short_description?: string | null
          slug?: string
          stock_quantity?: number | null
          track_inventory?: boolean | null
          updated_at?: string | null
        }
        Relationships: []
      }
      student_assignments: {
        Row: {
          category: string | null
          created_at: string | null
          description: string | null
          grade: string | null
          id: string
          instructions: string | null
          lesson_id: string | null
          status: string | null
          student_answer: string | null
          student_id: string
          submission_link: string | null
          submitted_at: string | null
          task_name: string
          tutor_feedback: string | null
          tutor_id: string
          updated_at: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          grade?: string | null
          id?: string
          instructions?: string | null
          lesson_id?: string | null
          status?: string | null
          student_answer?: string | null
          student_id: string
          submission_link?: string | null
          submitted_at?: string | null
          task_name: string
          tutor_feedback?: string | null
          tutor_id: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          grade?: string | null
          id?: string
          instructions?: string | null
          lesson_id?: string | null
          status?: string | null
          student_answer?: string | null
          student_id?: string
          submission_link?: string | null
          submitted_at?: string | null
          task_name?: string
          tutor_feedback?: string | null
          tutor_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'student_assignments_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'course_lessons'
            referencedColumns: ['id']
          },
        ]
      }
      student_enrollments: {
        Row: {
          completed_at: string | null
          course_id: string | null
          enrolled_at: string | null
          id: string
          status: string
          student_id: string | null
        }
        Insert: {
          completed_at?: string | null
          course_id?: string | null
          enrolled_at?: string | null
          id?: string
          status?: string
          student_id?: string | null
        }
        Update: {
          completed_at?: string | null
          course_id?: string | null
          enrolled_at?: string | null
          id?: string
          status?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'student_enrollments_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
        ]
      }
      student_history: {
        Row: {
          actor_id: string | null
          created_at: string
          id: number
          kind: 'tutor' | 'course' | 'account' | 'programme' | 'package'
          new_ref: string | null
          new_value: string | null
          old_ref: string | null
          old_value: string | null
          student_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: number
          kind: 'tutor' | 'course' | 'account' | 'programme' | 'package'
          new_ref?: string | null
          new_value?: string | null
          old_ref?: string | null
          old_value?: string | null
          student_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: number
          kind?: 'tutor' | 'course' | 'account' | 'programme' | 'package'
          new_ref?: string | null
          new_value?: string | null
          old_ref?: string | null
          old_value?: string | null
          student_id?: string
        }
        Relationships: []
      }
      student_lesson_progress: {
        Row: {
          completed_at: string | null
          id: string
          lesson_id: string | null
          status: string
          student_id: string | null
        }
        Insert: {
          completed_at?: string | null
          id?: string
          lesson_id?: string | null
          status?: string
          student_id?: string | null
        }
        Update: {
          completed_at?: string | null
          id?: string
          lesson_id?: string | null
          status?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'student_lesson_progress_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'course_lessons'
            referencedColumns: ['id']
          },
        ]
      }
      student_profiles: {
        Row: {
          bio: string
          consent_at: string | null
          consent_method: 'link' | 'staff' | null
          consent_name: string | null
          consent_note: string | null
          consent_relationship: string | null
          created_at: string
          display_name: string
          handle: string
          interests: string[]
          published: Json | null
          published_at: string | null
          review_status: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note: string | null
          reviewed_at: string | null
          show_avatar: boolean
          skills: string[]
          student_id: string
          updated_at: string
          wants_public: boolean
        }
        Insert: {
          bio?: string
          consent_at?: string | null
          consent_method?: 'link' | 'staff' | null
          consent_name?: string | null
          consent_note?: string | null
          consent_relationship?: string | null
          created_at?: string
          display_name: string
          handle: string
          interests?: string[]
          published?: Json | null
          published_at?: string | null
          review_status?: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note?: string | null
          reviewed_at?: string | null
          show_avatar?: boolean
          skills?: string[]
          student_id: string
          updated_at?: string
          wants_public?: boolean
        }
        Update: {
          bio?: string
          consent_at?: string | null
          consent_method?: 'link' | 'staff' | null
          consent_name?: string | null
          consent_note?: string | null
          consent_relationship?: string | null
          created_at?: string
          display_name?: string
          handle?: string
          interests?: string[]
          published?: Json | null
          published_at?: string | null
          review_status?: 'draft' | 'pending' | 'approved' | 'hidden'
          review_note?: string | null
          reviewed_at?: string | null
          show_avatar?: boolean
          skills?: string[]
          student_id?: string
          updated_at?: string
          wants_public?: boolean
        }
        Relationships: []
      }
      student_progress_reports: {
        Row: {
          can_do: string[]
          created_at: string
          id: string
          improvements: string | null
          is_baseline: boolean
          level: 'beginner' | 'developing' | 'confident' | 'advanced' | null
          shared_with_family: boolean
          skills: string[]
          strengths: string | null
          student_id: string
          summary: string
          tutor_id: string | null
          updated_at: string
        }
        Insert: {
          can_do?: string[]
          created_at?: string
          id?: string
          improvements?: string | null
          is_baseline?: boolean
          level?: 'beginner' | 'developing' | 'confident' | 'advanced' | null
          shared_with_family?: boolean
          skills?: string[]
          strengths?: string | null
          student_id: string
          summary: string
          tutor_id?: string | null
          updated_at?: string
        }
        Update: {
          can_do?: string[]
          created_at?: string
          id?: string
          improvements?: string | null
          is_baseline?: boolean
          level?: 'beginner' | 'developing' | 'confident' | 'advanced' | null
          shared_with_family?: boolean
          skills?: string[]
          strengths?: string | null
          student_id?: string
          summary?: string
          tutor_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_quiz_attempt_answers: {
        Row: {
          answers: Json
          attempt_id: string
          created_at: string
        }
        Insert: {
          answers?: Json
          attempt_id: string
          created_at?: string
        }
        Update: {
          answers?: Json
          attempt_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'student_quiz_attempt_answers_attempt_id_fkey'
            columns: ['attempt_id']
            isOneToOne: true
            referencedRelation: 'student_quiz_attempts'
            referencedColumns: ['id']
          },
        ]
      }
      student_quiz_attempts: {
        Row: {
          completed_at: string | null
          id: string
          passed: boolean
          quiz_id: string | null
          score: number
          student_id: string | null
        }
        Insert: {
          completed_at?: string | null
          id?: string
          passed: boolean
          quiz_id?: string | null
          score: number
          student_id?: string | null
        }
        Update: {
          completed_at?: string | null
          id?: string
          passed?: boolean
          quiz_id?: string | null
          score?: number
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'student_quiz_attempts_quiz_id_fkey'
            columns: ['quiz_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'student_quiz_attempts_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      student_results: {
        Row: {
          avatar_url: string | null
          course_name: string | null
          created_at: string
          creativity_score: number | null
          exam_date: string | null
          exam_title: string | null
          grade_level: string | null
          id: string
          is_passed: boolean | null
          overall_score: number | null
          performance_label: string | null
          practical_score: number | null
          problem_solving_score: number | null
          project_url: string | null
          slug: string | null
          student_id: string | null
          student_name: string
          theory_score: number | null
          tutor_feedback: string | null
          tutor_name: string | null
        }
        Insert: {
          avatar_url?: string | null
          course_name?: string | null
          created_at?: string
          creativity_score?: number | null
          exam_date?: string | null
          exam_title?: string | null
          grade_level?: string | null
          id?: string
          is_passed?: boolean | null
          overall_score?: number | null
          performance_label?: string | null
          practical_score?: number | null
          problem_solving_score?: number | null
          project_url?: string | null
          slug?: string | null
          student_id?: string | null
          student_name: string
          theory_score?: number | null
          tutor_feedback?: string | null
          tutor_name?: string | null
        }
        Update: {
          avatar_url?: string | null
          course_name?: string | null
          created_at?: string
          creativity_score?: number | null
          exam_date?: string | null
          exam_title?: string | null
          grade_level?: string | null
          id?: string
          is_passed?: boolean | null
          overall_score?: number | null
          performance_label?: string | null
          practical_score?: number | null
          problem_solving_score?: number | null
          project_url?: string | null
          slug?: string | null
          student_id?: string | null
          student_name?: string
          theory_score?: number | null
          tutor_feedback?: string | null
          tutor_name?: string | null
        }
        Relationships: []
      }
      testimonials: {
        Row: {
          created_at: string | null
          display_order: number | null
          feedback: string | null
          id: string
          is_featured: boolean | null
          is_published: boolean | null
          parent_name: string | null
          screenshot_url: string
          source: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          display_order?: number | null
          feedback?: string | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          parent_name?: string | null
          screenshot_url: string
          source?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          display_order?: number | null
          feedback?: string | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          parent_name?: string | null
          screenshot_url?: string
          source?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      trial_bookings: {
        Row: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          tutor_email_sent_at: string | null
          updated_at: string
          uses_classroom: boolean
        }
        Insert: {
          booked_by?: string | null
          calendar_event_id: string
          category_id: string
          created_at?: string
          family_time_zone?: string | null
          id?: string
          invite_email_attempts?: number
          invite_email_error?: string | null
          invite_email_sent_at?: string | null
          invite_email_status?: string
          lead_id?: string | null
          marketer_id?: string | null
          mentor_id: string
          notes?: string | null
          parent_email?: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id?: string | null
          removal_note?: string | null
          removal_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          source: string
          status?: string
          student_grade: string
          student_name: string
          tutor_email_sent_at?: string | null
          updated_at?: string
          uses_classroom?: boolean
        }
        Update: {
          booked_by?: string | null
          calendar_event_id?: string
          category_id?: string
          created_at?: string
          family_time_zone?: string | null
          id?: string
          invite_email_attempts?: number
          invite_email_error?: string | null
          invite_email_sent_at?: string | null
          invite_email_status?: string
          lead_id?: string | null
          marketer_id?: string | null
          mentor_id?: string
          notes?: string | null
          parent_email?: string | null
          parent_name?: string
          parent_phone?: string
          privyr_lead_id?: string | null
          removal_note?: string | null
          removal_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          source?: string
          status?: string
          student_grade?: string
          student_name?: string
          tutor_email_sent_at?: string | null
          updated_at?: string
          uses_classroom?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'trial_bookings_booked_by_fkey'
            columns: ['booked_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'calendar_events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_calendar_event_id_fkey'
            columns: ['calendar_event_id']
            isOneToOne: false
            referencedRelation: 'v_upcoming_student_classes'
            referencedColumns: ['event_id']
          },
          {
            foreignKeyName: 'trial_bookings_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'grade_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_marketer_id_fkey'
            columns: ['marketer_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_mentor_id_fkey'
            columns: ['mentor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trial_bookings_removed_by_fkey'
            columns: ['removed_by']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      tutor_training_lessons: {
        Row: {
          body: string
          created_at: string
          id: string
          links: Json
          materials: Json
          minutes: number
          module_id: string
          points: string[]
          position: number
          summary: string
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          links?: Json
          materials?: Json
          minutes?: number
          module_id: string
          points?: string[]
          position?: number
          summary?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          links?: Json
          materials?: Json
          minutes?: number
          module_id?: string
          points?: string[]
          position?: number
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tutor_training_lessons_module_id_fkey'
            columns: ['module_id']
            isOneToOne: false
            referencedRelation: 'tutor_training_modules'
            referencedColumns: ['id']
          },
        ]
      }
      tutor_training_modules: {
        Row: {
          created_at: string
          description: string
          id: string
          is_published: boolean
          position: number
          required: boolean
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          position?: number
          required?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          position?: number
          required?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      tutor_training_progress: {
        Row: {
          completed_at: string
          lesson_id: string
          tutor_id: string
        }
        Insert: {
          completed_at?: string
          lesson_id: string
          tutor_id: string
        }
        Update: {
          completed_at?: string
          lesson_id?: string
          tutor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tutor_training_progress_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'tutor_training_lessons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tutor_training_progress_tutor_id_fkey'
            columns: ['tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      user_notes_progress: {
        Row: {
          created_at: string | null
          id: string
          note_id: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          note_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          note_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'user_notes_progress_note_id_fkey'
            columns: ['note_id']
            isOneToOne: false
            referencedRelation: 'notes'
            referencedColumns: ['id']
          },
        ]
      }
      tutor_unavailability: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          note: string | null
          starts_at: string
          tutor_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          note?: string | null
          starts_at?: string
          tutor_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          note?: string | null
          starts_at?: string
          tutor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tutor_unavailability_tutor_id_fkey'
            columns: ['tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      users: {
        Row: {
          phone: string | null
          assigned_course_id: string | null
          assigned_tutor_id: string | null
          avatar_url: string | null
          badges: Json | null
          classes_per_week: number | null
          classes_remaining: number | null
          country: string | null
          created_at: string | null
          email: string
          full_name: string
          id: string
          is_active: boolean | null
          meeting_provider: string | null
          parent_id: string | null
          personal_meet_link: string | null
          push_subscription: Json | null
          role: Database['public']['Enums']['user_role'] | null
          skills: string[] | null
          subscription_tier: string | null
          theme: string | null
          time_zone: string | null
          total_classes: number | null
          username: string | null
        }
        Insert: {
          phone?: string | null
          assigned_course_id?: string | null
          assigned_tutor_id?: string | null
          avatar_url?: string | null
          badges?: Json | null
          classes_per_week?: number | null
          classes_remaining?: number | null
          country?: string | null
          created_at?: string | null
          email: string
          full_name: string
          id: string
          is_active?: boolean | null
          meeting_provider?: string | null
          parent_id?: string | null
          personal_meet_link?: string | null
          push_subscription?: Json | null
          role?: Database['public']['Enums']['user_role'] | null
          skills?: string[] | null
          subscription_tier?: string | null
          theme?: string | null
          time_zone?: string | null
          total_classes?: number | null
          username?: string | null
        }
        Update: {
          phone?: string | null
          assigned_course_id?: string | null
          assigned_tutor_id?: string | null
          avatar_url?: string | null
          badges?: Json | null
          classes_per_week?: number | null
          classes_remaining?: number | null
          country?: string | null
          created_at?: string | null
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean | null
          meeting_provider?: string | null
          parent_id?: string | null
          personal_meet_link?: string | null
          push_subscription?: Json | null
          role?: Database['public']['Enums']['user_role'] | null
          skills?: string[] | null
          subscription_tier?: string | null
          theme?: string | null
          time_zone?: string | null
          total_classes?: number | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'users_assigned_course_id_fkey'
            columns: ['assigned_course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'users_assigned_tutor_id_fkey'
            columns: ['assigned_tutor_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          job_id: string | null
          body: string
          created_at: string
          direction: string
          error: string | null
          id: string
          lead_id: string | null
          phone: string
          provider_message_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          template: string | null
          trial_booking_id: string | null
        }
        Insert: {
          job_id?: string | null
          body?: string
          created_at?: string
          direction: string
          error?: string | null
          id?: string
          lead_id?: string | null
          phone: string
          provider_message_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          template?: string | null
          trial_booking_id?: string | null
        }
        Update: {
          job_id?: string | null
          body?: string
          created_at?: string
          direction?: string
          error?: string | null
          id?: string
          lead_id?: string | null
          phone?: string
          provider_message_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          template?: string | null
          trial_booking_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'whatsapp_messages_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'whatsapp_messages_trial_booking_id_fkey'
            columns: ['trial_booking_id']
            isOneToOne: false
            referencedRelation: 'trial_bookings'
            referencedColumns: ['id']
          },
        ]
      }
      billing_settings: {
        Row: {
          auto_invoice_at_classes: number
          auto_invoice_enabled: boolean
          auto_send: boolean
          business_name: string
          currency: string
          default_classes_per_cycle: number
          default_due_days: number
          footer_note: string | null
          id: number
          invoice_prefix: string
          payment_instructions: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          auto_invoice_at_classes?: number
          auto_invoice_enabled?: boolean
          auto_send?: boolean
          business_name?: string
          currency?: string
          default_classes_per_cycle?: number
          default_due_days?: number
          footer_note?: string | null
          id?: number
          invoice_prefix?: string
          payment_instructions?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_invoice_at_classes?: number
          auto_invoice_enabled?: boolean
          auto_send?: boolean
          business_name?: string
          currency?: string
          default_classes_per_cycle?: number
          default_due_days?: number
          footer_note?: string | null
          id?: number
          invoice_prefix?: string
          payment_instructions?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      call_logs: {
        Row: {
          caller_id: string | null
          cost: string | null
          created_at: string
          duration_seconds: number | null
          follow_up_id: string | null
          from_phone: string | null
          id: string
          lead_id: string | null
          method: string
          notes: string | null
          outcome: string | null
          provider_session_id: string | null
          recording_url: string | null
          status: string
          to_phone: string
          trial_booking_id: string | null
          updated_at: string
        }
        Insert: {
          caller_id?: string | null
          cost?: string | null
          created_at?: string
          duration_seconds?: number | null
          follow_up_id?: string | null
          from_phone?: string | null
          id?: string
          lead_id?: string | null
          method?: string
          notes?: string | null
          outcome?: string | null
          provider_session_id?: string | null
          recording_url?: string | null
          status?: string
          to_phone: string
          trial_booking_id?: string | null
          updated_at?: string
        }
        Update: {
          caller_id?: string | null
          cost?: string | null
          created_at?: string
          duration_seconds?: number | null
          follow_up_id?: string | null
          from_phone?: string | null
          id?: string
          lead_id?: string | null
          method?: string
          notes?: string | null
          outcome?: string | null
          provider_session_id?: string | null
          recording_url?: string | null
          status?: string
          to_phone?: string
          trial_booking_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      class_change_log: {
        Row: {
          calendar_event_id: string | null
          change: string
          changed_at: string
          changed_by: string | null
          class_type: string | null
          classroom_session_id: string | null
          id: string
          new_end: string | null
          new_start: string | null
          old_end: string | null
          old_start: string | null
          previous_tutor_id: string | null
          reason: string | null
          student_name: string | null
          title: string | null
          trial_booking_id: string | null
          tutor_id: string | null
        }
        Insert: {
          calendar_event_id?: string | null
          change: string
          changed_at?: string
          changed_by?: string | null
          class_type?: string | null
          classroom_session_id?: string | null
          id?: string
          new_end?: string | null
          new_start?: string | null
          old_end?: string | null
          old_start?: string | null
          previous_tutor_id?: string | null
          reason?: string | null
          student_name?: string | null
          title?: string | null
          trial_booking_id?: string | null
          tutor_id?: string | null
        }
        Update: {
          calendar_event_id?: string | null
          change?: string
          changed_at?: string
          changed_by?: string | null
          class_type?: string | null
          classroom_session_id?: string | null
          id?: string
          new_end?: string | null
          new_start?: string | null
          old_end?: string | null
          old_start?: string | null
          previous_tutor_id?: string | null
          reason?: string | null
          student_name?: string | null
          title?: string | null
          trial_booking_id?: string | null
          tutor_id?: string | null
        }
        Relationships: []
      }
      contact_preferences: {
        Row: {
          marketing_opt_out: boolean
          note: string | null
          opted_out_at: string | null
          phone: string
          source: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          marketing_opt_out?: boolean
          note?: string | null
          opted_out_at?: string | null
          phone: string
          source?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          marketing_opt_out?: boolean
          note?: string | null
          opted_out_at?: string | null
          phone?: string
          source?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      follow_up_events: {
        Row: {
          actor_id: string | null
          created_at: string
          follow_up_id: string
          from_due: string | null
          id: string
          kind: string
          note: string | null
          to_due: string | null
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          follow_up_id: string
          from_due?: string | null
          id?: string
          kind: string
          note?: string | null
          to_due?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          follow_up_id?: string
          from_due?: string | null
          id?: string
          kind?: string
          note?: string | null
          to_due?: string | null
        }
        Relationships: []
      }
      follow_ups: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          due_at: string
          due_notified_at: string | null
          escalated_at: string | null
          id: string
          important: boolean
          invoice_id: string | null
          lead_id: string | null
          marketer_id: string | null
          outcome: string | null
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          reschedule_count: number
          source: string
          status: string
          student_name: string | null
          student_user_id: string | null
          title: string
          trial_booking_id: string | null
          tutor_id: string | null
          type: string
          updated_at: string
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          due_at: string
          due_notified_at?: string | null
          escalated_at?: string | null
          id?: string
          important?: boolean
          invoice_id?: string | null
          lead_id?: string | null
          marketer_id?: string | null
          outcome?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          reschedule_count?: number
          source?: string
          status?: string
          student_name?: string | null
          student_user_id?: string | null
          title: string
          trial_booking_id?: string | null
          tutor_id?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          due_at?: string
          due_notified_at?: string | null
          escalated_at?: string | null
          id?: string
          important?: boolean
          invoice_id?: string | null
          lead_id?: string | null
          marketer_id?: string | null
          outcome?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          reschedule_count?: number
          source?: string
          status?: string
          student_name?: string | null
          student_user_id?: string | null
          title?: string
          trial_booking_id?: string | null
          tutor_id?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      invoice_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          invoice_id: string
          kind: string
          note: string | null
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          invoice_id: string
          kind: string
          note?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string
          kind?: string
          note?: string | null
        }
        Relationships: []
      }
      invoice_items: {
        Row: {
          amount: number | null
          description: string
          id: string
          invoice_id: string
          position: number
          quantity: number
          unit_price: number
        }
        Insert: {
          amount?: number | null
          description: string
          id?: string
          invoice_id: string
          position?: number
          quantity?: number
          unit_price?: number
        }
        Update: {
          amount?: number | null
          description?: string
          id?: string
          invoice_id?: string
          position?: number
          quantity?: number
          unit_price?: number
        }
        Relationships: []
      }
      invoice_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          invoice_id: string
          method: string
          note: string | null
          paid_on: string
          recorded_by: string | null
          reference: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          invoice_id: string
          method?: string
          note?: string | null
          paid_on: string
          recorded_by?: string | null
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          invoice_id?: string
          method?: string
          note?: string | null
          paid_on?: string
          recorded_by?: string | null
          reference?: string | null
        }
        Relationships: []
      }
      invoices: {
        Row: {
          amount_paid: number
          classes_credited_at: string | null
          classes_included: number
          course_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          cycle_no: number | null
          discount: number
          due_date: string
          id: string
          invoice_number: string
          issue_date: string
          kind: string
          last_sent_at: string | null
          lead_id: string | null
          marketer_id: string | null
          notes: string | null
          paid_at: string | null
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          programme: string | null
          send_count: number
          sent_at: string | null
          source: string
          status: string
          student_id: string
          student_name: string
          subtotal: number
          total: number
          trigger_note: string | null
          updated_at: string
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          amount_paid?: number
          classes_credited_at?: string | null
          classes_included?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          cycle_no?: number | null
          discount?: number
          due_date: string
          id?: string
          invoice_number: string
          issue_date?: string
          kind?: string
          last_sent_at?: string | null
          lead_id?: string | null
          marketer_id?: string | null
          notes?: string | null
          paid_at?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          programme?: string | null
          send_count?: number
          sent_at?: string | null
          source?: string
          status?: string
          student_id: string
          student_name: string
          subtotal?: number
          total?: number
          trigger_note?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          amount_paid?: number
          classes_credited_at?: string | null
          classes_included?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          cycle_no?: number | null
          discount?: number
          due_date?: string
          id?: string
          invoice_number?: string
          issue_date?: string
          kind?: string
          last_sent_at?: string | null
          lead_id?: string | null
          marketer_id?: string | null
          notes?: string | null
          paid_at?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          programme?: string | null
          send_count?: number
          sent_at?: string | null
          source?: string
          status?: string
          student_id?: string
          student_name?: string
          subtotal?: number
          total?: number
          trigger_note?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: []
      }
      message_templates: {
        Row: {
          audience: string
          body: string
          category: string
          channel: string
          description: string | null
          enabled: boolean
          key: string
          name: string
          subject: string | null
          updated_at: string
          updated_by: string | null
          wa_language: string
          wa_params: string[]
          wa_template_name: string | null
        }
        Insert: {
          audience: string
          body: string
          category?: string
          channel: string
          description?: string | null
          enabled?: boolean
          key: string
          name: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
          wa_language?: string
          wa_params?: string[]
          wa_template_name?: string | null
        }
        Update: {
          audience?: string
          body?: string
          category?: string
          channel?: string
          description?: string | null
          enabled?: boolean
          key?: string
          name?: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
          wa_language?: string
          wa_params?: string[]
          wa_template_name?: string | null
        }
        Relationships: []
      }
      notification_jobs: {
        Row: {
          attempts: number
          body: string | null
          calendar_event_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          category: string
          channel: string
          condition: string | null
          created_at: string
          created_by: string | null
          dedupe_key: string
          delivered_at: string | null
          event: string
          failed_at: string | null
          follow_up_id: string | null
          id: string
          invoice_id: string | null
          last_error: string | null
          lead_id: string | null
          locked_at: string | null
          marketer_id: string | null
          max_attempts: number
          needs_manual: boolean
          next_attempt_at: string | null
          payload: Json
          provider: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipient_phone: string | null
          recipient_time_zone: string | null
          recipient_user_id: string | null
          respect_quiet_hours: boolean
          scheduled_for: string
          sent_at: string | null
          sent_via: string | null
          status: string
          student_user_id: string | null
          subject: string | null
          template_key: string | null
          trial_booking_id: string | null
          tutor_id: string | null
          updated_at: string
          whatsapp_message_id: string | null
        }
        Insert: {
          attempts?: number
          body?: string | null
          calendar_event_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          category?: string
          channel: string
          condition?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key: string
          delivered_at?: string | null
          event: string
          failed_at?: string | null
          follow_up_id?: string | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          lead_id?: string | null
          locked_at?: string | null
          marketer_id?: string | null
          max_attempts?: number
          needs_manual?: boolean
          next_attempt_at?: string | null
          payload?: Json
          provider?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recipient_time_zone?: string | null
          recipient_user_id?: string | null
          respect_quiet_hours?: boolean
          scheduled_for: string
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          student_user_id?: string | null
          subject?: string | null
          template_key?: string | null
          trial_booking_id?: string | null
          tutor_id?: string | null
          updated_at?: string
          whatsapp_message_id?: string | null
        }
        Update: {
          attempts?: number
          body?: string | null
          calendar_event_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          category?: string
          channel?: string
          condition?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string
          delivered_at?: string | null
          event?: string
          failed_at?: string | null
          follow_up_id?: string | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          lead_id?: string | null
          locked_at?: string | null
          marketer_id?: string | null
          max_attempts?: number
          needs_manual?: boolean
          next_attempt_at?: string | null
          payload?: Json
          provider?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recipient_time_zone?: string | null
          recipient_user_id?: string | null
          respect_quiet_hours?: boolean
          scheduled_for?: string
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          student_user_id?: string | null
          subject?: string | null
          template_key?: string | null
          trial_booking_id?: string | null
          tutor_id?: string | null
          updated_at?: string
          whatsapp_message_id?: string | null
        }
        Relationships: []
      }
      student_billing: {
        Row: {
          amount: number | null
          auto_invoice: boolean
          classes_per_cycle: number | null
          course_id: string | null
          currency: string | null
          due_days: number | null
          notes: string | null
          parent_email: string | null
          parent_name: string | null
          parent_phone: string | null
          programme: string | null
          student_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount?: number | null
          auto_invoice?: boolean
          classes_per_cycle?: number | null
          course_id?: string | null
          currency?: string | null
          due_days?: number | null
          notes?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          programme?: string | null
          student_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number | null
          auto_invoice?: boolean
          classes_per_cycle?: number | null
          course_id?: string | null
          currency?: string | null
          due_days?: number | null
          notes?: string | null
          parent_email?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          programme?: string | null
          student_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      v_upcoming_student_classes: {
        Row: {
          event_id: string | null
          meet_link: string | null
          start_time: string | null
          student_id: string | null
          title: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      billing_can_manage: {
        Args: never
        Returns: boolean
      }
      billing_settings_save: {
        Args: { p: Json }
        Returns: Database['public']['Tables']['billing_settings']['Row']
      }
      class_records: {
        Args: { p_from: string; p_to: string }
        Returns: {
          cancel_reason: string | null
          cancelled_at: string | null
          calendar_event_id: string | null
          class_type: string | null
          classroom_session_id: string | null
          end_time: string
          first_start: string | null
          outcome: string | null
          record_key: string
          reschedule_count: number
          room_code: string | null
          source: string
          start_time: string
          status: string
          student_name: string | null
          title: string | null
          trial_booking_id: string | null
          tutor_id: string | null
          tutor_name: string | null
        }[]
      }
      create_tutor_availability_series: {
        Args: { p_starts: string[]; p_tutor_id?: string }
        Returns: Json
      }
      delete_tutor_availability_series: {
        Args: { p_series_id: string; p_from?: string }
        Returns: number
      }
      follow_up_add_note: {
        Args: { p_id: string; p_note: string; p_kind?: string }
        Returns: Database['public']['Tables']['follow_up_events']['Row']
      }
      follow_up_reschedule: {
        Args: { p_id: string; p_due_at: string; p_note?: string }
        Returns: Database['public']['Tables']['follow_ups']['Row']
      }
      follow_up_save: {
        Args: { p_id: string | null; p_fields: Json }
        Returns: Database['public']['Tables']['follow_ups']['Row']
      }
      follow_up_set_status: {
        Args: {
          p_id: string
          p_status: string
          p_note?: string
          p_outcome?: string
        }
        Returns: Database['public']['Tables']['follow_ups']['Row']
      }
      invoice_add_note: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      invoice_create_next: {
        Args: { p_student_id: string }
        Returns: Database['public']['Tables']['invoices']['Row']
      }
      invoice_record_payment: {
        Args: {
          p_id: string
          p_amount: number
          p_paid_on: string
          p_method?: string
          p_reference?: string
          p_note?: string
          p_credit_classes?: boolean
        }
        Returns: Database['public']['Tables']['invoices']['Row']
      }
      invoice_save: {
        Args: { p_id: string | null; p: Json }
        Returns: Database['public']['Tables']['invoices']['Row']
      }
      invoice_send: {
        Args: { p_id: string }
        Returns: Database['public']['Tables']['invoices']['Row']
      }
      invoice_void: {
        Args: { p_id: string; p_reason: string }
        Returns: Database['public']['Tables']['invoices']['Row']
      }
      is_parent_of: { Args: { p_student_id: string }; Returns: boolean }
      log_call: {
        Args: {
          p_to_phone: string
          p_outcome?: string
          p_notes?: string
          p_follow_up_id?: string
          p_lead_id?: string
          p_duration_seconds?: number
        }
        Returns: Database['public']['Tables']['call_logs']['Row']
      }
      message_template_save: {
        Args: {
          p_key: string
          p_body: string
          p_subject?: string
          p_enabled?: boolean
          p_wa_template_name?: string
          p_wa_params?: string[]
        }
        Returns: Database['public']['Tables']['message_templates']['Row']
      }
      my_calendar_feed: { Args: { p_reset?: boolean }; Returns: string }
      notification_job_action: {
        Args: { p_id: string; p_action: string }
        Returns: Database['public']['Tables']['notification_jobs']['Row']
      }
      profile_consent_answer: {
        Args: {
          p_agree: boolean
          p_name?: string
          p_relationship?: string
          p_token: string
        }
        Returns: ConsentRequest | null
      }
      profile_consent_request: {
        Args: { p_token: string }
        Returns: ConsentRequest | null
      }
      profile_consent_token: {
        Args: { p_student_id: string }
        Returns: string | null
      }
      public_student_portfolio: {
        Args: { p_handle: string }
        Returns: PublicPortfolio | null
      }
      public_student_profile: {
        Args: { p_handle: string }
        Returns: PublicProfile | null
      }
      record_profile_consent: {
        Args: {
          p_agree: boolean
          p_name?: string
          p_note?: string
          p_relationship?: string
          p_student_id: string
        }
        Returns: undefined
      }
      set_contact_opt_out: {
        Args: { p_phone: string; p_opt_out: boolean; p_note?: string }
        Returns: Database['public']['Tables']['contact_preferences']['Row']
      }
      showcase_extras: {
        Args: { p_student_id: string }
        Returns: ShowcaseExtras
      }
      showcase_parent_contact: {
        Args: { p_student_id: string }
        Returns: {
          email: string | null
          name: string | null
          phone: string | null
          source: string
        }[]
      }
      showcase_review: {
        Args: {
          p_action: 'approve' | 'hide'
          p_id: string
          p_kind: 'profile' | 'project'
          p_note?: string
        }
        Returns: undefined
      }
      student_360: {
        Args: { p_student_id: string }
        Returns: Student360 | null
      }
      student_xp: {
        Args: { p_student_id: string }
        Returns: { source: string; items: number; xp: number }[]
      }
      my_phone: {
        Args: never
        Returns: string
      }
      set_my_phone: {
        Args: { p_phone: string }
        Returns: undefined
      }
      student_billing_save: {
        Args: { p_student_id: string; p: Json }
        Returns: Database['public']['Tables']['student_billing']['Row']
      }
      assign_dashboard_trial: { Args: { p_lead: string }; Returns: string }
      book_trial: {
        Args: {
          p_category: string
          p_lead_id: string
          p_notes?: string
          p_slot_id: string
          p_student_grade: string
          p_student_name: string
        }
        Returns: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          updated_at: string
          uses_classroom: boolean
        }
        SetofOptions: {
          from: '*'
          to: 'trial_bookings'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      book_trial_at: {
        Args: {
          p_category: string
          p_lead_id: string
          p_mentor_id: string
          p_notes?: string
          p_start: string
          p_student_grade: string
          p_student_name: string
          p_time_zone: string
        }
        Returns: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          updated_at: string
          uses_classroom: boolean
        }
        SetofOptions: {
          from: '*'
          to: 'trial_bookings'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      calendar_event_delete_blocker: {
        Args: { p_event_id: string }
        Returns: string
      }
      calendar_event_student_reason: {
        Args: { p_event_id: string }
        Returns: string
      }
      classroom_alert_audience: { Args: never; Returns: string[] }
      classroom_alert_inbox: {
        Args: { p_include_resolved?: boolean; p_limit?: number }
        Returns: {
          alert_type: string
          class_type: string
          created_at: string
          id: string
          message: string
          parent_email: string
          parent_name: string
          parent_phone: string
          resolved_at: string
          resolved_by_name: string
          room_code: string
          scheduled_at: string
          sender_email: string
          sender_name: string
          session_id: string
          session_status: string
          session_title: string
          students: string
          topic: string
          tutor_email: string
          tutor_name: string
        }[]
      }
      classroom_badge_entry: { Args: { p_award_id: string }; Returns: Json }
      classroom_can_read_recording: {
        Args: { p_path: string }
        Returns: boolean
      }
      classroom_can_teach: { Args: { p_session_id: string }; Returns: boolean }
      classroom_is_admin: { Args: never; Returns: boolean }
      classroom_is_enrolled: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      classroom_is_my_student: {
        Args: { p_student_id: string }
        Returns: boolean
      }
      classroom_is_staff: { Args: never; Returns: boolean }
      classroom_my_invites: {
        Args: never
        Returns: {
          attended: boolean
          duration_minutes: number
          invited_at: string
          room_code: string
          scheduled_at: string
          session_id: string
          started_at: string
          status: string
          title: string
          tutor_name: string
        }[]
      }
      classroom_new_room_code: { Args: never; Returns: string }
      classroom_public_info: {
        Args: { p_room_code: string }
        Returns: {
          duration_minutes: number
          scheduled_at: string
          started_at: string
          status: string
          title: string
        }[]
      }
      classroom_session_delete_blocker: {
        Args: { p_session_id: string }
        Returns: string
      }
      create_tutor_availability: {
        Args: { p_start: string }
        Returns: {
          booking_status: string
          class_id: string | null
          class_material_url: string | null
          class_type: Database['public']['Enums']['class_type'] | null
          created_at: string | null
          end_time: string
          ended_at: string | null
          id: string
          meet_link: string | null
          merged_class: boolean
          notes: string | null
          recording_url: string | null
          session_status: string
          start_time: string
          started_at: string | null
          title: string
          tutor_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'calendar_events'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dashboard_actor_active: { Args: never; Returns: boolean }
      dashboard_admin_metrics: {
        Args: {
          p_buckets: number
          p_end: string
          p_previous: string
          p_start: string
        }
        Returns: Json
      }
      dashboard_can_review_quiz_attempt: {
        Args: { p_attempt: string }
        Returns: boolean
      }
      dashboard_can_review_student: {
        Args: { p_student: string }
        Returns: boolean
      }
      dashboard_can_manage_report: {
        Args: { p_student: string }
        Returns: boolean
      }
      dashboard_lesson_quiz: { Args: { p_lesson: string }; Returns: Json }
      dashboard_quiz_result: { Args: { p_quiz: string }; Returns: Json }
      dashboard_quiz_retake_at: {
        Args: { p_completed: string }
        Returns: string
      }
      dashboard_sales_metrics: {
        Args: { p_chart_end: string; p_from: string; p_to: string }
        Returns: Json
      }
      dashboard_student_can_complete_lesson: {
        Args: { p_lesson: string }
        Returns: boolean
      }
      dashboard_student_has_course: {
        Args: { p_course: string }
        Returns: boolean
      }
      delete_calendar_event: { Args: { p_event_id: string }; Returns: string }
      delete_classroom_session: {
        Args: { p_session_id: string }
        Returns: undefined
      }
      exam_attempt_deadline: {
        Args: { p_closes: string; p_duration: number; p_start: string }
        Returns: string
      }
      exam_attempt_open_for_me: {
        Args: { p_attempt_id: string }
        Returns: boolean
      }
      exam_finish_attempt: {
        Args: { p_attempt_id: string }
        Returns: undefined
      }
      exam_is_for_me: { Args: { p_exam_id: string }; Returns: boolean }
      get_available_tutors: {
        Args: { desired_time: string }
        Returns: {
          full_name: string
          id: string
        }[]
      }
      is_marketer: { Args: never; Returns: boolean }
      is_my_recording: {
        Args: { p_classroom_session_id: string; p_tutor_id: string }
        Returns: boolean
      }
      is_student: { Args: never; Returns: boolean }
      known_time_zone: { Args: { p_zone: string }; Returns: string }
      mark_exam_attempt: {
        Args: {
          p_attempt_id: string
          p_feedback?: string
          p_marks: Json
          p_rubric?: Json
        }
        Returns: number
      }
      mark_notifications_read: {
        Args: { p_ids?: string[] }
        Returns: number
      }
      mark_whatsapp_sent: {
        Args: { p_message_id: string }
        Returns: {
          body: string
          created_at: string
          direction: string
          error: string | null
          id: string
          lead_id: string | null
          phone: string
          provider_message_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          template: string | null
          trial_booking_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'whatsapp_messages'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      my_exams: {
        Args: never
        Returns: {
          attempt_id: string
          closes_at: string
          course_title: string
          deadline: string
          description: string
          duration_minutes: number
          exam_id: string
          exam_status: string
          feedback: string
          marked: boolean
          opens_at: string
          question_count: number
          results_published: boolean
          score: number
          started_at: string
          submitted_at: string
          title: string
          total_marks: number
        }[]
      }
      notify_admins_booking_rejected: {
        Args: {
          p_reason?: string
          p_request_id: string
          p_student_id: string
          p_tutor_id: string
        }
        Returns: undefined
      }
      read_dashboard_report: { Args: { p_reference: string }; Returns: Json }
      record_sale: {
        Args: {
          p_amount_kes: number
          p_booking_id: string
          p_marketer_id?: string
          p_plan: string
        }
        Returns: {
          amount_kes: number
          closed_at: string
          id: string
          marketer_id: string | null
          plan: string
          recorded_by: string | null
          student_name: string
          trial_booking_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'sales'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_trial_booking: {
        Args: { p_booking_id: string; p_note?: string; p_reason: string }
        Returns: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          updated_at: string
          uses_classroom: boolean
        }
        SetofOptions: {
          from: '*'
          to: 'trial_bookings'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reserve_dashboard_receipt: {
        Args: { p_actor: string; p_payload: Json }
        Returns: {
          first_attempt_at: string | null
          issued_by: string | null
          payload: Json
          receipt_id: string
          receipt_number: string
          sent_at: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'dashboard_receipt_deliveries'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_classroom_alert: {
        Args: { p_alert_id: string; p_resolved?: boolean }
        Returns: undefined
      }
      respond_to_class_booking_request: {
        Args: { p_decision: string; p_request_id: string; p_response?: string }
        Returns: {
          calendar_event_id: string | null
          created_at: string
          id: string
          requested_end: string
          requested_start: string
          responded_at: string | null
          status: string
          student_id: string
          tutor_id: string
          tutor_response: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'class_booking_requests'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      restore_trial_booking: {
        Args: { p_booking_id: string }
        Returns: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          updated_at: string
          uses_classroom: boolean
        }
        SetofOptions: {
          from: '*'
          to: 'trial_bookings'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_dashboard_report_share: {
        Args: { p_report: string }
        Returns: undefined
      }
      sales_add_lead: {
        Args: {
          p_email?: string
          p_notes?: string
          p_parent_name: string
          p_phone: string
          p_source?: string
        }
        Returns: {
          assigned_tutor_id: string | null
          class_date: string | null
          class_time: string | null
          country: string | null
          created_at: string | null
          email: string | null
          follow_up_missed: boolean | null
          grade: string | null
          id: string
          last_contacted_at: string | null
          lead_source: string | null
          marketer_id: string | null
          next_follow_up_at: string | null
          notes: string | null
          parent_name: string | null
          personal_meet_link: string | null
          phone: string | null
          referal_code: string | null
          status: string | null
          student_name: string | null
          student_user_id: string | null
          time_zone: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'leads'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sales_can_work: { Args: { p_marketer_id: string }; Returns: boolean }
      sales_release_slot: {
        Args: {
          p_booking: Database['public']['Tables']['trial_bookings']['Row']
        }
        Returns: undefined
      }
      sales_rep_standing: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      sales_set_lead_status: {
        Args: { p_lead_id: string; p_status: string }
        Returns: {
          assigned_tutor_id: string | null
          class_date: string | null
          class_time: string | null
          country: string | null
          created_at: string | null
          email: string | null
          follow_up_missed: boolean | null
          grade: string | null
          id: string
          last_contacted_at: string | null
          lead_source: string | null
          marketer_id: string | null
          next_follow_up_at: string | null
          notes: string | null
          parent_name: string | null
          personal_meet_link: string | null
          phone: string | null
          referal_code: string | null
          status: string | null
          student_name: string | null
          student_user_id: string | null
          time_zone: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'leads'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sales_tutor_calendar: {
        Args: { p_from: string; p_to: string }
        Returns: {
          end_time: string
          event_id: string
          start_time: string
          title: string
          tutor_id: string
        }[]
      }
      save_exam_answer: {
        Args: {
          p_answer: string
          p_attempt_id: string
          p_file_path?: string
          p_question_id: string
        }
        Returns: undefined
      }
      set_my_time_zone: { Args: { p_zone: string }; Returns: undefined }
      set_my_username: { Args: { p_username: string }; Returns: string }
      set_trial_status: {
        Args: { p_booking_id: string; p_status: string }
        Returns: {
          booked_by: string | null
          calendar_event_id: string
          category_id: string
          created_at: string
          family_time_zone: string | null
          id: string
          invite_email_attempts: number
          invite_email_error: string | null
          invite_email_sent_at: string | null
          invite_email_status: string
          lead_id: string | null
          marketer_id: string | null
          mentor_id: string
          notes: string | null
          parent_email: string | null
          parent_name: string
          parent_phone: string
          privyr_lead_id: string | null
          removal_note: string | null
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          source: string
          status: string
          student_grade: string
          student_name: string
          updated_at: string
          uses_classroom: boolean
        }
        SetofOptions: {
          from: '*'
          to: 'trial_bookings'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_tutor_available: {
        Args: { p_id?: string; p_tutor?: string }
        Returns: number
      }
      set_tutor_unavailable: {
        Args: {
          p_ends_at?: string
          p_note?: string
          p_starts_at?: string
          p_tutor?: string
        }
        Returns: {
          booked: number
          id: string
        }[]
      }
      share_dashboard_report: { Args: { p_report: string }; Returns: string }
      start_exam: { Args: { p_exam_id: string }; Returns: Json }
      student_can_see_recording: {
        Args: {
          p_classroom_session_id: string
          p_student_id: string
          p_tutor_id: string
          p_visibility: string
        }
        Returns: boolean
      }
      submit_dashboard_quiz: {
        Args: { p_answers: Json; p_quiz: string }
        Returns: Json
      }
      submit_exam: { Args: { p_attempt_id: string }; Returns: undefined }
      trial_booking_sync_classroom: {
        Args: { p_booking_id: string }
        Returns: undefined
      }
      trial_clear_overlapping_slots: {
        Args: {
          p_end: string
          p_keep: string
          p_start: string
          p_tutor: string
        }
        Returns: undefined
      }
      trial_time_text: {
        Args: { p_at: string; p_zone: string }
        Returns: string
      }
      trial_times_for_tutor: {
        Args: { p_at: string; p_family_zone: string; p_tutor_zone: string }
        Returns: string
      }
      trial_tutor_availability: {
        Args: { p_minutes?: number; p_start: string }
        Returns: {
          busy: boolean
          mentor_id: string
          slot_id: string
          time_zone: string
          unavailable: boolean
          unavailable_note: string
          unavailable_until: string
        }[]
      }
      tutor_teaches_student: {
        Args: { p_student_id: string }
        Returns: boolean
      }
      update_my_profile: {
        Args: { p_avatar_url?: string; p_full_name?: string; p_theme?: string }
        Returns: Json
      }
    }
    Enums: {
      class_type: 'trial' | 'regular' | 'makeup'
      user_role:
        | 'owner'
        | 'operations_admin'
        | 'tech_admin'
        | 'student'
        | 'tutor'
        | 'non_user'
        | 'marketer'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      class_type: ['trial', 'regular', 'makeup'],
      user_role: [
        'owner',
        'operations_admin',
        'tech_admin',
        'student',
        'tutor',
        'non_user',
        'marketer',
      ],
    },
  },
} as const
