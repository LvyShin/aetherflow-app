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
    public void acceptsServiceReceiptsOnly() {
        assertTrue(PaymentSignals.acceptsSms("+8695555", "【招商银行】尾号1234卡快捷支付1,234.56元，余额3000元"));
        assertTrue(PaymentSignals.acceptsSms("95588", "您尾号1234卡转入人民币18.50"));
        assertTrue(PaymentSignals.acceptsSms("10612345678", "【测试银行】您的储蓄卡扣费￥25.00"));
        assertFalse(PaymentSignals.acceptsSms("95588", "验证码123456，您正在支付100元"));
        assertFalse(PaymentSignals.acceptsSms("13800000000", "【测试银行】支出200元"));
        assertFalse(PaymentSignals.acceptsSms("10612345678", "下单实付10元"));
        assertFalse(PaymentSignals.acceptsSms("95588", "可用余额1000元"));
        assertTrue(PaymentSignals.acceptsSms("+8610612345678", "【支付平台】收款到账56.78元"));
        assertTrue(PaymentSignals.acceptsSms("10086", "【中国移动】套餐已扣费18.00元"));
        assertTrue(PaymentSignals.acceptsSms("95188", "【支付宝】您已支付25.00元"));
        assertTrue(PaymentSignals.acceptsSms("106123456", "【商户平台】退款成功12.34元"));
        assertFalse(PaymentSignals.acceptsSms("13800000000", "【支付宝】您已支付25.00元"));
        assertFalse(PaymentSignals.acceptsSms("106123456", "验证码123456，您已支付25.00元"));
        assertTrue(PaymentSignals.acceptsSms("95599",
            "【中国农业银行】您尾号1234账户12月21日20:45向微信转账完成微信支付交易人民币-1200.00，余额390.44，详见掌银。"));
        assertTrue(PaymentSignals.acceptsSms("95599",
            "【中国农业银行】微信支付微信转账于12月21日00:33向您尾号1234账户完成财付通交易人民币10.00，余额147.44，详见掌银。"));
    }

    @Test
    public void separatesWechatReceiptsFromChatAcrossProfiles() {
        for (String title : new String[]{"微信", "微信2", "微信（分身）", "微信·双开", "微信 2", "微信2 （微信分身）"}) {
            assertEquals("微信", PaymentSignals.paymentLabel("wechat", title));
            assertTrue(PaymentSignals.acceptsNotification("wechat", title, "微信支付：扫二维码付款80.00元"));
            assertTrue(PaymentSignals.acceptsNotification("wechat", title, "转账成功，转账金额：¥200.00"));
            assertFalse(PaymentSignals.acceptsNotification("wechat", title, "同事：已支付200元"));
        }
        assertEquals("微信支付:已支付2.50元", PaymentSignals.paymentLabel("wechat", "[分身] 微信支付：已支付2.50元"));
        assertEquals("付款金额:2.50元", PaymentSignals.paymentLabel("wechat", "付款金额：2.50元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "同事", "微信支付：扫二维码付款80元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "微信支付", "支付验证码123456，金额20元"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "【分身】微信", "[2条] 微信支付助手：实付80元"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信（双开）", "【微信支付】转账成功200元"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "扫码付款", "付款金额：¥80.00"));
    }

    @Test
    public void keepsEachCollapsedPaymentReceipt() {
        assertEquals(
            java.util.Arrays.asList("已支付¥3.00", "已支付¥5.00"),
            PaymentSignals.paymentReceipts(
                new String[]{"已支付¥3.00", "已支付¥5.00"},
                "已支付¥3.00\n已支付¥5.00"));
        assertEquals("95599", SmsPaymentReceiver.normalizeSender("+86 95599"));
        assertEquals("95599", SmsPaymentReceiver.normalizeSender("95599"));
        String body = "【中国农业银行】微信支付微信转账于12月24日08:11向您尾号1234账户完成财付通交易人民币10.00";
        String live = SmsPaymentReceiver.smsEventId("95599", body);
        String review = SmsPaymentReceiver.smsEventId("+86 95599", body);
        String later = SmsPaymentReceiver.smsEventId("95599", body + "，余额110.00");
        assertEquals(live, review);
        assertFalse(live.equals(later));
    }

    @Test
    public void extractsReceiptFieldsWithoutChatHistory() {
        assertEquals("交易类型：转账\n交易金额：¥200.00\n交易状态：转账完成",
            PaymentSignals.receiptLines(new String[]{"交易类型：转账", "交易金额：¥200.00", "交易状态：转账完成"}));
        assertTrue(PaymentSignals.acceptsNotification("alipay", "资金提醒", "已转给测试商户12元"));
        assertEquals("支付金额：¥12.34\n商户：测试商户",
            PaymentSignals.receiptLines(new String[]{"支付金额：¥12.34", "商户：测试商户", "查看详情"}));
        assertEquals("新消息", PaymentSignals.receiptLines(new String[]{"前一条100元", "新消息"}));
        assertEquals("新消息", PaymentSignals.receiptLines(new String[]{"支付金额：100元", "新消息"}));
        assertEquals("", PaymentSignals.receiptLines(null));
    }

    @Test
    public void filtersChatAndVerificationCodes() {
        assertFalse(PaymentSignals.acceptsNotification("wechat", "群聊", "已支付100元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "微信", "你收到一条消息"));
        assertFalse(PaymentSignals.acceptsNotification("alipay", "支付宝", "付款码 123456"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信支付", "收到转账18.50元"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信", "微信支付：转账成功18.50元"));
        assertEquals("微信", PaymentSignals.resolveWechatTitle("微信", "", "测试房东"));
        assertEquals("微信支付", PaymentSignals.resolveWechatTitle("微信", "", "微信支付"));
        assertEquals("微信支付", PaymentSignals.resolveWechatTitle("微信", "微信支付", "测试房东"));
        assertTrue(PaymentSignals.acceptsNotification("wechat",
            PaymentSignals.resolveWechatTitle("微信", "", "测试房东"), "转账成功，转账金额：¥200.00"));
        assertFalse(PaymentSignals.acceptsNotification("wechat",
            PaymentSignals.resolveWechatTitle("微信", "", "测试房东"), "测试房东：我向你转账200元了"));
        assertTrue(PaymentSignals.isCompletedWechatTransfer("对方已收款，转账金额：¥1200.00"));
        assertTrue(PaymentSignals.isCompletedWechatTransfer("[转账]对方已收款1200.00元"));
        assertTrue(PaymentSignals.isCompletedWechatTransfer("你已收款，转账金额：¥20.00，已存入零钱"));
        assertFalse(PaymentSignals.isCompletedWechatTransfer("[转账]请收款1200.00元"));
        assertFalse(PaymentSignals.isCompletedWechatTransfer("测试房东：我向你转账200元了"));
        assertFalse(PaymentSignals.isCompletedWechatTransfer("转账成功200元"));
        assertEquals("微信支付", PaymentSignals.promoteWechatTitle("测试房东", "测试房东",
            "对方已收款，转账金额：¥1200.00"));
        assertEquals("微信支付", PaymentSignals.promoteWechatTitle("微信", "微信",
            "[转账]对方已收款1200.00元"));
        assertEquals("测试房东", PaymentSignals.promoteWechatTitle("测试房东", "测试房东",
            "[转账]请收款1200.00元"));
        assertEquals("转账完成，转给测试房东\n对方已收款，转账金额：¥1200.00",
            PaymentSignals.promoteWechatText("测试房东", "测试房东", "对方已收款，转账金额：¥1200.00"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "测试房东",
            "对方已收款，转账金额：¥1200.00"));
        assertTrue(PaymentSignals.acceptsNotification("wechat", "微信",
            "[转账]对方已收款1200.00元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "测试房东",
            "[转账]请收款1200.00元"));
        assertFalse(PaymentSignals.acceptsNotification("wechat", "测试房东",
            "转账成功200元"));
        for (String channel : new String[]{"alipay", "unionpay", "jd", "taobao", "meituan", "douyin"}) {
            assertTrue(PaymentSignals.acceptsNotification(channel, "订单通知", "订单实付¥31.50"));
        }
    }
}
