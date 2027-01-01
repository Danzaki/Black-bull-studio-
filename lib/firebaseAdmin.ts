import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

function getAdminApp() {
  if (getApps().length) return getApps()[0];

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_B64
    ? Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64, 'base64').toString('utf8')
    : process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serviceAccountJson) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT environment variable');
  }

  const serviceAccount = JSON.parse(serviceAccountJson);

  return initializeApp({
    credential: cert(serviceAccount),
  });
}

export async function sendPushNotification(
  tokens: string[],
  title: string,
  body: string,
  url?: string,
  image?: string
) {
  if (tokens.length === 0) return;

  const app = getAdminApp();
  const messaging = getMessaging(app);

  try {
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body, imageUrl: image },
      android: { priority: 'high' },
      data: url ? { url } : undefined,
      webpush: {
        headers: { Urgency: 'high', TTL: '86400' },
        notification: { icon: '/icon.png' },
        fcmOptions: url ? { link: url } : undefined,
      },
    });
    response.responses.forEach((r, i) => {
      if (!r.success) console.error('Push failed for token', i, r.error?.code, r.error?.message);
    });
    console.log('Push result: success', response.successCount, 'failure', response.failureCount);
    return response;
  } catch (err) {
    console.error('Push send error:', err);
    throw err;
  }
}
