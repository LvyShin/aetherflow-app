package app.aetherflow.wallet;

import java.text.Normalizer;
import java.util.regex.Pattern;

/** 入队前只做来源和敏感信息筛选，金额、收支方向交由统一解析器判断。 */
final class PaymentSignals {
    private static final Pattern ACTION = Pattern.compile(
        "支付|付款|收款|实付|实收|消费|支出|收入|扣款|扣收|扣费|扣划|代扣|交易|转账|转帐|转入|转出|"
        + "汇入|汇出|入账|入帐|到账|到帐|存入|取款|取现|提现|退款|退回|退货|退还|还款|收钱|工资发放|红包|购货|刷卡|扣除"
    );
    private static final Pattern SENSITIVE = Pattern.compile("验证码|校验码|动态码|动态密码|短信密码|授权码|安全码|付款码(?!支付成功)|提货码|取件码|\\bOTP\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern BANK_NUMBER = Pattern.compile("(?:95\\d{3,}|96\\d{3,}|106\\d{4,})");
    private static final Pattern BANK_SERVICE = Pattern.compile("955(?:55|88|33|99|66|80|59|08|11|61|28|77|58|68|95)|96[0-9]{3}");
    private static final Pattern BANK_CONTEXT = Pattern.compile("银行|信用社|农信|招行|工行|建行|中行|农行|交行|邮储|信用卡|借记卡|储蓄卡|尾号|卡号|账户|账号|余额");
    private static final Pattern WECHAT_SOURCE = Pattern.compile("微信支付|微信收款|微信转账|微信红包|收款助手|支付凭证|零钱通|微信商家助手");
    private static final Pattern RECEIPT_FIELDS = Pattern.compile("^(?:支付金额|付款金额|交易金额|实付|商户|收款方|交易单号|支付方式|交易时间|退款金额|到账金额|支付时间)");

    private PaymentSignals() {}

    static boolean acceptsNotification(String channel, String title, String text) {
        String combined = title + " " + text;
        if (SENSITIVE.matcher(combined).find() || !ACTION.matcher(combined).find()) return false;
        // 普通微信聊天中提到金额或“转账”不能当作支付凭证。
        if ("wechat".equals(channel)) {
            return WECHAT_SOURCE.matcher(title).find()
                || (title.isEmpty() || title.equals("微信")) && (
                    text.matches("(?s)^(?:\\[\\d+条\\]\\s*)?(微信支付|微信收款助手|微信转账|收款助手|微信红包|\\[微信转账\\])[:：\\s]?.*")
                    || text.matches("(?s)^(支付成功|转账成功|收到转账|收款到账|退款成功|已支付)[:：\\s¥￥\\d].*"));
        }
        return true;
    }

    static boolean acceptsSms(String sender, String body) {
        String number = sender.replaceFirst("^\\+?86", "").replaceAll("[\\s-]", "");
        String text = Normalizer.normalize(body, Normalizer.Form.NFKC);
        if (SENSITIVE.matcher(text).find() || !ACTION.matcher(text).find()) return false;
        if (!BANK_NUMBER.matcher(number).matches() && !sender.contains("银行")) return false;
        if (!BANK_SERVICE.matcher(number).matches() && !BANK_CONTEXT.matcher(text).find() && !sender.contains("银行")) return false;
        return text.matches("(?s).*\\d.*");
    }

    /** 明细卡片的金额可能不在最后一行，普通会话的多条历史消息不能拼起来记账。 */
    static String receiptLines(CharSequence[] lines) {
        if (lines == null || lines.length == 0) return "";
        StringBuilder fields = new StringBuilder();
        for (CharSequence line : lines) {
            if (line == null) continue;
            String text = line.toString().trim();
            if (RECEIPT_FIELDS.matcher(text).find()) fields.append(text).append('\n');
        }
        if (fields.length() > 0) return fields.toString().trim();
        CharSequence last = lines[lines.length - 1];
        return last == null ? "" : last.toString().trim();
    }
}
