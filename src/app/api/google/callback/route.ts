import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createOAuthClient, upsertGoogleTokens } from '@/lib/google/googleClient';
import { startWatchChannel } from '@/lib/google/calendarService';
import { syncFromGoogle } from '@/lib/google/syncService';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  console.log('[Google OAuth] Callback hit');
  const url = new URL(request.url);
  const appBaseUrl = process.env.NEXTAUTH_URL ?? `${url.protocol}//${url.host}`;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const calendarUrl = new URL('/calendar', appBaseUrl);

  if (error) {
    calendarUrl.searchParams.set('google_error', error);
    return NextResponse.redirect(calendarUrl.toString());
  }
  if (!code || !state) {
    return NextResponse.json({ error: 'Missing code/state' }, { status: 400 });
  }

  const cookieStore = cookies();
  const expectedState = cookieStore.get('google_oauth_state')?.value;
  if (!expectedState || expectedState !== state) {
    return NextResponse.json({ error: 'Invalid OAuth state' }, { status: 400 });
  }

  try {
    const oauth2 = createOAuthClient();
    const tokenResponse = await oauth2.getToken(code);
    const token = tokenResponse.tokens;

    if (!token.access_token) {
      return NextResponse.json({ error: 'Google token exchange failed' }, { status: 400 });
    }
    console.log('[Google OAuth] Tokens received');

    await upsertGoogleTokens({
      accessToken: token.access_token,
      refreshToken: token.refresh_token ?? null,
      expiryDate: token.expiry_date ?? null,
    });
    console.log('[Google OAuth] Tokens saved');

    try {
      await startWatchChannel();
    } catch (e) {
      console.error('startWatchChannel failed (non-fatal)', e);
    }

    let syncSummary = null;
    try {
      syncSummary = await syncFromGoogle();
    } catch (e) {
      console.error('Initial syncFromGoogle failed (non-fatal)', e);
    }

    calendarUrl.searchParams.set('google_connected', '1');
    if (syncSummary) {
      calendarUrl.searchParams.set('sync_run', '1');
      calendarUrl.searchParams.set('processed', String(syncSummary.processedEvents));
      calendarUrl.searchParams.set('imported', String(syncSummary.importedTasks));
      calendarUrl.searchParams.set('updated', String(syncSummary.updatedTasks));
      calendarUrl.searchParams.set('deleted', String(syncSummary.deletedTasks));
      calendarUrl.searchParams.set('skipped', String(syncSummary.skippedTasks));
      calendarUrl.searchParams.set('errors', String(syncSummary.errors));
    }

    const res = NextResponse.redirect(calendarUrl.toString());
    res.cookies.set('google_oauth_state', '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return res;
  } catch (e) {
    console.error('Google callback failed', e);
    calendarUrl.searchParams.set('google_connected', '0');
    calendarUrl.searchParams.set('google_error', 'callback_failed');
    return NextResponse.redirect(calendarUrl.toString());
  }
}
