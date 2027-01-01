package com.blackbull.studio;

import android.os.Bundle;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class BbsMessagingService extends MessagingService {
    @Override
    public void onMessageReceived(RemoteMessage message) {
        super.onMessageReceived(message);
        Map<String, String> data = message.getData();
        if (message.getNotification() != null || data.get("title") == null) return;
        Bundle d = new Bundle();
        for (Map.Entry<String, String> e : data.entrySet()) d.putString(e.getKey(), e.getValue());
        d.putInt("id", (int) (System.currentTimeMillis() % Integer.MAX_VALUE));
        BbsNotifications.show(this, d, null);
    }
}
