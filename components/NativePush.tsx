'use client';

import { useEffect } from 'react';
import { authedFetch } from '@/lib/authedFetch';
import { getSupabaseClient } from '@/lib/supabaseClient';

// Push notifications inside the Android app. Browsers keep using PushListener.
export default function NativePush() {
  useEffect(() => {
    const push = (window as any).Capacitor?.Plugins?.PushNotifications;
    if (!push) return;
    const supabase = getSupabaseClient();
    let token = '';

    async function save() {
      const { data } = await supabase.auth.getSession();
      if (!token || !data.session) return;
      await authedFetch('/api/save-push-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
    }

    async function register() {
      let { receive } = await push.checkPermissions();
      if (receive !== 'granted') ({ receive } = await push.requestPermissions());
      if (receive === 'granted') await push.register();
    }

    push.addListener('registration', (t: { value: string }) => {
      token = t.value;
      void save().catch(() => {});
    });
    // Tapping a notification opens the page it is about.
    push.addListener('pushNotificationActionPerformed', (e: any) => {
      const url = e?.notification?.data?.url;
      if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) window.location.assign(url);
    });

    const onEnable = () => void register().catch(() => {});
    window.addEventListener('bbs-push', onEnable);
    const { data: sub } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === 'SIGNED_IN') void register().catch(() => {});
      // A signed-out phone must stop receiving, and acting for, that account.
      if (event === 'SIGNED_OUT') {
        token = '';
        void push.removeAllDeliveredNotifications?.().catch(() => {});
        void push.unregister?.().catch(() => {});
      }
    });
    void register().catch(() => {});

    return () => {
      window.removeEventListener('bbs-push', onEnable);
      sub.subscription.unsubscribe();
    };
  }, []);

  return null;
}
