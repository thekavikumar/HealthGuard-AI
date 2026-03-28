import { NextRequest, NextResponse } from 'next/server';
import { getAccessToken } from '@/lib/auth0';

const API_BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function handler(req: NextRequest, { params }: { params: { path: string[] } }) {
  let token: string;
  try {
    token = await getAccessToken();
  } catch {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const path = params.path.join('/');
  const url = `${API_BASE}/api/${path}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };

  const body = req.method !== 'GET' && req.method !== 'HEAD'
    ? await req.text()
    : undefined;

  const res = await fetch(url, {
    method: req.method,
    headers,
    body,
  });

  // SSE passthrough — stream the response body directly
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('text/event-stream') && res.body) {
    return new Response(res.body, {
      status: res.status,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  }

  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
}

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const PUT = handler;
export const PATCH = handler;
