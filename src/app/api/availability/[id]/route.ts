import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

async function canAccessBlock(
  session: { user?: { id?: string; role?: string } } | null,
  blockUserId: string
) {
  const role = session?.user?.role;
  if (role?.toLowerCase() === 'manager') return true;
  const sessionUserId = session?.user?.id;
  return Boolean(sessionUserId && sessionUserId === blockUserId);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const block = await prisma.availabilityBlock.findUnique({ where: { id } });

  if (!block) {
    return NextResponse.json({ error: 'Block not found' }, { status: 404 });
  }

  if (!(await canAccessBlock(session, block.userId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json(block);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const existing = await prisma.availabilityBlock.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Block not found' }, { status: 404 });
    }
    if (!(await canAccessBlock(session, existing.userId))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { startDateTime, endDateTime, type } = body;

    const data: {
      startDateTime?: Date;
      endDateTime?: Date;
      type?: string;
    } = {};
    if (startDateTime !== undefined) data.startDateTime = new Date(startDateTime);
    if (endDateTime !== undefined) data.endDateTime = new Date(endDateTime);
    if (type !== undefined) {
      if (type !== 'work' && type !== 'pto') {
        return NextResponse.json({ error: 'type must be work or pto' }, { status: 400 });
      }
      data.type = type;
    }

    const block = await prisma.availabilityBlock.update({
      where: { id },
      data,
    });

    return NextResponse.json(block);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to update block' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const existing = await prisma.availabilityBlock.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Block not found' }, { status: 404 });
    }
    if (!(await canAccessBlock(session, existing.userId))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.availabilityBlock.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to delete block' }, { status: 500 });
  }
}
