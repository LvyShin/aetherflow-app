package app.aetherflow.wallet;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.text.TextUtils;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.concurrent.ConcurrentLinkedQueue;

@CapacitorPlugin(
    name = "AutoAccounting",
    permissions = {
        @Permission(
            alias = "sms",
            strings = {
                Manifest.permission.RECEIVE_SMS,
                Manifest.permission.READ_SMS
            }
        )
    }
)
public class AutoAccountingPlugin extends Plugin {
    private static final String EVENT_PAYMENT = "paymentDetected";
    private static AutoAccountingPlugin instance;
    private static final ConcurrentLinkedQueue<JSObject> pendingEvents = new ConcurrentLinkedQueue<>();

    @Override
    public void load() {
        instance = this;
        flushPendingEvents();
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) {
            instance = null;
        }
        super.handleOnDestroy();
    }

    public static void emitPaymentEvent(JSObject event) {
        if (instance != null) {
            instance.notifyListeners(EVENT_PAYMENT, event);
            return;
        }
        pendingEvents.offer(event);
        while (pendingEvents.size() > 50) {
            pendingEvents.poll();
        }
    }

    private void flushPendingEvents() {
        JSObject event;
        while ((event = pendingEvents.poll()) != null) {
            notifyListeners(EVENT_PAYMENT, event);
        }
    }

    @PluginMethod
    public void checkNotificationAccess(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", isNotificationServiceEnabled());
        call.resolve(result);
    }

    @PluginMethod
    public void openNotificationAccessSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void checkSmsPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasSmsPermission());
        call.resolve(result);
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

    private boolean hasSmsPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECEIVE_SMS)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isNotificationServiceEnabled() {
        String flat = Settings.Secure.getString(
            getContext().getContentResolver(),
            "enabled_notification_listeners"
        );
        if (TextUtils.isEmpty(flat)) {
            return false;
        }
        ComponentName expected = new ComponentName(getContext(), PaymentNotificationListener.class);
        String expectedFlattened = expected.flattenToString();
        String expectedShort = expected.flattenToShortString();
        for (String enabled : flat.split(":")) {
            if (expectedFlattened.equals(enabled) || expectedShort.equals(enabled)) {
                return true;
            }
            ComponentName parsed = ComponentName.unflattenFromString(enabled);
            if (parsed != null
                && parsed.getPackageName().equals(expected.getPackageName())
                && parsed.getClassName().equals(expected.getClassName())) {
                return true;
            }
        }
        return false;
    }
}
