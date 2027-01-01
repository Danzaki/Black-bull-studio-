package com.blackbull.studio;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

final class BbsNotifications {
    static final String CHANNEL = "bbs_default";
    static final String REPLY = "reply_text";

    // Builds or rebuilds one notification. Call off the main thread: it downloads the photo.
    static void show(Context c, Bundle d, String status) {
        int id = d.getInt("id");
        if (Build.VERSION.SDK_INT >= 26) {
            c.getSystemService(NotificationManager.class).createNotificationChannel(
                    new NotificationChannel(CHANNEL, "Black Bull", NotificationManager.IMPORTANCE_HIGH));
        }
        Intent open = new Intent(c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra("google.message_id", String.valueOf(id))
                .putExtra("url", d.getString("url", "/"));
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_bull)
                .setColor(0xFFF97316)
                .setContentTitle(d.getString("title"))
                .setContentText(d.getString("body"))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(d.getString("body")))
                .setContentIntent(PendingIntent.getActivity(c, id, open,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true)
                .setOnlyAlertOnce(status != null);
        if (status != null) b.setSubText(status);
        Bitmap photo = circle(d.getString("image", ""));
        if (photo != null) b.setLargeIcon(photo);

        String actions = d.getString("actions", "");
        if (actions.contains("reply")) {
            RemoteInput input = new RemoteInput.Builder(REPLY).setLabel("Write a reply").build();
            b.addAction(new NotificationCompat.Action.Builder(0, "Reply", action(c, d, "reply", true))
                    .addRemoteInput(input).build());
        }
        if (actions.contains("like")) b.addAction(0, "Like", action(c, d, "like", false));
        if (actions.contains("repost")) b.addAction(0, "Repost", action(c, d, "repost", false));
        try {
            NotificationManagerCompat.from(c).notify(id, b.build());
        } catch (SecurityException ignored) {
        }
    }

    private static PendingIntent action(Context c, Bundle d, String name, boolean typed) {
        Intent i = new Intent(c, BbsActionReceiver.class)
                .setAction(name + ":" + d.getInt("id"))
                .putExtras(d)
                .putExtra("do", name);
        int mutable = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (typed ? mutable : PendingIntent.FLAG_IMMUTABLE);
        return PendingIntent.getBroadcast(c, d.getInt("id"), i, flags);
    }

    private static Bitmap circle(String url) {
        if (!url.startsWith("https://")) return null;
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
            con.setConnectTimeout(3000);
            con.setReadTimeout(3000);
            try (InputStream in = con.getInputStream()) {
                Bitmap src = BitmapFactory.decodeStream(in);
                if (src == null) return null;
                int size = Math.min(src.getWidth(), src.getHeight());
                int x = (src.getWidth() - size) / 2;
                int y = (src.getHeight() - size) / 2;
                Bitmap out = Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(out);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
                canvas.drawCircle(128, 128, 128, paint);
                paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
                canvas.drawBitmap(src, new Rect(x, y, x + size, y + size), new Rect(0, 0, 256, 256), paint);
                return out;
            }
        } catch (Exception e) {
            return null;
        }
    }
}
