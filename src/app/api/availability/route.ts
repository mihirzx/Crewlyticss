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

  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 });
  }

  const blocks = await prisma.availabilityBlock.findMany({
    where: { userId },
    orderBy: { startDateTime: 'asc' },
  });

  return NextResponse.json(blocks);
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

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
