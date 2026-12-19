package app.aetherflow.wallet;

import org.junit.Test;

import java.util.Calendar;
import java.util.GregorianCalendar;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class PaymentSignalsTest {
    @Test
    public void historyStartsAtLocalMidnightTwoDaysEarlier() {
        Calendar end = new GregorianCalendar(2027, Calendar.JANUARY, 1, 23, 59, 59);
        Calendar start = new GregorianCalendar(2026, Calendar.DECEMBER, 30);
        assertEquals(start.getTimeInMillis(), BankSmsReconciliation.startOfWindow(end.getTimeInMillis()));
    }

    @Test
    public void acceptsBankReceiptsOnly() {
        assertTrue(PaymentSignals.acceptsSms("+8695555", "【招商银行】尾号1234卡快捷支付1,234.56元，余额3000元"));
        assertTrue(PaymentSignals.acceptsSms("95588", "您尾号1234卡转入人民币18.50"));
        assertTrue(PaymentSignals.acceptsSms("10612345678", "【测试银行】您的储蓄卡扣费￥25.00"));
        assertFalse(PaymentSignals.acceptsSms("95588", "验证码123456，您正在支付100元"));
        assertFalse(PaymentSignals.acceptsSms("13800000000", "【测试银行】支出200元"));
        assertFalse(PaymentSignals.acceptsSms("10612345678", "下单实付10元"));
        assertFalse(PaymentSignals.acceptsSms("95588", "可用余额1000元"));
    }

    @Test
    public void extractsReceiptFieldsWithoutChatHistory() {
        assertEquals("支付金额：¥12.34\n商户：测试商户",
            PaymentSignals.receiptLines(new String[]{"支付金额：¥12.34", "商户：测试商户", "查看详情"}));
        assertEquals("新消息", PaymentSignals.receiptLines(new String[]{"前一条100元", "新消息"}));
        assertEquals("", PaymentSignals.receiptLines(null));
    }

    @Test
    public void filtersChatAndVerificationCodes() {
        assertFalse(PaymentSignals.acceptsNotification("wechat", "群聊", "已支付100元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "微信", "你收到一条消息"));
        assertFalse(PaymentSignals.acceptsNotification("alipay", "支付宝", "付款码 123456"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信支付", "收到转账18.50元"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信", "微信支付：转账成功18.50元"));
        for (String channel : new String[]{"alipay", "unionpay", "jd", "taobao", "meituan", "douyin"}) {
            assertTrue(PaymentSignals.acceptsNotification(channel, "订单通知", "订单实付¥31.50"));
        }
    }
}
