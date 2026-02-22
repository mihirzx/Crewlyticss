import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const integration = await prisma.googleIntegration.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true, updatedAt: true },
    });
    return NextResponse.json({
      connected: Boolean(integration),
      updatedAt: integration?.updatedAt ?? null,
    });
  } catch (e) {
    console.error('Google status failed', e);
    return NextResponse.json({ connected: false }, { status: 200 });
  }
}
