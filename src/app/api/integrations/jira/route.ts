import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    include: { jiraConnection: true },
  });

  const jc = user?.jiraConnection;

  return NextResponse.json({
    connected: !!jc,
    id: jc?.id ?? null,
    userId: jc?.userId ?? null,
    baseUrl: jc?.baseUrl ?? null,
    email: jc?.email ?? null,
    projectKey: jc?.projectKey ?? null,
    createdAt: jc?.createdAt ?? null,
    updatedAt: jc?.updatedAt ?? null,
    // add these once you add fields in Prisma:
    // lastImportedAt: jc?.lastImportedAt ?? null,
    // lastImportCount: jc?.lastImportCount ?? null,
    // lastImportError: jc?.lastImportError ?? null,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { baseUrl, email, apiToken, projectKey } = await req.json();

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

    const connection = await prisma.jiraConnection.upsert({
    where: { userId: user.id },
    update: { baseUrl, email, apiToken, projectKey },
    create: { userId: user.id, baseUrl, email, apiToken, projectKey },
  });

  return NextResponse.json({
    connected: true,
    id: connection.id,
    userId: connection.userId,
    baseUrl: connection.baseUrl,
    email: connection.email,
    projectKey: connection.projectKey,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt,
  });
}