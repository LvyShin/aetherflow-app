package app.aetherflow.wallet;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.service.notification.StatusBarNotification;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.HashSet;
import java.util.Set;

/** 授权仅属于本次安装，不随账本或 Android 自动备份迁移。标记不包含任何交易数据。 */
final class DevicePaymentReview {
    private DevicePaymentReview() {}

    private static File marker(Context context, boolean sms) {
        return new File(context.getNoBackupFilesDir(), sms ? "review_with_sms_v1" : "review_notifications_v1");
    }

    static synchronized JSObject consent(Context context) {
        boolean sms = marker(context, true).isFile();
        JSObject result = new JSObject();
        result.put("enabled", sms || marker(context, false).isFile());
        result.put("sms", sms);
        return result;
    }

    static synchronized JSObject save(Context context, boolean enabled, boolean sms) throws IOException {
        for (boolean mode : new boolean[]{true, false}) {
            File file = marker(context, mode);
            if (file.exists() && !file.delete()) throw new IOException();
        }
        if (enabled && !marker(context, sms).createNewFile()) throw new IOException();
        return consent(context);
    }

    /** 被动扫描永不申请权限，也不消费或复制保存实时队列。 */
    static JSObject scan(Context context, JSArray channels) {
        JSObject scope = consent(context);
        if (!scope.optBoolean("enabled")) throw new IllegalStateException();
        Set<String> allowed = new HashSet<>();
        for (int i = 0; i < channels.length(); i++) allowed.add(channels.optString(i));
        long end = System.currentTimeMillis();
        long start = BankSmsReconciliation.startOfWindow(end);
        JSArray events = new JSArray();
        boolean truncated = false;
        boolean smsUnavailable = allowed.remove("sms");
        if (smsUnavailable && scope.optBoolean("sms")
            && ContextCompat.checkSelfPermission(context, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED) {
            try {
                JSObject inbox = BankSmsReconciliation.read(context.getContentResolver(), end);
                events = (JSArray) inbox.optJSONArray("events");
                truncated = inbox.optBoolean("truncated");
                smsUnavailable = false;
            } catch (RuntimeException ignored) {
                // 厂商收件箱可能禁止查询，仍可核对已获授权的通知。
            }
        }
        allowed.retainAll(PaymentNotificationListener.PRIMARY_PACKAGES.keySet());
        boolean notificationsUnavailable = !allowed.isEmpty() && !PaymentListenerConnection.granted(context);
        boolean notificationTrayUnavailable = false;
        if (!allowed.isEmpty() && !notificationsUnavailable) {
            Set<String> seen = new HashSet<>();
            JSONArray pending = PaymentEventStore.pending(context);
            for (int i = 0; i < pending.length(); i++) {
                JSONObject row = pending.optJSONObject(i);
                if (row == null || !allowed.contains(row.optString("channel"))) continue;
                long postedAt = row.optLong("postedAt");
                if (postedAt >= start && postedAt <= end && seen.add(row.optString("eventId"))) {
                    events.put(PaymentEventStore.toJsObject(row));
                }
            }
            // 系统只开放仍在通知栏内的记录，不读取历史通知数据库。队列与通知栏按事件指纹合并。
            PaymentNotificationListener listener = PaymentListenerConnection.forReview(context);
            try {
                StatusBarNotification[] visible = listener == null ? null : listener.getActiveNotifications();
                notificationTrayUnavailable = visible == null;
                if (visible != null) {
                    for (StatusBarNotification note : visible) {
                        if (note == null || note.getPostTime() < start || note.getPostTime() > end) continue;
                        for (JSObject event : listener.reviewNotifications(note, allowed)) {
                            if (event != null && seen.add(event.optString("eventId"))) events.put(event);
                        }
                    }
                }
            } catch (RuntimeException ignored) {
                // 授权撤回或监听连接中断时，不能把读取失败描述成没有交易。
                notificationTrayUnavailable = true;
            }
        }
        JSObject result = new JSObject();
        result.put("end", end);
        result.put("events", events);
        result.put("truncated", truncated);
        result.put("smsUnavailable", smsUnavailable);
        result.put("notificationsUnavailable", notificationsUnavailable);
        result.put("notificationTrayUnavailable", notificationTrayUnavailable);
        return result;
    }
}
