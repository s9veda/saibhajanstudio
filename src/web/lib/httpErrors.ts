export function asRecord(
  value: unknown,
  errorMessage = 'The service returned an unexpected response.',
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error(errorMessage);
  }
  return value as Record<string, unknown>;
}

export function extractHttpErrorMessage(
  payload: unknown,
  fallback: string,
  preferErrorField = false,
): string {
  const body =
    typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const primary = preferErrorField ? body.error : body.message;
  const secondary = preferErrorField ? body.message : body.error;
  if (typeof primary === 'string') return primary;
  if (typeof secondary === 'string') return secondary;
  return fallback;
}
