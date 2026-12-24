package app.aetherflow.wallet;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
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
        + "\\[(?:微信)?转账\\]|"
        + "(?:扫二维码付款|扫码付款|二维码付款|付款成功|支付成功|转账成功|转账完成|收到转账|收款到账|退款成功|已支付|"
        + "对方已收款|对方已收钱|你已收款|已存入零钱|转账-转给)(?=[:,。!\\s¥\\d]|人民币|成功|$))"
    );
    private static final Pattern WECHAT_TRANSFER_PENDING = Pattern.compile(
        "请(?:确认)?收款|请查收|请收下|等待对方|待(?:接收|领取|确认|收款)|尚未收款|向[你您]转账"
    );
    private static final Pattern WECHAT_TRANSFER_OFFICIAL = Pattern.compile(
        "\\[(?:微信)?转账\\]|微信转账|转账-转给|对方已收款|对方已收钱|你已收款|已存入零钱|转账金额"
    );
    private static final Pattern WECHAT_TRANSFER_DONE = Pattern.compile(
        "对方已收款|对方已收钱|已被(?:接收|领取)|你已收款|已存入零钱|转账成功|转账完成|收款到账|转账-转给"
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

    /**
     * 微信会话通知的标题经常是「微信」，真正的支付来源在发送者或展开标题里。
     * 联系人姓名不能替换标题，否则「转账成功」回执会被当成普通聊天丢掉。
     */
    static String resolveWechatTitle(String title, String expandedTitle, String sender) {
        String current = title == null ? "" : title;
        String expanded = expandedTitle == null ? "" : expandedTitle;
        String from = sender == null ? "" : sender;
        if (!isWechatApp(current)) return current.isEmpty() ? expanded : current;
        if (isWechatSource(from)) return from;
        if (isWechatSource(expanded)) return expanded;
        return current;
    }

    /**
     * 联系人会话里的已完成转账回执提升为微信支付标题，解析器才能入账。
     * 普通聊天、待收款和没有官方转账标记的「转账成功」仍保持原标题。
     */
    static String promoteWechatTitle(String rawTitle, String resolvedTitle, String text) {
        if (isWechatSource(resolvedTitle) || !isCompletedWechatTransfer(text)) return resolvedTitle;
        if (isWechatApp(resolvedTitle) || isConversationTitle(rawTitle)) return "微信支付";
        return resolvedTitle;
    }

    static String promoteWechatText(String rawTitle, String sender, String text) {
        if (!isCompletedWechatTransfer(text)) return text;
        String peer = conversationPeer(rawTitle, sender);
        String body = text == null ? "" : text;
        if (peer.isEmpty() || body.contains(peer) || body.contains("转给") || body.contains("来自")) return body;
        return (isIncomingWechatTransfer(body) ? "收到转账，来自" : "转账完成，转给") + peer + "\n" + body;
    }

    static boolean isCompletedWechatTransfer(String text) {
        String body = normalize(text == null ? "" : text);
        if (body.isEmpty() || !body.matches("(?s).*\\d.*")) return false;
        if (WECHAT_TRANSFER_PENDING.matcher(body).find()) return false;
        return WECHAT_TRANSFER_OFFICIAL.matcher(body).find() && WECHAT_TRANSFER_DONE.matcher(body).find();
    }

    static boolean acceptsNotification(String channel, String title, String text) {
        String combined = normalize(title + " " + text);
        if (SENSITIVE.matcher(combined).find() || !ACTION.matcher(combined).find()) return false;
        // 普通微信聊天中提到金额或“转账”不能当作支付凭证。
        if ("wechat".equals(channel)) {
            return isWechatSource(title)
                || isWechatApp(title) && (WECHAT_RECEIPT.matcher(normalize(text)).find()
                    || isCompletedWechatTransfer(text))
                || isCompletedWechatTransfer(text);
        }
        return true;
    }

    private static boolean isConversationTitle(String title) {
        String value = title == null ? "" : title;
        return !value.isEmpty() && !isWechatApp(value) && !isWechatSource(value);
    }

    private static boolean isIncomingWechatTransfer(String text) {
        String body = normalize(text);
        return (body.contains("你已收款") || body.contains("已存入零钱") || body.contains("收款到账"))
            && !body.contains("对方已收");
    }

    private static String conversationPeer(String rawTitle, String sender) {
        if (isConversationTitle(rawTitle)) return rawTitle.trim();
        if (isConversationTitle(sender)) return sender.trim();
        return "";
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

    /** 折叠后的多笔成交要逐条保留；不能只拿最后一行，否则前一笔金额会把后一笔挡掉。 */
    static List<String> paymentReceipts(CharSequence[] lines, String combined) {
        LinkedHashSet<String> receipts = new LinkedHashSet<>();
        if (lines != null) {
            for (CharSequence line : lines) {
                String text = line == null ? "" : line.toString().trim();
                if (looksLikeReceiptLine(text)) receipts.add(text);
            }
        }
        if (receipts.size() < 2 && combined != null) {
            for (String line : combined.split("\\r?\\n")) {
                String text = line.trim();
                if (looksLikeReceiptLine(text)) receipts.add(text);
            }
        }
        return new ArrayList<>(receipts);
    }

    static boolean looksLikeReceiptLine(String text) {
        String value = normalize(text == null ? "" : text);
        if (value.isEmpty() || SENSITIVE.matcher(value).find() || !value.matches("(?s).*\\d.*")) return false;
        if (value.matches(".*\\d+条(?:新?消息)?.*") && !ACTION.matcher(value).find()) return false;
        return ACTION.matcher(value).find();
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
