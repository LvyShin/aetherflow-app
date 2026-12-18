import { describe, expect, it } from 'vitest'
import { describeAiAction, extractAiAction, isWriteAiAction } from './ai_actions'

describe('extractAiAction', () => {
  it('parses action block and cleans reply text', () => {
    const raw = [
      '建议尽快安排维保，并去车主页核对里程。',
      '```aether-action',
      '{"type":"open_vehicle_maint"}',
      '```',
    ].join('\n')

    const result = extractAiAction(raw)
    expect(result.cleanText).toContain('建议尽快安排维保')
    expect(result.action).toEqual({ type: 'open_vehicle_maint' })
  })

  it('parses select_vehicle action', () => {
    const result = extractAiAction(
      '切换查看昂科威费用。\n```aether-action\n{"type":"select_vehicle","vehicleName":"昂科威"}\n```',
    )
    expect(result.action).toEqual({ type: 'select_vehicle', vehicleName: '昂科威' })
  })

  it('parses create_transaction action', () => {
    const result = extractAiAction(
      [
        '已解析为支出。',
        '```aether-action',
        '{"type":"create_transaction","amountYuan":32,"flowType":"EXPENSE","merchant":"星巴克"}',
        '```',
      ].join('\n'),
    )
    expect(result.action).toEqual({
      type: 'create_transaction',
      amountYuan: 32,
      flowType: 'EXPENSE',
      merchant: '星巴克',
      remark: undefined,
      accountName: undefined,
      date: undefined,
    })
    expect(isWriteAiAction(result.action!)).toBe(true)
    expect(describeAiAction(result.action!)).toContain('星巴克')
  })

  it('parses create_fuel_log action', () => {
    const result = extractAiAction(
      '```aether-action\n{"type":"create_fuel_log","vehicleName":"昂科威","totalYuan":320,"unitPriceYuan":8,"linkExpense":true}\n```',
    )
    expect(result.action).toMatchObject({
      type: 'create_fuel_log',
      vehicleName: '昂科威',
      totalYuan: 320,
      unitPriceYuan: 8,
      linkExpense: true,
    })
  })

  it('parses create_maintenance_log action', () => {
    const result = extractAiAction(
      '```aether-action\n{"type":"create_maintenance_log","vehicleName":"昂科威","itemsSummary":"更换机油","costYuan":680}\n```',
    )
    expect(result.action).toMatchObject({
      type: 'create_maintenance_log',
      vehicleName: '昂科威',
      itemsSummary: '更换机油',
      costYuan: 680,
      linkExpense: true,
    })
  })

  it('rejects create_transaction without amount', () => {
    const result = extractAiAction(
      '```aether-action\n{"type":"create_transaction","merchant":"星巴克"}\n```',
    )
    expect(result.action).toBeNull()
  })
})
