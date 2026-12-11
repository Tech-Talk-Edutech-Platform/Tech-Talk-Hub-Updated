import type { SelectHTMLAttributes } from 'react'

import {
  isAudienceChoice,
  type AudienceChoice,
  type PersonOption,
} from './recordingsApi'

type AudienceSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'onChange' | 'children'
> & {
  /** Empty until someone chooses: nothing is shared by default. */
  value: AudienceChoice | ''
  onChange: (choice: AudienceChoice) => void
  students: PersonOption[]
  /** Offer "Students in this class" (recordings made in the classroom). */
  fromClass?: boolean
  /** "All my students", or the tutor's name when an admin is choosing. */
  allLabel: string
  /** No tutor yet, so there are no "tutor's students" to share with. */
  allDisabled?: boolean
}

/** The "Who can watch" picker for a recording. */
export function AudienceSelect({
  value,
  onChange,
  students,
  fromClass = false,
  allLabel,
  allDisabled = false,
  ...props
}: AudienceSelectProps) {
  return (
    <select
      {...props}
      value={value}
      onChange={(event) => {
        if (isAudienceChoice(event.target.value)) onChange(event.target.value)
      }}
    >
      {value === '' && (
        <option value="" disabled>
          Choose who can watch…
        </option>
      )}
      {students.length > 0 && (
        <optgroup label="One student">
          {students.map((student) => (
            <option key={student.id} value={`student:${student.id}`}>
              Only {student.full_name}
            </option>
          ))}
        </optgroup>
      )}
      {fromClass && <option value="class">Students in this class</option>}
      <option value="all" disabled={allDisabled}>
        {allLabel}
      </option>
      <option value="hidden">No students (staff only)</option>
    </select>
  )
}
