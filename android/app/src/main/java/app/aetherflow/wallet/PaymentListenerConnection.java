package app.aetherflow.wallet;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.util.Log;

/** 服务与插件在同一进程。只有系统连接回调能将状态设为在线，重启后必须重新确认。 */
final class PaymentListenerConnection {
    private static final String TAG = "AetherFlowAuto";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final long[] RETRY_MS = { 0, 2000, 6000 };
    private static volatile PaymentNotificationListener active;
    private static volatile boolean reconnecting;
    private static Runnable retry;
    private static boolean componentRefreshed;

    private PaymentListenerConnection() {}

    static boolean granted(Context context) {
        ComponentName component = new ComponentName(context, PaymentNotificationListener.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            return context.getSystemService(NotificationManager.class)
                .isNotificationListenerAccessGranted(component);
        }
        String enabled = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (enabled != null) {
            for (String entry : enabled.split(":")) {
                if (component.equals(ComponentName.unflattenFromString(entry))) return true;
            }
        }
        return false;
    }

    static boolean connected() {
        return active != null;
    }

    /** 仅用于已获本机对账授权的通知栏读取，未连接时不主动发起连接。 */
    static PaymentNotificationListener forReview(Context context) {
        return granted(context) && DevicePaymentReview.consent(context).optBoolean("enabled") ? active : null;
    }

    static boolean reconnecting() {
        return reconnecting;
    }

    static void onConnected(PaymentNotificationListener service) {
        active = service;
        stopRetries();
        Log.i(TAG, "通知监听已连接");
    }

    static void onDisconnected(PaymentNotificationListener service) {
        if (active != service) return;
        active = null;
        Log.i(TAG, "通知监听已断开");
        reconnect(service.getApplicationContext());
    }

    private static void stopRetries() {
        if (retry != null) MAIN.removeCallbacks(retry);
        retry = null;
        reconnecting = false;
    }

    /**
     * 部分系统升级覆盖安装后仍保留授权，但重绑请求不会重新枚举组件。
     * 只刷新本应用声明为默认启用的服务，不禁用组件，也不改写系统的授权名单。
     */
    private static void refreshComponent(Context context, ComponentName component) {
        if (componentRefreshed) return;
        componentRefreshed = true;
        PackageManager manager = context.getPackageManager();
        int original = manager.getComponentEnabledSetting(component);
        if (original != PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
            && original != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return;
        int temporary = original == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
            ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DEFAULT;
        manager.setComponentEnabledSetting(component, temporary, PackageManager.DONT_KILL_APP);
        manager.setComponentEnabledSetting(component, original, PackageManager.DONT_KILL_APP);
        Log.i(TAG, "已刷新本应用通知监听组件");
    }

    /** 主线程串行调度；不轮询重绑、不修改用户授权，不持有 Activity。 */
    static void reconnect(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || connected() || reconnecting) return;
        Context app = context.getApplicationContext();
        if (!granted(app)) return;
        reconnecting = true;
        retry = new Runnable() {
            int attempt;

            @Override
            public void run() {
                if (connected() || !granted(app) || attempt == RETRY_MS.length) {
                    stopRetries();
                    return;
                }
                try {
                    ComponentName component = new ComponentName(app, PaymentNotificationListener.class);
                    if (attempt == RETRY_MS.length - 1) refreshComponent(app, component);
                    NotificationListenerService.requestRebind(component);
                    Log.i(TAG, "已请求重连通知监听，第 " + (attempt + 1) + " 次");
                } catch (RuntimeException error) {
                    Log.w(TAG, "系统拒绝重连通知监听", error);
                }
                attempt++;
                MAIN.postDelayed(this, attempt < RETRY_MS.length ? RETRY_MS[attempt] : 3000);
            }
        };
        MAIN.post(retry);
    }
}
