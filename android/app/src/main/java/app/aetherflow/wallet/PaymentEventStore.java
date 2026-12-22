package app.aetherflow.wallet;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * 将支付通知/短信事件持久化，避免 App 在后台或 JS 尚未监听时丢事件。
 */
public final class PaymentEventStore {
    private static final String TAG = "AetherFlowAuto";
    private static final String PREFS = "aetherflow_auto_accounting";
    private static final String KEY_EVENTS = "pending_payment_events";
    private static final String KEY_RESULTS = "recent_payment_results";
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
    private static String source(String channel, boolean otherProfile) {
        return "source." + channel + (otherProfile ? ".other." : ".local.");
    }

    private static SharedPreferences.Editor signal(Context context, String channel, String reason, boolean otherProfile) {
        String prefix = "sms".equals(channel) ? "sms" : "notification";
        String key = source(channel, otherProfile);
        long now = System.currentTimeMillis();
        return prefs(context).edit()
            .putLong(key + "at", now)
            .putString(key + "reason", reason)
            .putLong(prefix + "At", now)
            .putString(prefix + "Channel", channel)
            .putString(prefix + "Reason", reason);
    }

    static synchronized void filtered(Context context, String channel, String reason, boolean otherProfile) {
        signal(context, channel, reason, otherProfile).apply();
    }

    /** 仅留最近三天内的处理结果，不记录聊天、短信原文、金额或事件标识。 */
    private static JSONArray recentResults(SharedPreferences store, JSONObject event, String outcome) {
        JSONArray rows = new JSONArray();
        long now = System.currentTimeMillis();
        long start = BankSmsReconciliation.startOfWindow(now);
        if (event != null && event.optLong("postedAt") >= start) {
            JSObject row = new JSObject();
            row.put("at", event.optLong("postedAt"));
            row.put("channel", event.optString("channel"));
            row.put("otherProfile", event.optBoolean("otherProfile"));
            row.put("outcome", outcome);
            rows.put(row);
        }
        try {
            JSONArray previous = new JSONArray(store.getString(KEY_RESULTS, "[]"));
            for (int i = 0; i < previous.length() && rows.length() < MAX_EVENTS; i++) {
                JSONObject row = previous.optJSONObject(i);
                if (row != null && row.optLong("at") >= start) rows.put(row);
            }
            if (event == null && rows.length() != previous.length()) {
                store.edit().putString(KEY_RESULTS, rows.toString()).apply();
            }
        } catch (JSONException ignored) {
            // 诊断记录损坏不影响支付队列。
        }
        return rows;
    }

    static synchronized void append(Context context, JSObject event) {
        JSONArray events = pending(context);
        String channel = event.optString("channel", "unknown");
        boolean otherProfile = event.optBoolean("otherProfile");
        String key = source(channel, otherProfile);
        SharedPreferences.Editor editor = signal(context, channel, "captured", otherProfile);
        while (events.length() >= MAX_EVENTS) {
            JSONObject removed = events.optJSONObject(0);
            if (removed != null) {
                String lostKey = source(removed.optString("channel"), removed.optBoolean("otherProfile"));
                if (removed.optString("eventId").equals(prefs(context).getString(lostKey + "lastId", ""))) {
                    editor.putString(lostKey + "outcome", "evicted");
                }
            }
            editor.putLong("overflowAt", System.currentTimeMillis());
            events.remove(0);
        }
        events.put(event);
        editor.putLong(key + "capturedAt", System.currentTimeMillis())
            .putString(key + "lastId", event.optString("eventId"))
            .putString(key + "outcome", "pending")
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
                editor.putString(KEY_RESULTS, recentResults(store, event, outcome).toString());
            }
            if (id.equals(store.getString("lastId", ""))) {
                editor.putString("outcome", outcome);
            }
            String key = source(event.optString("channel"), event.optBoolean("otherProfile"));
            if (id.equals(store.getString(key + "lastId", ""))) {
                editor.putString(key + "outcome", outcome);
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
        result.put("overflowAt", store.getLong("overflowAt", 0));
        result.put("recentResults", recentResults(store, null, null));
        JSArray sources = new JSArray();
        List<String> channels = new ArrayList<>(PaymentNotificationListener.PRIMARY_PACKAGES.keySet());
        channels.add("sms");
        for (String channel : channels) {
            for (boolean other : new boolean[]{false, true}) {
                String key = source(channel, other);
                if (!store.contains(key + "at")) continue;
                JSObject row = new JSObject();
                row.put("channel", channel);
                row.put("otherProfile", other);
                row.put("at", store.getLong(key + "at", 0));
                row.put("reason", store.getString(key + "reason", "none"));
                row.put("capturedAt", store.getLong(key + "capturedAt", 0));
                row.put("outcome", store.getString(key + "outcome", "none"));
                sources.put(row);
            }
        }
        result.put("sources", sources);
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
