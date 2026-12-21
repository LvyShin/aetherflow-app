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

import java.io.IOException;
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
    public void getReviewConsent(PluginCall call) {
        call.resolve(DevicePaymentReview.consent(getContext()));
    }

    @PluginMethod
    public void setReviewConsent(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("enabled"))) {
            saveConsent(call, false, false);
            return;
        }
        boolean sms = Boolean.TRUE.equals(call.getBoolean("sms"));
        String scope = sms
            ? "读取短信权限涵盖整个收件箱，仅筛选服务号码交易短信。通知仅核对待处理队列及当前通知栏中的支付通知。"
            : "仅核对待处理队列及当前通知栏中的支付通知，不读取短信收件箱。";
        // 系统可能合并授予短信权限；读取权限不是自动写账授权。
        mainHandler.post(() -> new AlertDialog.Builder(getActivity())
            .setTitle("在此设备开启自动对账补录？")
            .setMessage("开启后、进入自动记账页或应用回到前台时，在本机核对前天零点至今的已开启来源。"
                + scope + "可信且无冲突的漏记将直接写入账本，无需逐笔确认。同额疑似重复、无法确定的交易需人工核实。"
                + "不上传、不修改已有流水。可随时关闭自动扫描，已补录流水不会撤销。")
            .setNegativeButton("取消", (dialog, which) -> call.reject("已取消自动对账"))
            .setOnCancelListener(dialog -> call.reject("已取消自动对账"))
            .setPositiveButton("同意并自动补录", (dialog, which) -> {
                if (sms && getPermissionState("smsHistory") != PermissionState.GRANTED) {
                    requestPermissionForAlias("smsHistory", call, "autoReviewPermissionCallback");
                } else {
                    saveConsent(call, true, sms);
                }
            }).show());
    }

    @PermissionCallback
    private void autoReviewPermissionCallback(PluginCall call) {
        if (getPermissionState("smsHistory") != PermissionState.GRANTED) {
            call.reject("未获读取短信权限，未开启自动对账。可关闭短信来源后仅开启通知对账。");
            return;
        }
        saveConsent(call, true, true);
    }

    private void saveConsent(PluginCall call, boolean enabled, boolean sms) {
        try {
            call.resolve(DevicePaymentReview.save(getContext(), enabled, sms));
        } catch (IOException | RuntimeException error) {
            call.reject("未能保存本机对账授权，请重试");
        }
    }

    @PluginMethod
    public void scanRecentPayments(PluginCall call) {
        getBridge().execute(() -> {
            try {
                call.resolve(DevicePaymentReview.scan(getContext(), call.getArray("channels", new JSArray())));
            } catch (RuntimeException error) {
                call.reject("本机对账不可用，请检查自动对账授权");
            }
        });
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
                call.resolve(BankSmsReconciliation.read(getContext().getContentResolver(), System.currentTimeMillis()));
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
