import { Platform } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { API_URL, api } from '@/lib/api'
import { getStoredSession } from '@/lib/storage'

const EXT: Record<string, { ext: string; mime: string; uti?: string }> = {
  pdf: { ext: 'pdf', mime: 'application/pdf', uti: 'com.adobe.pdf' },
  docx: { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', uti: 'org.openxmlformats.wordprocessingml.document' },
  doc: { ext: 'doc', mime: 'application/msword', uti: 'com.microsoft.word.doc' },
  txt: { ext: 'txt', mime: 'text/plain', uti: 'public.plain-text' },
}
const KIND_EXT: Record<string, string> = { pdf: 'pdf', doc: 'docx', text: 'txt' }

/** downloadAsync never gives up by itself, so a stalled connection left the button spinning. */
async function download(url: string, to: string, token: string) {
  const task = FileSystem.createDownloadResumable(url, to, { headers: { Authorization: `Bearer ${token}` } })
  let slow = false
  const timer = setTimeout(() => { slow = true; void task.cancelAsync().catch(() => {}) }, 90_000)
  try {
    const res = await task.downloadAsync()
    if (res) return res
  } catch { /* told below */ } finally {
    clearTimeout(timer)
  }
  throw new Error(slow ? 'The download is taking too long. Check your connection and try again.' : 'Could not download the file. Check your connection and try again.')
}

/**
 * Download a template or guide from Resources and open the share sheet, so it can be opened
 * in a PDF/Word app, saved to Files or sent on WhatsApp. Needs the app sign-in (same rule as
 * downloads on the website).
 */
export async function shareResourceFile(r: { title: string; kind: string; ext?: string | null; downloadPath: string }) {
  if (Platform.OS === 'web') throw new Error('Downloads are available in the app.')
  await api('/me') // refreshes the sign-in token if it has expired
  const session = await getStoredSession()
  if (!session?.token) throw new Error('Please sign in to download templates.')

  const ext = r.ext || KIND_EXT[r.kind] || 'pdf'
  const t = EXT[ext] ?? { ext, mime: 'application/octet-stream' }
  const name = `${r.title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'xcel360-resource'}.${t.ext}`
  const res = await download(`${API_URL}${r.downloadPath}`, `${FileSystem.cacheDirectory}${name}`, session.token)
  if (res.status !== 200) {
    await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {})
    throw new Error(res.status === 401 ? 'Please sign in again.' : 'Could not download this file. Please try again.')
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.')
  await Sharing.shareAsync(res.uri, { mimeType: t.mime, dialogTitle: name, UTI: t.uti })
}

/**
 * Download a draft as a real Word (.docx) or PDF file from the server and open the phone's
 * share sheet, so the student can save it to Files, send it on WhatsApp or attach it to an email.
 */
export async function shareDraftFile(draftId: string, title: string, format: 'pdf' | 'docx') {
  if (Platform.OS === 'web') throw new Error('Downloads are available in the app.')
  await api('/me') // refreshes the sign-in token if it has expired
  const session = await getStoredSession()
  if (!session?.token) throw new Error('Please sign in again.')

  const name = `${title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'xcel360-draft'}.${format}`
  const target = `${FileSystem.cacheDirectory}${name}`
  const res = await download(`${API_URL}/api/mobile/v1/drafts/${draftId}/export?format=${format}`, target, session.token)
  if (res.status !== 200) throw new Error('Could not create the file. Please try again.')

  const mimeType = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.')
  await Sharing.shareAsync(res.uri, { mimeType, dialogTitle: name, UTI: format === 'pdf' ? 'com.adobe.pdf' : 'org.openxmlformats.wordprocessingml.document' })
}
