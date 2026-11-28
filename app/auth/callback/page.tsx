'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { ensureWallet } from '@/lib/ensureWallet';
import { takeNext } from '@/lib/nextRedirect';

export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    async function exchange() {
      const supabase = getSupabaseClient();

      await supabase.auth.exchangeCodeForSession(window.location.href).catch(() => null);

      
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace('/auth/sign-in');
        return;
      }

      void ensureWallet();

      let profile: { onboarding_completed?: boolean | null } | null = null;
      let profileError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await supabase
          .from('profiles')
          .select('onboarding_completed')
          .eq('id', user.id)
          .maybeSingle();
        profile = res.data;
        profileError = res.error;
        if (!profileError) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (profileError) {
        window.location.replace('/auth/onboarding');
        return;
      }

      if (!profile?.onboarding_completed) {
        window.location.replace('/auth/onboarding');
      } else {
        window.location.replace(takeNext('/community'));
      }
    }

    void exchange();
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-bbl-bg">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-bbl-accent border-t-transparent" />
    </main>
  );
}
