import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Card, Skeleton } from '@/components/ui';
import { getAdmin } from '@/lib/auth/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage({ searchParams }: PageProps<'/login'>) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Image src="/logo.png" alt="Shift & Thrive" width={160} height={100} priority className="mx-auto mb-6 h-auto w-40" />
        <Card className="p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-ink">Admin sign in</h1>
          <p className="mb-5 mt-1 text-sm text-muted">For Shift &amp; Thrive platform administrators.</p>
          <Suspense fallback={<Skeleton className="h-52" />}>
            <SignInSection searchParams={searchParams} />
          </Suspense>
        </Card>
        {process.env.NODE_ENV !== 'production' && (
          <p className="mt-4 text-center text-xs text-muted">Local demo: admin@demo.com / demo123</p>
        )}
      </div>
    </main>
  );
}

async function SignInSection({ searchParams }: { searchParams: PageProps<'/login'>['searchParams'] }) {
  if (await getAdmin()) redirect('/');
  const { next } = await searchParams;
  return <LoginForm next={typeof next === 'string' ? next : undefined} />;
}
