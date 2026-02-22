import { google } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import { prisma } from '@/lib/prisma';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export function getGoogleRedirectUri(): string {
  return (
    process.env.GOOGLE_REDIRECT_URI ??
    `${requiredEnv('NEXTAUTH_URL')}/api/google/callback`
  );
}

export function createOAuthClient(): OAuth2Client {
  return new google.auth.OAuth2(
    requiredEnv('GOOGLE_CLIENT_ID'),
    requiredEnv('GOOGLE_CLIENT_SECRET'),
    getGoogleRedirectUri()
  );
}

export async function getGoogleIntegration() {
  return prisma.googleIntegration.findFirst({
    orderBy: { createdAt: 'asc' },
  });
}

export async function getGoogleCalendarClient() {
  const integration = await getGoogleIntegration();
  if (!integration) return null;

  const oauth2 = createOAuthClient();
  oauth2.setCredentials({
    access_token: integration.accessToken,
    refresh_token: integration.refreshToken ?? undefined,
    expiry_date: integration.expiryDate?.getTime(),
  });

  await ensureFreshAccessToken(oauth2);

  return {
    oauth2,
    calendar: google.calendar({ version: 'v3', auth: oauth2 }),
  };
}

export async function ensureFreshAccessToken(oauth2: OAuth2Client) {
  const current = oauth2.credentials;
  const expiresAt = current.expiry_date ?? 0;
  const now = Date.now();
  const isExpired = expiresAt > 0 && expiresAt - now < 60_000;

  if (!isExpired && current.access_token) return;

  const refreshed = await oauth2.refreshAccessToken();
  const creds = refreshed.credentials;
  oauth2.setCredentials(creds);

  const integration = await getGoogleIntegration();
  if (!integration) return;

  await prisma.googleIntegration.update({
    where: { id: integration.id },
    data: {
      accessToken: creds.access_token ?? current.access_token ?? '',
      refreshToken: creds.refresh_token ?? current.refresh_token ?? null,
      expiryDate: creds.expiry_date ? new Date(creds.expiry_date) : null,
    },
  });
}

export async function upsertGoogleTokens(params: {
  accessToken: string;
  refreshToken?: string | null;
  expiryDate?: number | null;
}) {
  const { accessToken, refreshToken, expiryDate } = params;
  const existing = await getGoogleIntegration();
  if (!existing) {
    await prisma.googleIntegration.create({
      data: {
        accessToken,
        refreshToken: refreshToken ?? null,
        expiryDate: expiryDate ? new Date(expiryDate) : null,
      },
    });
    return;
  }

  await prisma.googleIntegration.update({
    where: { id: existing.id },
    data: {
      accessToken,
      refreshToken: refreshToken ?? existing.refreshToken ?? null,
      expiryDate: expiryDate ? new Date(expiryDate) : null,
    },
  });
}

export async function disconnectGoogleIntegration() {
  const integration = await getGoogleIntegration();
  if (!integration) {
    return { disconnected: false, reason: 'not_connected' as const };
  }

  let revokeError: string | null = null;

  try {
    const oauth2 = createOAuthClient();
    if (integration.accessToken) {
      await oauth2.revokeToken(integration.accessToken);
    }
  } catch (e) {
    console.error('Google token revoke failed', e);
    revokeError = 'token_revoke_failed';
  }

  await prisma.googleIntegration.deleteMany({});

  return {
    disconnected: true,
    revokeError,
  };
}
