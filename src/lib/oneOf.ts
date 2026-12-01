/** `value` if it's one of `options` (e.g. a <select>'s value), else `fallback`. */
export function oneOf<T extends string>(
  value: string | null | undefined,
  options: readonly T[],
  fallback: T,
): T {
  return options.find((option) => option === value) ?? fallback
}
