import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function setTime(date: Date, hours: number, minutes: number): Date {
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

async function main() {
  const passwordHash = await hash('password123', 12);

  const manager = await prisma.user.upsert({
    where: { email: 'manager@example.com' },
    update: {},
    create: {
      name: 'Alice Manager',
      email: 'manager@example.com',
      passwordHash,
      role: 'manager',
    },
  });

  const members = await Promise.all([
    prisma.user.upsert({
      where: { email: 'bob@example.com' },
      update: {},
      create: {
        name: 'Bob Dev',
        email: 'bob@example.com',
        passwordHash,
        role: 'member',
      },
    }),
    prisma.user.upsert({
      where: { email: 'carol@example.com' },
      update: {},
      create: {
        name: 'Carol Engineer',
        email: 'carol@example.com',
        passwordHash,
        role: 'member',
      },
    }),
    prisma.user.upsert({
      where: { email: 'dave@example.com' },
      update: {},
      create: {
        name: 'Dave Designer',
        email: 'dave@example.com',
        passwordHash,
        role: 'member',
      },
    }),
    prisma.user.upsert({
      where: { email: 'eve@example.com' },
      update: {},
      create: {
        name: 'Eve QA',
        email: 'eve@example.com',
        passwordHash,
        role: 'member',
      },
    }),
    prisma.user.upsert({
      where: { email: 'frank@example.com' },
      update: {},
      create: {
        name: 'Frank Junior',
        email: 'frank@example.com',
        passwordHash,
        role: 'member',
      },
    }),
  ]);

  const skillNames = [
    'React',
    'TypeScript',
    'Node.js',
    'PostgreSQL',
    'Python',
    'AWS',
    'Docker',
    'GraphQL',
    'REST API',
    'UI/UX',
  ];

  const skills = await Promise.all(
    skillNames.map((name) =>
      prisma.skill.upsert({
        where: { name },
        update: {},
        create: { name },
      })
    )
  );

  const skillMap = Object.fromEntries(skills.map((s) => [s.name, s.id]));

  await prisma.userSkill.deleteMany({});
  await prisma.userSkill.createMany({
    data: [
      { userId: manager.id, skillId: skillMap['TypeScript']! },
      { userId: manager.id, skillId: skillMap['PostgreSQL']! },
      { userId: members[0].id, skillId: skillMap['React']! },
      { userId: members[0].id, skillId: skillMap['TypeScript']! },
      { userId: members[0].id, skillId: skillMap['Node.js']! },
      { userId: members[1].id, skillId: skillMap['React']! },
      { userId: members[1].id, skillId: skillMap['TypeScript']! },
      { userId: members[2].id, skillId: skillMap['UI/UX']! },
      { userId: members[2].id, skillId: skillMap['React']! },
      { userId: members[3].id, skillId: skillMap['Python']! },
      { userId: members[3].id, skillId: skillMap['PostgreSQL']! },
      { userId: members[4].id, skillId: skillMap['React']! },
      { userId: members[4].id, skillId: skillMap['TypeScript']! },
    ],
  });

  const now = new Date();

  await prisma.availabilityBlock.deleteMany({});
  const allUsers = [manager, ...members];
  for (let week = 0; week < 2; week++) {
    for (let day = 0; day < 5; day++) {
      const date = addDays(now, week * 7 + day);
      const start = setTime(date, 9, 0);
      const end = setTime(date, 17, 0);
      for (const u of allUsers) {
        await prisma.availabilityBlock.create({
          data: {
            userId: u.id,
            startDateTime: start,
            endDateTime: end,
            type: 'work',
          },
        });
      }
    }
  }

  // PTO for Bob (member 0) - next week 2 days
  const bobPto1Start = setTime(addDays(now, 7), 9, 0);
  const bobPto1End = setTime(addDays(now, 7), 17, 0);
  const bobPto2Start = setTime(addDays(now, 8), 9, 0);
  const bobPto2End = setTime(addDays(now, 8), 17, 0);
  await prisma.availabilityBlock.createMany({
    data: [
      { userId: members[0].id, startDateTime: bobPto1Start, endDateTime: bobPto1End, type: 'pto' },
      { userId: members[0].id, startDateTime: bobPto2Start, endDateTime: bobPto2End, type: 'pto' },
    ],
  });

  // PTO for Carol (member 1) - 1 day
  const carolPtoStart = setTime(addDays(now, 10), 9, 0);
  const carolPtoEnd = setTime(addDays(now, 10), 17, 0);
  await prisma.availabilityBlock.create({
    data: {
      userId: members[1].id,
      startDateTime: carolPtoStart,
      endDateTime: carolPtoEnd,
      type: 'pto',
    },
  });

  await prisma.taskSkill.deleteMany({});
  await prisma.task.deleteMany({});

  const tasksData = [
    { title: 'Fix login bug', ownerId: members[0].id, est: 4, complexity: 2, dueDays: 1, skillNames: ['React', 'TypeScript'] },
    { title: 'API refactor', ownerId: members[0].id, est: 12, complexity: 4, dueDays: 2, skillNames: ['Node.js', 'TypeScript'] },
    { title: 'DB migration', ownerId: members[0].id, est: 8, complexity: 3, dueDays: 3, skillNames: ['PostgreSQL'] },
    { title: 'Dashboard UI', ownerId: members[0].id, est: 6, complexity: 2, dueDays: 4, skillNames: ['React', 'UI/UX'] },
    { title: 'Auth flow', ownerId: members[0].id, est: 10, complexity: 3, dueDays: 5, skillNames: ['React', 'TypeScript'] },
    { title: 'Component library', ownerId: members[1].id, est: 16, complexity: 3, dueDays: 3, skillNames: ['React', 'TypeScript'] },
    { title: 'E2E tests', ownerId: members[1].id, est: 6, complexity: 2, dueDays: 4, skillNames: ['TypeScript'] },
    { title: 'Design system', ownerId: members[2].id, est: 20, complexity: 4, dueDays: 6, skillNames: ['UI/UX', 'React'] },
    { title: 'Backend API', ownerId: members[0].id, est: 14, complexity: 4, dueDays: 2, skillNames: ['Node.js', 'PostgreSQL'] },
    { title: 'Documentation', ownerId: members[3].id, est: 4, complexity: 1, dueDays: 7, skillNames: [] },
    { title: 'Performance audit', ownerId: members[0].id, est: 8, complexity: 3, dueDays: 1, skillNames: ['React'] },
    { title: 'CI pipeline', ownerId: members[1].id, est: 6, complexity: 2, dueDays: 5, skillNames: ['Docker'] },
    { title: 'User settings', ownerId: members[1].id, est: 5, complexity: 2, dueDays: 4, skillNames: ['React'] },
    { title: 'Report generator', ownerId: members[3].id, est: 10, complexity: 3, dueDays: 6, skillNames: ['Python'] },
    { title: 'Bug triage', ownerId: members[4].id, est: 3, complexity: 1, dueDays: null, skillNames: [] },
    { title: 'Integrations', ownerId: members[0].id, est: 12, complexity: 4, dueDays: 3, skillNames: ['REST API'] },
    { title: 'Mobile responsive', ownerId: members[2].id, est: 8, complexity: 2, dueDays: 5, skillNames: ['React', 'UI/UX'] },
    { title: 'Security review', ownerId: members[1].id, est: 6, complexity: 3, dueDays: 4, skillNames: ['TypeScript'] },
    { title: 'Data export', ownerId: members[3].id, est: 5, complexity: 2, dueDays: 7, skillNames: ['Python', 'PostgreSQL'] },
    { title: 'Onboarding flow', ownerId: members[0].id, est: 6, complexity: 2, dueDays: 2, skillNames: ['React'] },
  ];

  for (const t of tasksData) {
    const dueDate = t.dueDays !== null ? addDays(now, t.dueDays) : null;
    const task = await prisma.task.create({
      data: {
        title: t.title,
        ownerId: t.ownerId,
        status: 'in_progress',
        estimatedHours: t.est,
        complexity: t.complexity,
        dueDate,
        taskSkills: t.skillNames.length
          ? {
              create: t.skillNames.map((name) => ({ skillId: skillMap[name]! })),
            }
          : undefined,
      },
    });
  }

  console.log('Seed completed.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
