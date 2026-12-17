import { describe, expect, it } from 'vitest'
import { extractAiAction } from './ai_actions'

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
})
