package app.aetherflow.wallet;

import android.content.ContentResolver;
import android.database.Cursor;
import android.provider.Telephony.Sms;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.Calendar;

/** 仅手动查账使用，不写实时队列，不修改已读状态，也不接受外部查询条件。 */
final class BankSmsReconciliation {
    private static final int MAX_EVENTS = 500;
    private static final String[] COLUMNS = { Sms.ADDRESS, Sms.DATE, Sms.DATE_SENT, Sms.BODY };
    private static final String FILTER = "date >= ? AND date <= ? AND ("
        + "address LIKE '95%' OR address LIKE '96%' OR address LIKE '106%' "
        + "OR address LIKE '+8695%' OR address LIKE '+8696%' OR address LIKE '+86106%' "
        + "OR address LIKE '8695%' OR address LIKE '8696%' OR address LIKE '86106%' "
        + "OR address LIKE '%银行%')";

    private BankSmsReconciliation() {}

    static long startOfWindow(long now) {
        Calendar date = Calendar.getInstance();
        date.setTimeInMillis(now);
        date.add(Calendar.DAY_OF_MONTH, -2);
        date.set(Calendar.HOUR_OF_DAY, 0);
        date.set(Calendar.MINUTE, 0);
        date.set(Calendar.SECOND, 0);
        date.set(Calendar.MILLISECOND, 0);
        return date.getTimeInMillis();
    }

    static JSObject read(ContentResolver resolver) {
        long now = System.currentTimeMillis();
        long start = startOfWindow(now);
        JSArray events = new JSArray();
        boolean truncated = false;
        String[] args = { Long.toString(start), Long.toString(now) };
        try (Cursor rows = resolver.query(Sms.Inbox.CONTENT_URI, COLUMNS, FILTER, args, "date DESC")) {
            if (rows == null) throw new IllegalStateException("系统未返回短信记录");
            while (rows.moveToNext()) {
                String sender = rows.getString(0);
                long received = rows.getLong(1);
                long sent = rows.getLong(2);
                if (sender == null || received < start || received > now || (sent > 0 && sent < start)) continue;
                String body = rows.getString(3);
                if (body == null || !PaymentSignals.acceptsSms(sender, body)) continue;
                if (events.length() == MAX_EVENTS) {
                    truncated = true;
                    break;
                }
                events.put(SmsPaymentReceiver.paymentEvent(sender, body.trim(), sent, received));
            }
        }
        JSObject result = new JSObject();
        result.put("events", events);
        result.put("truncated", truncated);
        result.put("end", now);
        return result;
    }
}
