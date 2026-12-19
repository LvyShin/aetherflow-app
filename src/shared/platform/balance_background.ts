import { readonly, ref } from 'vue'

// 图片是本机外观偏好，不随账本备份、导出或 AI 上下文传递。
const storageKey = 'aetherflow:balance-background'
const maxBytes = 12 * 1024 * 1024
const maxWidth = 1200

function readBackground(): string {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved?.startsWith('data:image/jpeg;base64,') ? saved : ''
  } catch {
    return ''
  }
}

const background = ref(readBackground())
export const balanceBackground = readonly(background)

function saveBackground(value: string): void {
  try {
    if (value) localStorage.setItem(storageKey, value)
    else localStorage.removeItem(storageKey)
  } catch {
    throw new Error('无法保存背景，请检查本机可用存储空间或浏览器存储权限')
  }
  background.value = value
}

export function resetBalanceBackground(): void {
  saveBackground('')
}

export async function setBalanceBackground(file: File): Promise<void> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 JPG、PNG 或 WebP 图片')
  }
  if (file.size > maxBytes) throw new Error('图片请勿超过 12 MB')

  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => { throw new Error('无法读取这张图片，请更换图片') })
    // 只保留卡片需要的横向区域，重新编码以移除原始照片的定位等元数据。
    const width = Math.min(image.naturalWidth, image.naturalHeight * 2)
    const height = width / 2
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(width, maxWidth)
    canvas.height = Math.max(1, Math.round(canvas.width / 2))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前设备无法处理图片')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2,
      width, height, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', 0.84)
    if (!data.startsWith('data:image/jpeg;base64,')) throw new Error('图片处理失败，请重试')
    saveBackground(data)
  } finally {
    URL.revokeObjectURL(url)
  }
}
