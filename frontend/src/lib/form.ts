export type FieldErrors = Record<string, string>;

export function required(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

export function validateFields(rules: Record<string, [unknown, string][]>): FieldErrors {
  const errors: FieldErrors = {};
  for (const [field, checks] of Object.entries(rules)) {
    for (const [value, message] of checks) {
      if (!required(value)) { errors[field] = message; break; }
    }
  }
  return errors;
}

export function firstError(errors: FieldErrors): string | null {
  const vals = Object.values(errors);
  return vals.length ? vals[0] : null;
}
