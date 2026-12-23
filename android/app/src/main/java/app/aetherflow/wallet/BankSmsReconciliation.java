package app.aetherflow.wallet;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.Telephony.Sms;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.Calendar;

/** 仅在手动确认或本机已授权的对账中使用，不写实时队列，不修改已读状态。 */
final class BankSmsReconciliation {
    private static final int MAX_EVENTS = 500;
    private static final String[] COLUMNS = { Sms.ADDRESS, Sms.DATE, Sms.DATE_SENT, Sms.BODY };
    private static final String SMS_URI = "content://sms";
    // 先在系统收件箱限定时间和服务号码，再与实时接收共用筛选逻辑。
    private static final String FILTER = "date >= ? AND date <= ? AND ("
        + "address LIKE '9%' OR address LIKE '10%' OR address LIKE '+869%' OR address LIKE '+8610%' "
        + "OR address LIKE '869%' OR address LIKE '8610%' OR address LIKE '%银行%' "
        + "OR address LIKE '%农信%' OR address LIKE '%信用社%' OR address LIKE '%支付%' "
        + "OR address LIKE '%银联%' OR address LIKE '%财付通%' OR address LIKE '%云闪付%' "
        + "OR address IN ('招行','工行','建行','中行','农行','交行','邮储'))";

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

    static JSObject read(ContentResolver resolver, long now) {
        long start = startOfWindow(now);
        JSArray events = new JSArray();
        boolean truncated = false;
        String[] args = { Long.toString(start), Long.toString(now) };
        Cursor rows = queryInbox(resolver, Sms.Inbox.CONTENT_URI, FILTER, args);
        // 部分厂商收件箱查询为空时，改读系统短信表中的收件记录。
        if (rows == null || rows.getCount() == 0) {
            if (rows != null) rows.close();
            rows = queryInbox(resolver, Uri.parse(SMS_URI), "type = 1 AND " + FILTER, args);
        }
        try (Cursor inbox = rows) {
            if (inbox == null) throw new IllegalStateException("系统未返回短信记录");
            boolean sawRow = false;
            while (inbox.moveToNext()) {
                sawRow = true;
                String sender = stringColumn(inbox, Sms.ADDRESS);
                long received = longColumn(inbox, Sms.DATE);
                long sent = longColumn(inbox, Sms.DATE_SENT);
                if (sender == null || received < start || received > now || (sent > 0 && sent < start)) continue;
                String body = stringColumn(inbox, Sms.BODY);
                if (body == null || !PaymentSignals.acceptsSms(sender, body)) continue;
                if (events.length() == MAX_EVENTS) {
                    truncated = true;
                    break;
                }
                events.put(SmsPaymentReceiver.paymentEvent(sender, body.trim(), sent, received));
            }
            // 过滤后没有交易短信是正常的；收件箱本身不可见时不能当成没有漏记。
            if (!sawRow && events.length() == 0 && !inboxVisible(resolver)) {
                throw new IllegalStateException("系统未返回短信记录");
            }
        }
        JSObject result = new JSObject();
        result.put("events", events);
        result.put("truncated", truncated);
        result.put("end", now);
        return result;
    }

    private static Cursor queryInbox(ContentResolver resolver, Uri uri, String filter, String[] args) {
        try {
            return resolver.query(uri, COLUMNS, filter, args, "date DESC");
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private static boolean inboxVisible(ContentResolver resolver) {
        try (Cursor probe = resolver.query(Sms.Inbox.CONTENT_URI, new String[]{ Sms._ID }, null, null, "date DESC")) {
            if (probe != null && probe.moveToFirst()) return true;
        } catch (RuntimeException ignored) {
            // 继续探测系统短信表。
        }
        try (Cursor probe = resolver.query(Uri.parse(SMS_URI), new String[]{ Sms._ID }, "type = 1", null, "date DESC")) {
            return probe != null && probe.moveToFirst();
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    /** 厂商可能忽略投影并返回完整行，必须按列名读取，不能假定列序号。 */
    private static String stringColumn(Cursor rows, String column) {
        int index = rows.getColumnIndex(column);
        return index < 0 || rows.isNull(index) ? null : rows.getString(index);
    }

    private static long longColumn(Cursor rows, String column) {
        int index = rows.getColumnIndex(column);
        return index < 0 || rows.isNull(index) ? 0 : rows.getLong(index);
    }
}
