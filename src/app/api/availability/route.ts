import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');
  const role = (session.user as { role?: string }).role;
  const sessionUserId = (session.user as { id?: string }).id;
  const isManager = role?.toLowerCase() === 'manager';

  try {
    if (!userId) {
      if (isManager) {
        const blocks = await prisma.availabilityBlock.findMany({
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
          orderBy: [{ startDateTime: 'asc' }],
        });

        return NextResponse.json(blocks);
      }

      if (!sessionUserId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const ownBlocks = await prisma.availabilityBlock.findMany({
        where: { userId: sessionUserId },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: [{ startDateTime: 'asc' }],
      });

      return NextResponse.json(ownBlocks);
    }

    if (!isManager && userId !== sessionUserId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const blocks = await prisma.availabilityBlock.findMany({
      where: { userId },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { startDateTime: 'asc' },
    });

    return NextResponse.json(blocks);
  } catch (e) {
    console.error('Failed to load availability blocks', e);
    return NextResponse.json(
      { error: 'Failed to load availability. Check database connection.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  const sessionUserId = (session.user as { id?: string }).id;
  const isManager = role?.toLowerCase() === 'manager';

  try {
    const body = await request.json();
    const { userId, startDateTime, endDateTime, type } = body;

    if (!userId || !startDateTime || !endDateTime || !type) {
      return NextResponse.json(
        { error: 'userId, startDateTime, endDateTime, and type are required' },
        { status: 400 }
      );
    }

    if (type !== 'work' && type !== 'pto') {
      return NextResponse.json({ error: 'type must be work or pto' }, { status: 400 });
    }

    if (!isManager) {
      if (!sessionUserId || sessionUserId !== userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const block = await prisma.availabilityBlock.create({
      data: {
        userId,
        startDateTime: new Date(startDateTime),
        endDateTime: new Date(endDateTime),
        type,
      },
    });

    return NextResponse.json(block);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to create availability block' }, { status: 500 });
  }
}
