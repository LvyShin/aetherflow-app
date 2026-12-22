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
            PaymentEventStore.filtered(context, "sms", TextUtils.isEmpty(body) ? "empty" : "filtered", false);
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
        event.put("title", sender);
        event.put("text", body);
        long timestamp = sentAt > 0 && sentAt <= receivedAt ? sentAt : receivedAt;
        event.put("postedAt", timestamp);
        String key = sender + ":" + timestamp + ":" + body;
        event.put("eventId", "sms:" + UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
        return event;
    }
}
