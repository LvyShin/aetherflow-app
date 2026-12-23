package app.aetherflow.wallet;

import android.app.Notification;
import android.app.Person;
import android.os.Build;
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
        if (sbn == null) {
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
        JSObject event = paymentEvent(sbn, channel, true);
        if (event != null) AutoAccountingPlugin.emitPaymentEvent(getApplicationContext(), event);
    }

    // 通知栏回查与实时监听共用筛选和指纹，但回查不能重放回调、覆盖诊断或再次入队。
    JSObject reviewNotification(StatusBarNotification sbn, java.util.Set<String> allowed) {
        String channel = PACKAGE_CHANNELS.get(sbn.getPackageName());
        if (channel == null || !allowed.contains(channel)) return null;
        return paymentEvent(sbn, channel, false);
    }

    private JSObject paymentEvent(StatusBarNotification sbn, String channel, boolean live) {
        Notification notification = sbn.getNotification();
        if (sbn.isOngoing() || notification != null && (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) {
            if (live) PaymentEventStore.filtered(this, channel, "summary");
            return null;
        }
        Bundle extras = notification == null ? null : notification.extras;
        if (extras == null) {
            if (live) PaymentEventStore.filtered(this, channel, "empty");
            return null;
        }

        String title = safeText(extras.getCharSequence(Notification.EXTRA_TITLE));
        String expandedTitle = safeText(extras.getCharSequence(Notification.EXTRA_TITLE_BIG));
        Bundle latest = latestMessage(extras);
        String sender = messageSender(latest);
        String text = latest == null ? notificationText(extras, notification.tickerText)
            : safeText(latest.getCharSequence("text"));
        if ("wechat".equals(channel)) {
            String rawTitle = title;
            title = PaymentSignals.resolveWechatTitle(title, expandedTitle, sender);
            title = PaymentSignals.promoteWechatTitle(rawTitle, title, text);
            text = PaymentSignals.promoteWechatText(rawTitle, sender, text);
        } else if (title.isEmpty()) {
            title = expandedTitle;
        }

        if (TextUtils.isEmpty(title) && TextUtils.isEmpty(text)) {
            if (live) PaymentEventStore.filtered(this, channel, "empty");
            return null;
        }

        // 过滤明显非交易类通知，降低误入账
        if (!PaymentSignals.acceptsNotification(channel, title, text)) {
            if (live) PaymentEventStore.filtered(this, channel, "filtered");
            return null;
        }

        JSObject event = new JSObject();
        event.put("channel", channel);
        event.put("packageName", sbn.getPackageName());
        event.put("title", PaymentSignals.paymentLabel(channel, title));
        event.put("text", PaymentSignals.paymentLabel(channel, text));
        event.put("postedAt", sbn.getPostTime());
        // 继续使用系统通知键计算不透明指纹，避免混淆同一时刻的两笔独立支付。
        String key = sbn.getKey() + ":" + sbn.getPostTime() + ":" + title + ":" + text;
        event.put("eventId", "nl:" + UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
        return event;
    }

    private static String safeText(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }

    // 消息样式只取最新一条的发送者和正文，避免拼入历史会话或折叠摘要中的旧金额。
    private static Bundle latestMessage(Bundle extras) {
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages == null || messages.length == 0) return null;
        Parcelable last = messages[messages.length - 1];
        return last instanceof Bundle ? (Bundle) last : null;
    }

    private static String messageSender(Bundle message) {
        if (message == null) return "";
        if (Build.VERSION.SDK_INT >= 28) {
            Parcelable person = message.getParcelable("sender_person");
            if (person instanceof Person) return safeText(((Person) person).getName());
        }
        return safeText(message.getCharSequence("sender"));
    }

    private static String notificationText(Bundle extras, CharSequence ticker) {
        LinkedHashSet<String> parts = new LinkedHashSet<>();
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_BIG_TEXT)));
        parts.add(PaymentSignals.receiptLines(extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)));
        parts.add(safeText(extras.getCharSequence(Notification.EXTRA_TEXT)));
        parts.remove("");
        return parts.isEmpty() ? safeText(ticker) : TextUtils.join("\n", parts);
    }
}
