import { parseYuanTextToCents } from '../../../shared/utils/money'

/** 解析账单金额，返回整数分 */
export function parseBillAmount(value: unknown): number | null {
  return parseYuanTextToCents(value)
}
