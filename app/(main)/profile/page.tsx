'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { RowListSkeleton } from '@/components/ui/Skeletons';

export default function ProfileRedirect() {
  const router = useRouter();
  const { userId, profile, loading } = useAuth();

  useEffect(() => {
    if (profile?.username) {
      router.replace(`/users/${profile.username}`);
    } else if (!loading && userId === null) {
      router.replace('/auth/sign-in');
    }
  }, [userId, profile?.username, loading, router]);

  return <RowListSkeleton count={3} />;
}
