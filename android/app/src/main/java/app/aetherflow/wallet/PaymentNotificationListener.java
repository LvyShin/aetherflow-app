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
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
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
        for (JSObject event : paymentEvents(sbn, channel, true)) {
            AutoAccountingPlugin.emitPaymentEvent(getApplicationContext(), event);
        }
    }

    // 通知栏回查与实时监听共用筛选和指纹，但回查不能重放回调、覆盖诊断或再次入队。
    List<JSObject> reviewNotifications(StatusBarNotification sbn, java.util.Set<String> allowed) {
        String channel = PACKAGE_CHANNELS.get(sbn.getPackageName());
        if (channel == null || !allowed.contains(channel)) return Collections.emptyList();
        return paymentEvents(sbn, channel, false);
    }

    private List<JSObject> paymentEvents(StatusBarNotification sbn, String channel, boolean live) {
        Notification notification = sbn.getNotification();
        if (sbn.isOngoing() || notification == null) {
            if (live) PaymentEventStore.filtered(this, channel, notification == null ? "empty" : "summary");
            return Collections.emptyList();
        }
        boolean summary = (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0;
        // 实时回调里分组摘要容易和子通知重复；回查时子通知可能已被折叠，需要从摘要拆出成交行。
        if (summary && live) {
            PaymentEventStore.filtered(this, channel, "summary");
            return Collections.emptyList();
        }
        Bundle extras = notification.extras;
        if (extras == null) {
            if (live) PaymentEventStore.filtered(this, channel, "empty");
            return Collections.emptyList();
        }

        String rawTitle = safeText(extras.getCharSequence(Notification.EXTRA_TITLE));
        String expandedTitle = safeText(extras.getCharSequence(Notification.EXTRA_TITLE_BIG));
        List<JSObject> events = new ArrayList<>();
        List<MessagePart> messages = allMessages(extras);
        for (MessagePart message : messages) {
            JSObject event = buildEvent(sbn, channel, rawTitle, expandedTitle,
                message.sender, message.text, message.time > 0 ? message.time : sbn.getPostTime());
            if (event != null) events.add(event);
        }
        // 会话里只有摘要或聊天时，仍从展开正文和明细行拆出每一笔成交。
        if (events.isEmpty()) {
            String combined = notificationText(extras, notification.tickerText);
            List<String> receipts = PaymentSignals.paymentReceipts(
                extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES), combined);
            if (receipts.size() > 1) {
                for (String receipt : receipts) {
                    JSObject event = buildEvent(sbn, channel, rawTitle, expandedTitle,
                        "", receipt, sbn.getPostTime());
                    if (event != null) events.add(event);
                }
            } else {
                JSObject event = buildEvent(sbn, channel, rawTitle, expandedTitle,
                    "", combined, sbn.getPostTime());
                if (event != null) events.add(event);
            }
        }
        if (events.isEmpty() && live) PaymentEventStore.filtered(this, channel, "filtered");
        return events;
    }

    private JSObject buildEvent(
        StatusBarNotification sbn,
        String channel,
        String rawTitle,
        String expandedTitle,
        String sender,
        String rawText,
        long postedAt
    ) {
        String title = rawTitle;
        String text = rawText;
        if ("wechat".equals(channel)) {
            title = PaymentSignals.resolveWechatTitle(rawTitle, expandedTitle, sender);
            title = PaymentSignals.promoteWechatTitle(rawTitle, title, text);
            text = PaymentSignals.promoteWechatText(rawTitle, sender, text);
        } else if (title.isEmpty()) {
            title = expandedTitle;
        }

        if (TextUtils.isEmpty(title) && TextUtils.isEmpty(text)) return null;
        if (!PaymentSignals.acceptsNotification(channel, title, text)) return null;

        JSObject event = new JSObject();
        event.put("channel", channel);
        event.put("packageName", sbn.getPackageName());
        event.put("title", PaymentSignals.paymentLabel(channel, title));
        event.put("text", PaymentSignals.paymentLabel(channel, text));
        event.put("postedAt", postedAt);
        // 同一通知更新时 postTime 会变，身份跟通知键和成交正文走，避免同一笔被改写成新事件。
        String key = sbn.getKey() + ":" + postedAt + ":" + title + ":" + text;
        event.put("eventId", "nl:" + UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
        return event;
    }

    private static String safeText(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }

    private static List<MessagePart> allMessages(Bundle extras) {
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages == null || messages.length == 0) return Collections.emptyList();
        List<MessagePart> parts = new ArrayList<>();
        for (Parcelable item : messages) {
            if (!(item instanceof Bundle)) continue;
            Bundle message = (Bundle) item;
            String text = safeText(message.getCharSequence("text"));
            if (text.isEmpty()) continue;
            parts.add(new MessagePart(messageSender(message), text, message.getLong("time")));
        }
        return parts;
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

    private static final class MessagePart {
        final String sender;
        final String text;
        final long time;

        MessagePart(String sender, String text, long time) {
            this.sender = sender;
            this.text = text;
            this.time = time;
        }
    }
}
