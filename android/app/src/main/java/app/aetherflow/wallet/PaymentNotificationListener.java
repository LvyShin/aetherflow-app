package app.aetherflow.wallet;

import android.app.Notification;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;

import com.getcapacitor.JSObject;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.UUID;

/**
 * 监听支付类 App 系统通知，转发至 Capacitor 插件供 JS 解析入账。
 * 仅读取通知标题与正文，不上传、不持久化原文到外部存储。
 */
public class PaymentNotificationListener extends NotificationListenerService {
    private static final Map<String, String> PACKAGE_CHANNELS = new HashMap<>();
    static final Map<String, String> PRIMARY_PACKAGES;

    static {
        Map<String, String> primary = new LinkedHashMap<>();
        primary.put("wechat", "com.tencent.mm");
        primary.put("alipay", "com.eg.android.AlipayGphone");
        primary.put("unionpay", "com.unionpay");
        primary.put("jd", "com.jingdong.app.mall");
        primary.put("taobao", "com.taobao.taobao");
        primary.put("meituan", "com.sankuai.meituan");
        primary.put("douyin", "com.ss.android.ugc.aweme");
        PRIMARY_PACKAGES = Collections.unmodifiableMap(primary);
        for (Map.Entry<String, String> entry : primary.entrySet()) {
            PACKAGE_CHANNELS.put(entry.getValue(), entry.getKey());
        }
        PACKAGE_CHANNELS.put("com.eg.android.AlipayGphoneRC", "alipay");
        PACKAGE_CHANNELS.put("com.unionpay.tsmservice", "unionpay");
        PACKAGE_CHANNELS.put("com.jd.jrapp", "jd");
        PACKAGE_CHANNELS.put("com.tmall.wireless", "taobao");
        PACKAGE_CHANNELS.put("com.sankuai.meituan.takeoutnew", "meituan");
        PACKAGE_CHANNELS.put("com.ss.android.ugc.aweme.lite", "douyin");
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        PaymentListenerConnection.onConnected(this);
    }

    @Override
    public void onListenerDisconnected() {
        PaymentListenerConnection.onDisconnected(this);
        super.onListenerDisconnected();
    }

    @Override
    public void onDestroy() {
        PaymentListenerConnection.onDisconnected(this);
        super.onDestroy();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.isOngoing()) {
            return;
        }
        String packageName = sbn.getPackageName();
        if (getPackageName().equals(packageName) && ListenerProbe.TAG.equals(sbn.getTag())) {
            ListenerProbe.received(this, sbn.getId());
            return;
        }
        String channel = PACKAGE_CHANNELS.get(packageName);
        if (channel == null) {
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification != null && (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle extras = notification == null ? null : notification.extras;
        if (extras == null) {
            PaymentEventStore.filtered(this, channel, "empty");
            return;
        }

        String title = safeText(extras.getCharSequence(Notification.EXTRA_TITLE));
        String expandedTitle = safeText(extras.getCharSequence(Notification.EXTRA_TITLE_BIG));
        if (title.isEmpty() || title.equals("微信") && !expandedTitle.isEmpty()) title = expandedTitle;
        String text = notificationText(extras, notification.tickerText);

        if (TextUtils.isEmpty(title) && TextUtils.isEmpty(text)) {
            PaymentEventStore.filtered(this, channel, "empty");
            return;
        }

        // 过滤明显非交易类通知，降低误入账
        if (!PaymentSignals.acceptsNotification(channel, title, text)) {
            PaymentEventStore.filtered(this, channel, "filtered");
            return;
        }

        JSObject event = new JSObject();
        event.put("channel", channel);
        event.put("packageName", packageName);
        event.put("title", title);
        event.put("text", text);
        event.put("postedAt", sbn.getPostTime());
        String key = sbn.getKey() + ":" + sbn.getPostTime() + ":" + title + ":" + text;
        event.put("eventId", "nl:" + UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
        AutoAccountingPlugin.emitPaymentEvent(getApplicationContext(), event);
    }

    private static String safeText(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }

    private static String notificationText(Bundle extras, CharSequence ticker) {
        LinkedHashSet<String> parts = new LinkedHashSet<>();
        // 消息样式携带历史会话，只取最新一条，避免把旧消息的金额拼到新交易。
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages != null && messages.length > 0) {
            Parcelable latest = messages[messages.length - 1];
            if (latest instanceof Bundle) parts.add(safeText(((Bundle) latest).getCharSequence("text")));
        } else {
            parts.add(safeText(extras.getCharSequence(Notification.EXTRA_BIG_TEXT)));
            parts.add(PaymentSignals.receiptLines(extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)));
        }
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_TEXT)));
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_SUB_TEXT)));
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_INFO_TEXT)));
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)));
        parts.remove("");
        return parts.isEmpty() ? safeText(ticker) : TextUtils.join("\n", parts);
    }
}
