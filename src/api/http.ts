export function json(status: number, data: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

export function createJsonResponse(data: unknown, status: number = 200, headers?: Record<string, string>): Response {
  return json(status, data, headers);
}

export function createErrorResponse(error: string, status: number = 400, headers?: Record<string, string>): Response {
  return json(status, { error }, headers);
}

export function corsHeaders(request: Request, _env?: unknown): Record<string, string> {
  const origin = request.headers.get('origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}
