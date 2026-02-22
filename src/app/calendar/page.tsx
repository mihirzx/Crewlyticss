import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { GoogleCalendarSyncView } from '@/components/GoogleCalendarSyncView';

type SearchParams = {
  [key: string]: string | string[] | undefined;
};

function readNumber(searchParams: SearchParams, key: string): number {
  const value = searchParams[key];
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function readString(searchParams: SearchParams, key: string): string | null {
  const value = searchParams[key];
  const raw = Array.isArray(value) ? value[0] : value;
  return raw ?? null;
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return (
      <div className="p-6">
        <p className="text-gray-600">Only managers can view Google Calendar sync.</p>
      </div>
    );
  }

  const initialSummary = {
    processedEvents: readNumber(searchParams, 'processed'),
    importedTasks: readNumber(searchParams, 'imported'),
    updatedTasks: readNumber(searchParams, 'updated'),
    deletedTasks: readNumber(searchParams, 'deleted'),
    skippedTasks: readNumber(searchParams, 'skipped'),
    errors: readNumber(searchParams, 'errors'),
  };

  const hasSummary =
    readString(searchParams, 'sync_run') === '1' ||
    Object.values(initialSummary).some((v) => v > 0);
  const initialError = readString(searchParams, 'google_error');
  const googleConnected = readString(searchParams, 'google_connected') === '1';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="bg-white border border-slate-200 text-slate-600 px-4 py-2 rounded-2xl font-bold text-sm shadow-sm hover:bg-slate-50 transition"
            >
              Back to Dashboard
            </Link>
            <h1 className="text-xl font-semibold">Calendar Sync</h1>
          </div>
          <a href="/api/auth/signout" className="text-sm text-gray-600 hover:text-gray-900">
            Sign out
          </a>
        </div>
      </header>
      <main className="p-6">
        <GoogleCalendarSyncView
          initialSummary={hasSummary ? initialSummary : null}
          initialError={initialError}
          googleConnected={googleConnected}
        />
      </main>
    </div>
  );
}
