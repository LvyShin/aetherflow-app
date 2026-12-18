package app.aetherflow.wallet;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;

import com.getcapacitor.JSObject;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 监听支付类 App 系统通知，转发至 Capacitor 插件供 JS 解析入账。
 * 仅读取通知标题与正文，不上传、不持久化原文到外部存储。
 */
public class PaymentNotificationListener extends NotificationListenerService {
    private static final Map<String, String> PACKAGE_CHANNELS = new HashMap<>();

    static {
        PACKAGE_CHANNELS.put("com.tencent.mm", "wechat");
        PACKAGE_CHANNELS.put("com.eg.android.AlipayGphone", "alipay");
        PACKAGE_CHANNELS.put("com.eg.android.AlipayGphoneRC", "alipay");
        PACKAGE_CHANNELS.put("com.unionpay", "unionpay");
        PACKAGE_CHANNELS.put("com.unionpay.tsmservice", "unionpay");
        PACKAGE_CHANNELS.put("com.jingdong.app.mall", "jd");
        PACKAGE_CHANNELS.put("com.jd.jrapp", "jd");
        PACKAGE_CHANNELS.put("com.sankuai.meituan", "meituan");
        PACKAGE_CHANNELS.put("com.sankuai.meituan.takeoutnew", "meituan");
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.isOngoing()) {
            return;
        }
        String packageName = sbn.getPackageName();
        String channel = PACKAGE_CHANNELS.get(packageName);
        if (channel == null) {
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification == null) {
            return;
        }
        Bundle extras = notification.extras;
        if (extras == null) {
            return;
        }

        String title = safeText(extras.getCharSequence(Notification.EXTRA_TITLE));
        String text = firstNonEmpty(
            safeText(extras.getCharSequence(Notification.EXTRA_TEXT)),
            safeText(extras.getCharSequence(Notification.EXTRA_BIG_TEXT)),
            safeText(extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
        );

        if (TextUtils.isEmpty(title) && TextUtils.isEmpty(text)) {
            return;
        }

        // 过滤明显非交易类通知，降低误入账
        String combined = (title + " " + text).toLowerCase();
        if (!looksLikePayment(combined)) {
            return;
        }

        JSObject event = new JSObject();
        event.put("channel", channel);
        event.put("packageName", packageName);
        event.put("title", title);
        event.put("text", text);
        event.put("postedAt", sbn.getPostTime());
        event.put("eventId", "nl:" + packageName + ":" + sbn.getId() + ":" + sbn.getPostTime() + ":" + UUID.randomUUID());
        AutoAccountingPlugin.emitPaymentEvent(event);
    }

    private static boolean looksLikePayment(String text) {
        boolean hasMoneyKeyword = text.contains("元")
            || text.contains("￥")
            || text.contains("¥")
            || text.contains("支付")
            || text.contains("付款")
            || text.contains("收款")
            || text.contains("消费")
            || text.contains("到账")
            || text.contains("入账")
            || text.contains("支出")
            || text.contains("收入")
            || text.contains("退款")
            || text.contains("转账")
            || text.contains("扣款");
        boolean hasAmount = text.matches(".*\\d+(\\.\\d{1,2})?\\s*元.*")
            || text.matches(".*[￥¥]\\s*\\d+(\\.\\d{1,2})?.*");
        return hasMoneyKeyword || hasAmount;
    }

    private static String safeText(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }

    private static String firstNonEmpty(String... values) {
        for (String value : values) {
            if (!TextUtils.isEmpty(value)) {
                return value;
            }
        }
        return "";
    }
}
