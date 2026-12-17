import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { isNativePlatform } from '../../../shared/platform/native_runtime'

export async function downloadTextFile(
  fileName: string,
  content: string,
  mimeType: string,
): Promise<void> {
  if (!isNativePlatform()) {
    downloadInBrowser(fileName, content, mimeType)
    return
  }

  const result = await Filesystem.writeFile({
    path: fileName,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })

  await Share.share({
    title: fileName,
    text: '以太记账导出文件',
    url: result.uri,
    dialogTitle: '分享或保存备份',
  })
}

export async function readTextFile(file: File): Promise<string> {
  return file.text()
}

function downloadInBrowser(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
