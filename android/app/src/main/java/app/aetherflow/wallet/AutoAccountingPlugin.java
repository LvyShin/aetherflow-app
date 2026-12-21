package app.aetherflow.wallet;

import android.Manifest;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;

@CapacitorPlugin(
    name = "AutoAccounting",
    permissions = {
        @Permission(
            alias = "sms",
            strings = { Manifest.permission.RECEIVE_SMS }
        ),
        @Permission(
            alias = "smsHistory",
            strings = { Manifest.permission.READ_SMS }
        )
    }
)
public class AutoAccountingPlugin extends Plugin {
    private static volatile AutoAccountingPlugin instance;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile boolean debugMode;

    @Override
    public void load() {
        instance = this;
        PaymentListenerConnection.reconnect(getContext());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        PaymentListenerConnection.reconnect(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) {
            instance = null;
        }
        super.handleOnDestroy();
    }

    public static void emitPaymentEvent(Context context, JSObject event) {
        PaymentEventStore.append(context, event);
        AutoAccountingPlugin plugin = instance;
        if (plugin != null) {
            // 仅唤醒 JS；冷启动、恢复和实时通知统一从持久队列读取。
            plugin.mainHandler.post(() -> {
                if (instance == plugin) plugin.notifyListeners("paymentAvailable", new JSObject());
            });
        }
    }

    @PluginMethod
    public void getPendingEvents(PluginCall call) {
        JSONArray pending = PaymentEventStore.pending(getContext());
        JSArray events = new JSArray();
        for (int i = 0; i < pending.length(); i++) {
            JSONObject raw = pending.optJSONObject(i);
            if (raw != null) {
                events.put(PaymentEventStore.toJsObject(raw));
            }
        }
        JSObject result = new JSObject();
        result.put("events", events);
        call.resolve(result);
    }

    @PluginMethod
    public void finishEvent(PluginCall call) {
        String id = call.getString("eventId");
        String outcome = call.getString("outcome");
        if (TextUtils.isEmpty(id) || outcome == null
            || !outcome.matches("inserted|duplicate|disabled|channelDisabled|unsupported|unparsed|failed")) {
            call.reject("支付事件或处理状态无效");
            return;
        }
        PaymentEventStore.finish(getContext(), id, outcome);
        call.resolve();
    }

    private void addPermissions(JSObject result) {
        result.put("notificationAccess", PaymentListenerConnection.granted(getContext()));
        result.put("connected", PaymentListenerConnection.connected());
        result.put("reconnecting", PaymentListenerConnection.reconnecting());
        result.put("smsPermission", hasSmsPermission());
        result.put("blockedChannels", findBlockedChannels());
    }

    @PluginMethod
    public void getAccountingPermissions(PluginCall call) {
        JSObject result = new JSObject();
        addPermissions(result);
        call.resolve(result);
    }

    @PluginMethod
    public void setDebugMode(PluginCall call) {
        debugMode = Boolean.TRUE.equals(call.getBoolean("enabled"));
        call.resolve();
    }

    private boolean checkDebug(PluginCall call) {
        if (debugMode) return true;
        call.reject("请先长按设置页版本号开启本次调试");
        return false;
    }

    @PluginMethod
    public void getDiagnostics(PluginCall call) {
        if (!checkDebug(call)) return;
        JSObject result = PaymentEventStore.diagnostics(getContext());
        addPermissions(result);
        call.resolve(result);
    }

    private JSArray findBlockedChannels() {
        JSArray blocked = new JSArray();
        if (Build.VERSION.SDK_INT < 33) return blocked;
        PackageManager manager = getContext().getPackageManager();
        for (Map.Entry<String, String> entry : PaymentNotificationListener.PRIMARY_PACKAGES.entrySet()) {
            try {
                manager.getApplicationInfo(entry.getValue(), PackageManager.ApplicationInfoFlags.of(0));
                if (manager.checkPermission(Manifest.permission.POST_NOTIFICATIONS, entry.getValue())
                    == PackageManager.PERMISSION_DENIED) {
                    blocked.put(entry.getKey());
                }
            } catch (PackageManager.NameNotFoundException | SecurityException ignored) {
                // 未安装或系统不允许查询，不能推断为通知被禁用。
            }
        }
        return blocked;
    }

    @PluginMethod
    public void openChannelSettings(PluginCall call) {
        String packageName = PaymentNotificationListener.PRIMARY_PACKAGES.get(call.getString("channel"));
        if (packageName == null || Build.VERSION.SDK_INT < 26) {
            call.reject("请在系统设置中管理该应用的通知");
            return;
        }
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("请在系统设置中管理该应用的通知");
        }
    }

    @PluginMethod
    public void reconnectListener(PluginCall call) {
        mainHandler.post(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || !PaymentListenerConnection.granted(getContext())) {
                call.reject("请在系统设置中重新开启通知使用权");
                return;
            }
            PaymentListenerConnection.reconnect(getContext());
            call.resolve();
        });
    }

    @PluginMethod
    public void testListener(PluginCall call) {
        Context context = getContext().getApplicationContext();
        mainHandler.post(() -> {
            if (checkDebug(call)) ListenerProbe.send(context, call);
        });
    }

    @PluginMethod
    public void testSamples(PluginCall call) {
        if (!checkDebug(call)) return;
        try {
            JSObject result = new JSObject();
            result.put("samples", PaymentSamples.check());
            call.resolve(result);
        } catch (org.json.JSONException error) {
            call.reject("无法生成本地自检样例");
        }
    }

    @PluginMethod
    public void openNotificationAccessSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void requestSmsPermission(PluginCall call) {
        if (hasSmsPermission()) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("sms", call, "smsPermissionCallback");
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void reviewBankSms(PluginCall call) {
        // 即使 Android 将短信权限合并授予，也必须逐次获得用户确认。
        mainHandler.post(() -> new AlertDialog.Builder(getActivity())
            .setTitle("核对近三天短信？")
            .setMessage("系统的读取权限涵盖短信收件箱。本次仅在本机筛选前天零点至今服务号码发送的收支短信，不上传、不标为已读，也不会直接写入账本。")
            .setNegativeButton("取消", (dialog, which) -> call.reject("已取消短信对账"))
            .setOnCancelListener(dialog -> call.reject("已取消短信对账"))
            .setPositiveButton("同意并核对", (dialog, which) -> {
                if (getPermissionState("smsHistory") == PermissionState.GRANTED) {
                    historyPermissionCallback(call);
                } else {
                    requestPermissionForAlias("smsHistory", call, "historyPermissionCallback");
                }
            }).show());
    }

    @PermissionCallback
    private void historyPermissionCallback(PluginCall call) {
        if (getPermissionState("smsHistory") != PermissionState.GRANTED) {
            call.reject("未获得读取短信权限，可改用本地账单文件对账");
            return;
        }
        getBridge().execute(() -> {
            try {
                call.resolve(BankSmsReconciliation.read(getContext().getContentResolver()));
            } catch (RuntimeException error) {
                call.reject("系统无法读取短信，请检查权限或改用账单文件");
            }
        });
    }

    private boolean hasSmsPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECEIVE_SMS)
            == PackageManager.PERMISSION_GRANTED;
    }

}
