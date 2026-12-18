package app.aetherflow.wallet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.text.TextUtils;

import com.getcapacitor.JSObject;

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

        Bundle bundle = intent.getExtras();
        if (bundle == null) {
            return;
        }

        Object[] pdus = (Object[]) bundle.get("pdus");
        if (pdus == null || pdus.length == 0) {
            return;
        }

        String format = bundle.getString("format");
        StringBuilder bodyBuilder = new StringBuilder();
        String sender = "";

        for (Object pdu : pdus) {
            SmsMessage message;
            if (format != null) {
                message = SmsMessage.createFromPdu((byte[]) pdu, format);
            } else {
                message = SmsMessage.createFromPdu((byte[]) pdu);
            }
            if (message == null) {
                continue;
            }
            if (TextUtils.isEmpty(sender)) {
                sender = message.getDisplayOriginatingAddress();
            }
            bodyBuilder.append(message.getMessageBody());
        }

        String body = bodyBuilder.toString().trim();
        if (TextUtils.isEmpty(body) || !looksLikeBankSms(body)) {
            return;
        }

        JSObject event = new JSObject();
        event.put("channel", "sms");
        event.put("packageName", "android.telephony.sms");
        event.put("title", TextUtils.isEmpty(sender) ? "银行短信" : sender);
        event.put("text", body);
        event.put("postedAt", System.currentTimeMillis());
        event.put("eventId", "sms:" + sender + ":" + System.currentTimeMillis() + ":" + UUID.randomUUID());
        AutoAccountingPlugin.emitPaymentEvent(event);
    }

    private static boolean looksLikeBankSms(String text) {
        String normalized = text.toLowerCase();
        boolean hasMoney = normalized.contains("元")
            || normalized.contains("￥")
            || normalized.contains("¥")
            || normalized.matches(".*\\d+\\.\\d{2}.*");
        boolean hasAction = normalized.contains("支出")
            || normalized.contains("收入")
            || normalized.contains("消费")
            || normalized.contains("支付")
            || normalized.contains("入账")
            || normalized.contains("到账")
            || normalized.contains("扣款")
            || normalized.contains("转账")
            || normalized.contains("余额");
        return hasMoney && hasAction;
    }
}
