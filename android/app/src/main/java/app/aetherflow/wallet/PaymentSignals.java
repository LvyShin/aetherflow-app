package app.aetherflow.wallet;

import java.text.Normalizer;
import java.util.regex.Pattern;

/** 入队前只做来源和敏感信息筛选，金额、收支方向交由统一解析器判断。 */
final class PaymentSignals {
    private static final Pattern ACTION = Pattern.compile(
        "支付|付款|收款|实付|实收|消费|支出|收入|扣款|扣收|扣费|扣划|代扣|交易|转账|转给|转入|转出|"
        + "汇入|汇出|入账|来账|到账|存入|存现|支取|取款|取现|提现|退款|退回|退货|退还|还款|收钱|工资发放|工资代发|代发工资|红包|购货|刷卡|扣除"
    );
    private static final Pattern SENSITIVE = Pattern.compile("验证码|校验码|动态码|动态密码|动态口令|短信密码|授权码|安全码|付款码(?!支付成功)|提货码|取件码|\\bOTP\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern SERVICE_NUMBER = Pattern.compile("(?:9[56]\\d{3,}|106\\d{3,}|100(?:00|10|86|99)\\d*)");
    private static final Pattern BANK_SERVICE = Pattern.compile("955(?:55|88|33|99|66|80|59|08|11|61|28|77|58|68|95)|96[0-9]{3}");
    private static final Pattern SERVICE_NAME = Pattern.compile("银行|信用社|农信|招行|工行|建行|中行|农行|交行|邮储|微信支付|支付宝|财付通|银联|云闪付|京东支付|抖音支付|美团支付");
    private static final Pattern RECEIPT = Pattern.compile(
        "信用卡|借记卡|储蓄卡|尾号|卡号|账户|账号|已(?:支付|付款|扣款|扣费|收款|到账|入账|转入|转出)|"
        + "(?:支付|付款|扣款|扣费|收款|转账|退款)成功|退款到账|收款到账|工资发放|工资代发|代发工资|收入|支出|转入|转出|汇入|汇出|【[^】]+】.*实付"
    );
    private static final Pattern WECHAT_SOURCE = Pattern.compile("微信支付|微信收款|微信转账|微信红包|收款助手|支付凭证|零钱通|微信商家助手|^(?:扫二维码付款|扫码付款|二维码付款|转账成功|付款成功|支付成功|转账凭证)$");
    private static final String PREFIX = "(?:[\\[【(](?:\\d+条(?:新?消息)?|分身|双开|应用分身)[\\]】)]\\s*)*";
    private static final String WECHAT_ALIAS = "微信(?:\\s*\\d+)?(?:[·(\\s-]*(?:微信)?(?:分身|双开|应用分身|多开)\\d*\\)?)?";
    private static final Pattern WECHAT_APP = Pattern.compile(PREFIX + WECHAT_ALIAS);
    private static final Pattern WECHAT_PREFIX = Pattern.compile("^" + PREFIX + "(?=微信|收款助手|支付凭证)");
    private static final Pattern WECHAT_LABEL = Pattern.compile("^" + WECHAT_ALIAS + "(?=:|$)");
    private static final Pattern WECHAT_RECEIPT = Pattern.compile(
        "^" + PREFIX + "(?:[\\[【]?(?:微信支付|微信收款助手|微信转账|收款助手|微信红包|支付凭证)|"
        + "(?:扫二维码付款|扫码付款|二维码付款|付款成功|支付成功|转账成功|转账完成|收到转账|收款到账|退款成功|已支付)(?=[:,。!\\s¥\\d]|人民币|成功))"
    );
    private static final Pattern RECEIPT_FIELDS = Pattern.compile(
        "^(?:支付金额|付款金额|交易金额|转账金额|收款金额|实付|商户|收款方|交易单号|支付方式|交易时间|退款金额|到账金额|支付时间|"
        + "交易类型|交易状态|支付状态|转账状态|付款状态|转账成功|转账完成|已转给|付款成功|支付成功)"
    );

    private PaymentSignals() {}

    private static String normalize(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replaceAll("[\\u200b-\\u200f\\ufeff]", "").replace('帐', '账').trim();
    }

    static boolean isWechatApp(String title) {
        return title.isEmpty() || WECHAT_APP.matcher(normalize(title)).matches();
    }

    /** 只清除来源前缀，不改动交易正文中的商户、金额和单号。 */
    static String paymentLabel(String channel, String value) {
        if (!"wechat".equals(channel)) return value;
        String text = WECHAT_PREFIX.matcher(normalize(value)).replaceFirst("");
        return WECHAT_LABEL.matcher(text).replaceFirst("微信");
    }

    static boolean isWechatSource(String title) {
        return WECHAT_SOURCE.matcher(normalize(title)).find();
    }

    static boolean acceptsNotification(String channel, String title, String text) {
        String combined = normalize(title + " " + text);
        if (SENSITIVE.matcher(combined).find() || !ACTION.matcher(combined).find()) return false;
        // 普通微信聊天中提到金额或“转账”不能当作支付凭证。
        if ("wechat".equals(channel)) {
            return isWechatSource(title)
                || isWechatApp(title) && WECHAT_RECEIPT.matcher(normalize(text)).find();
        }
        return true;
    }

    static boolean acceptsSms(String sender, String body) {
        String number = normalize(sender).replaceAll("[\\s-]", "").replaceFirst("^\\+?86", "");
        String text = normalize(body);
        if (SENSITIVE.matcher(text).find() || !ACTION.matcher(text).find()) return false;
        boolean namedService = SERVICE_NAME.matcher(number).find();
        if (!namedService && !SERVICE_NUMBER.matcher(number).matches()) return false;
        return text.matches("(?s).*\\d.*") && (namedService || BANK_SERVICE.matcher(number).matches()
            || SERVICE_NAME.matcher(text).find() || RECEIPT.matcher(text).find());
    }

    /** 明细卡片的金额可能不在最后一行，普通会话的多条历史消息不能拼起来记账。 */
    static String receiptLines(CharSequence[] lines) {
        if (lines == null || lines.length == 0) return "";
        StringBuilder fields = new StringBuilder();
        for (CharSequence line : lines) {
            if (line == null) continue;
            String text = line.toString().trim();
            if (RECEIPT_FIELDS.matcher(text).find()) {
                fields.append(text).append('\n');
            } else if (!text.isEmpty() && !text.equals("查看详情")) {
                // 后面已经是新消息时，不能沿用之前的金额字段。
                fields.setLength(0);
            }
        }
        if (fields.length() > 0) return fields.toString().trim();
        CharSequence last = lines[lines.length - 1];
        return last == null ? "" : last.toString().trim();
    }
}
