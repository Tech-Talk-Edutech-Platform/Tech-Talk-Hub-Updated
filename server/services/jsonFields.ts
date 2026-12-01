/**
 * Reading fields out of JSON from other services without trusting its shape.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `value.a.b.c`, or undefined as soon as a step isn't an object. Array steps take an index. */
export function pathOf(value: unknown, ...path: (string | number)[]): unknown {
  let current = value
  for (const step of path) {
    if (typeof step === 'number') {
      if (!Array.isArray(current)) return undefined
      current = current[step]
    } else {
      if (!isRecord(current)) return undefined
      current = current[step]
    }
  }
  return current
}

export const textAt = (
  value: unknown,
  ...path: (string | number)[]
): string | null => {
  const found = pathOf(value, ...path)
  return typeof found === 'string' && found ? found : null
}

export const numberAt = (
  value: unknown,
  ...path: (string | number)[]
): number | null => {
  const found = pathOf(value, ...path)
  return typeof found === 'number' && Number.isFinite(found) ? found : null
}
