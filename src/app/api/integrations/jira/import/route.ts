import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

function basicAuth(email: string, apiToken: string) {
  const raw = `${email}:${apiToken}`;
  // btoa is not available on server; use Buffer
  return `Basic ${Buffer.from(raw).toString("base64")}`;
}

function mapStatus(statusName?: string) {
  const s = (statusName ?? "").toLowerCase();
  if (s.includes("done")) return "done";
  if (s.includes("in progress")) return "in_progress";
  return "todo";
}

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    include: { jiraConnection: true },
  });

  if (!user?.jiraConnection) {
    return NextResponse.json(
      { error: "No Jira connection saved" },
      { status: 400 }
    );
  }

  const { baseUrl, email, apiToken, projectKey } = user.jiraConnection;

  const jql = projectKey
    ? `project = ${projectKey} AND statusCategory != Done ORDER BY duedate ASC`
    : `statusCategory != Done ORDER BY duedate ASC`;

  const url =
  `${baseUrl.replace(/\/$/, "")}/rest/api/3/search/jql?` +
  new URLSearchParams({
    jql,
    maxResults: "50",
    fields: "summary,description,duedate,status",
  }).toString();

  const res = await fetch(url, {
    headers: {
      Authorization: basicAuth(email, apiToken),
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json(
      { error: "Jira API error", status: res.status, details: text },
      { status: 502 }
    );
  }

  const data = await res.json();
  const issues: any[] = Array.isArray(data.issues) ? data.issues : [];

  let imported = 0;

  for (const issue of issues) {
    const externalId = issue?.id as string | undefined;
    const externalKey = issue?.key as string | undefined;
    const fields = issue?.fields ?? {};

    if (!externalId) continue;

    const title = (fields.summary ?? externalKey ?? "Untitled") as string;
    const description =
      typeof fields.description === "string" ? fields.description : null;

    const dueDate = fields.duedate ? new Date(fields.duedate) : null;
    const status = mapStatus(fields?.status?.name);

    await prisma.task.upsert({
      where: { externalId },
      update: {
        title,
        description,
        dueDate,
        status,
        externalSource: "jira",
        externalKey: externalKey ?? null,
        ownerId: user.id,
      },
      create: {
        title,
        description,
        dueDate,
        status,
        estimatedHours: 2,
        complexity: 3,
        externalSource: "jira",
        externalId,
        externalKey: externalKey ?? null,
        ownerId: user.id,
      },
    });

    imported += 1;
  }

  return NextResponse.json({ imported });
}