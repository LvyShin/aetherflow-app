package app.aetherflow.wallet;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 将支付通知/短信事件持久化，避免 App 在后台或 JS 尚未监听时丢事件。
 */
public final class PaymentEventStore {
    private static final String TAG = "AetherFlowAuto";
    private static final String PREFS = "aetherflow_auto_accounting";
    private static final String KEY_EVENTS = "pending_payment_events";
    private static final int MAX_EVENTS = 50;

    private PaymentEventStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static synchronized JSONArray pending(Context context) {
        try {
            return new JSONArray(prefs(context).getString(KEY_EVENTS, "[]"));
        } catch (JSONException error) {
            Log.e(TAG, "本地支付队列格式异常");
            return new JSONArray();
        }
    }

    // 诊断信息只保存来源、时间和状态码，不保留短信号码、通知标题和正文。
    private static SharedPreferences.Editor signal(Context context, String channel, String reason) {
        String prefix = "sms".equals(channel) ? "sms" : "notification";
        return prefs(context).edit()
            .putLong(prefix + "At", System.currentTimeMillis())
            .putString(prefix + "Channel", channel)
            .putString(prefix + "Reason", reason);
    }

    static synchronized void filtered(Context context, String channel, String reason) {
        signal(context, channel, reason).apply();
    }

    static synchronized void append(Context context, JSObject event) {
        JSONArray events = pending(context);
        while (events.length() >= MAX_EVENTS) events.remove(0);
        events.put(event);
        String channel = event.optString("channel", "unknown");
        signal(context, channel, "captured")
            .putString(KEY_EVENTS, events.toString())
            .putLong("capturedAt", System.currentTimeMillis())
            .putString("channel", channel)
            .putString("outcome", "pending")
            .putString("lastId", event.optString("eventId"))
            .apply();
        Log.i(TAG, "已捕获支付事件，来源：" + channel);
    }

    /** 读取不清空；按原始事件标识确认，避免处理期间的新事件被误删。 */
    static synchronized void finish(Context context, String id, String outcome) {
        JSONArray events = pending(context);
        for (int i = 0; i < events.length(); i++) {
            JSONObject event = events.optJSONObject(i);
            if (event == null || !id.equals(event.optString("eventId"))) continue;
            SharedPreferences store = prefs(context);
            SharedPreferences.Editor editor = store.edit();
            if (!"failed".equals(outcome)) {
                events.remove(i);
                editor.putString(KEY_EVENTS, events.toString());
            }
            if (id.equals(store.getString("lastId", ""))) {
                editor.putString("outcome", outcome);
            }
            editor.apply();
            Log.i(TAG, "支付事件处理结果：" + outcome);
            return;
        }
    }

    static synchronized JSObject diagnostics(Context context) {
        SharedPreferences store = prefs(context);
        JSObject result = new JSObject();
        for (String prefix : new String[]{"notification", "sms"}) {
            result.put(prefix + "At", store.getLong(prefix + "At", 0));
            result.put(prefix + "Channel", store.getString(prefix + "Channel", "unknown"));
            result.put(prefix + "Reason", store.getString(prefix + "Reason", "none"));
        }
        result.put("capturedAt", store.getLong("capturedAt", 0));
        result.put("channel", store.getString("channel", "unknown"));
        result.put("outcome", store.getString("outcome", "none"));
        result.put("pendingCount", pending(context).length());
        return result;
    }

    public static JSObject toJsObject(JSONObject raw) {
        JSObject event = new JSObject();
        if (raw == null) {
            return event;
        }
        event.put("channel", raw.optString("channel", "unknown"));
        event.put("packageName", raw.optString("packageName", ""));
        event.put("title", raw.optString("title", ""));
        event.put("text", raw.optString("text", ""));
        event.put("postedAt", raw.optLong("postedAt", System.currentTimeMillis()));
        event.put("eventId", raw.optString("eventId", ""));
        return event;
    }
}
