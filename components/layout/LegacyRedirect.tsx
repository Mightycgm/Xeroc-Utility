'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function LegacyRedirect({ to, label }: { to: string; label: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(to);
  }, [router, to]);

  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-8">
      <div className="wb-frame p-6 font-mono text-xs space-y-3">
        <p className="text-[var(--muted-fg)]">Redirecting to {label}...</p>
        <Link href={to} className="wb-btn-primary inline-flex">
          Open {label}
        </Link>
      </div>
    </div>
  );
}
