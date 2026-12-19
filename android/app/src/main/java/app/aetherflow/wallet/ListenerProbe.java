package app.aetherflow.wallet;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.getcapacitor.PluginCall;

/** 仅用本应用的静默通知验证系统回调，不模拟支付，也不触碰支付队列。 */
final class ListenerProbe {
    static final String TAG = "aetherflow_listener_probe";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final int TIMEOUT_MS = 6000;
    private static int sequence;
    private static PluginCall pending;

    private ListenerProbe() {}

    static void send(Context context, PluginCall call) {
        if (pending != null) {
            call.reject("自检正在进行");
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if ((Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED)
            || (Build.VERSION.SDK_INT >= 24 && !manager.areNotificationsEnabled())) {
            call.reject("请先允许以太记账发送通知");
            return;
        }
        int id = ++sequence;
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(new NotificationChannel(TAG, "监听自检", NotificationManager.IMPORTANCE_LOW));
                if (manager.getNotificationChannel(TAG).getImportance() == NotificationManager.IMPORTANCE_NONE) {
                    call.reject("请先开启「监听自检」通知类别");
                    return;
                }
            }
            pending = call;
            manager.notify(TAG, id, new NotificationCompat.Builder(context, TAG)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("自动记账监听自检")
                .setContentText("仅测试通知回调，不会生成账单")
                .setSilent(true)
                .setTimeoutAfter(TIMEOUT_MS)
                .build());
            MAIN.postDelayed(() -> {
                if (pending == null || sequence != id) return;
                PluginCall current = pending;
                pending = null;
                manager.cancel(TAG, id);
                current.reject("未收到自检回调，请检查通知类别和通知使用权");
            }, TIMEOUT_MS);
        } catch (RuntimeException error) {
            pending = null;
            call.reject("系统无法发送自检通知");
        }
    }

    static void received(Context context, int id) {
        if (pending == null || sequence != id) return;
        PluginCall current = pending;
        pending = null;
        context.getSystemService(NotificationManager.class).cancel(TAG, id);
        Log.i("AetherFlowAuto", "监听自检已收到系统回调");
        current.resolve();
    }
}
