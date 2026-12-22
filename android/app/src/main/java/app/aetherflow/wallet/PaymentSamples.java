package app.aetherflow.wallet;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 固定的本地样例，仅调用筛选器。不要生成事件标识、写入队列或发送通知。 */
final class PaymentSamples {
    private PaymentSamples() {}

    static JSONArray check() throws JSONException {
        JSONArray rows = new JSONArray();
        add(rows, "sms", "95555", "尾号1234卡消费人民币12.34元，余额500元", -1234);
        add(rows, "sms", "10612345678", "【支付平台】收款到账56.78元", 5678);
        add(rows, "sms", "10612345678", "验证码123456，您正在支付50元", 0);
        add(rows, "wechat", "微信", "微信支付：扫二维码付款8.01元", -801);
        add(rows, "wechat", "微信支付", "转账成功，转账金额：¥20.02", -2002);
        add(rows, "wechat", "微信2", "微信支付：已支付30.03元", -3003);
        add(rows, "wechat", "工作群", "已支付50元", 0);
        add(rows, "alipay", "支付宝", "支付成功，付款金额：¥100.00", -10000);
        add(rows, "unionpay", "云闪付", "尾号1234卡消费人民币52.00元", -5200);
        add(rows, "jd", "京东支付", "实付金额：89.90元", -8990);
        add(rows, "taobao", "淘宝", "订单已支付，支付宝实付30元", -3000);
        add(rows, "meituan", "美团外卖", "微信支付成功15.60元", -1560);
        add(rows, "douyin", "抖音支付", "支付成功，实付80.03元", -8003);
        return rows;
    }

    private static void add(JSONArray rows, String channel, String title, String text, int signedCents)
        throws JSONException {
        boolean accepted = "sms".equals(channel) ? PaymentSignals.acceptsSms(title, text)
            : PaymentSignals.acceptsNotification(channel, title, text);
        rows.put(new JSONObject().put("channel", channel).put("title", title).put("text", text)
            .put("expected", signedCents).put("accepted", accepted));
    }
}
