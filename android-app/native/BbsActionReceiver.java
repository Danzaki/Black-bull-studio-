package com.blackbull.studio;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class BbsActionReceiver extends BroadcastReceiver {
    private static final String API = "https://black-bull-studio.vercel.app/api/push-action";

    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle d = intent.getExtras();
        if (d == null) return;
        String action = d.getString("do", "");
        Bundle typed = RemoteInput.getResultsFromIntent(intent);
        CharSequence text = typed == null ? null : typed.getCharSequence(BbsNotifications.REPLY);
        PendingResult result = goAsync();
        new Thread(() -> {
            String status = "Failed, tap to open";
            try {
                JSONObject body = new JSONObject().put("token", d.getString("token")).put("action", action);
                if (text != null) body.put("text", text.toString());
                HttpURLConnection con = (HttpURLConnection) new URL(API).openConnection();
                con.setRequestMethod("POST");
                con.setRequestProperty("Content-Type", "application/json");
                con.setConnectTimeout(6000);
                con.setReadTimeout(6000);
                con.setDoOutput(true);
                try (OutputStream out = con.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                if (con.getResponseCode() == 200) {
                    status = action.equals("like") ? "Liked ✓" : action.equals("repost") ? "Reposted ✓" : "Reply sent ✓";
                }
            } catch (Exception ignored) {
            }
            BbsNotifications.show(context, d, status);
            result.finish();
        }).start();
    }
}
