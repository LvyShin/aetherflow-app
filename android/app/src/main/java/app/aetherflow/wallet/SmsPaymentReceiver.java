package app.aetherflow.wallet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.text.TextUtils;

import com.getcapacitor.JSObject;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * 接收交易类短信广播，转发至 AutoAccounting 插件。
 * 侧载/F-Droid 场景可用；应用商店分发需额外合规评估。
 */
public class SmsPaymentReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
            return;
        }

        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null || parts.length == 0) return;
        StringBuilder bodyBuilder = new StringBuilder();
        String sender = "";
        long sentAt = 0;

        for (SmsMessage message : parts) {
            if (message == null || message.getMessageBody() == null) continue;
            if (TextUtils.isEmpty(sender)) {
                sender = message.getOriginatingAddress();
                sentAt = message.getTimestampMillis();
            }
            bodyBuilder.append(message.getMessageBody());
        }

        String body = bodyBuilder.toString().trim();
        if (TextUtils.isEmpty(body) || TextUtils.isEmpty(sender) || !PaymentSignals.acceptsSms(sender, body)) {
            PaymentEventStore.filtered(context, "sms", TextUtils.isEmpty(body) ? "empty" : "filtered");
            return;
        }

        JSObject event = paymentEvent(sender, body, sentAt, System.currentTimeMillis());
        AutoAccountingPlugin.emitPaymentEvent(context.getApplicationContext(), event);
    }

    /** 广播与历史对账使用同一事件标识，避免同一条短信重复入账。 */
    static JSObject paymentEvent(String sender, String body, long sentAt, long receivedAt) {
        JSObject event = new JSObject();
        event.put("channel", "sms");
        event.put("packageName", "android.telephony.sms");
        String normalizedSender = normalizeSender(sender);
        event.put("title", normalizedSender);
        event.put("text", body);
        long timestamp = sentAt > 0 && sentAt <= receivedAt ? sentAt : receivedAt;
        event.put("postedAt", timestamp);
        event.put("eventId", smsEventId(normalizedSender, body));
        return event;
    }

    /** 厂商收件箱经常没有 DATE_SENT，实时广播时间和 inbox DATE 会对不齐；身份只取号码和正文。 */
    static String smsEventId(String sender, String body) {
        String key = normalizeSender(sender) + ":" + (body == null ? "" : body);
        return "sms:" + UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8));
    }

    static String normalizeSender(String sender) {
        if (sender == null) return "";
        return sender.replaceAll("[\\s-]", "").replaceFirst("^\\+?86", "");
    }
}
