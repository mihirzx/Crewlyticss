import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createOAuthClient } from '@/lib/google/googleClient';
import { GOOGLE_SCOPE } from '@/lib/google/calendarService';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  let oauth2;
  try {
    oauth2 = createOAuthClient();
  } catch (e) {
    console.error('[Google OAuth] Auth init failed', e);
    return NextResponse.json(
      { error: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET.' },
      { status: 503 }
    );
  }

  const state = randomBytes(24).toString('hex');
  const url = new URL(request.url);
  const forceSelect = url.searchParams.get('force_select') === '1';
  const authUrl = oauth2.generateAuthUrl({
    access_type: 'offline',
    prompt: forceSelect ? 'consent select_account' : 'consent',
    scope: [GOOGLE_SCOPE],
    state,
  });

  const res = NextResponse.redirect(authUrl);
  res.cookies.set('google_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 10,
  });
  return res;
}
