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
      const res = await authedFetch('/api/save-push-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      // TEMPORARY: shows where registration stops.
      window.alert('Push save: ' + res.status);
    }

    async function register() {
      let { receive } = await push.checkPermissions();
      if (receive !== 'granted') ({ receive } = await push.requestPermissions());
      if (receive === 'granted') await push.register();
      else window.alert('Push permission: ' + receive);
    }

    push.addListener('registration', (t: { value: string }) => {
      token = t.value;
      void save().catch(() => {});
    });
    push.addListener('registrationError', (e: any) => window.alert('Push error: ' + JSON.stringify(e)));
    // Tapping a notification opens the page it is about.
    push.addListener('pushNotificationActionPerformed', (e: any) => {
      const url = e?.notification?.data?.url;
      if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) window.location.assign(url);
    });

    const onEnable = () => void register().catch(() => {});
    window.addEventListener('bbs-push', onEnable);
    const { data: sub } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === 'SIGNED_IN') void save().catch(() => {});
    });
    void register().catch((e) => window.alert('Push failed: ' + String(e?.message || e)));

    return () => {
      window.removeEventListener('bbs-push', onEnable);
      sub.subscription.unsubscribe();
    };
  }, []);

  return null;
}
