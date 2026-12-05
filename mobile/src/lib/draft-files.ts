import { Platform } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import * as WebBrowser from 'expo-web-browser'
import { API_URL, api } from '@/lib/api'
import { getStoredSession } from '@/lib/storage'

const EXT: Record<string, { ext: string; mime: string; uti?: string }> = {
  pdf: { ext: 'pdf', mime: 'application/pdf', uti: 'com.adobe.pdf' },
  doc: { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', uti: 'org.openxmlformats.wordprocessingml.document' },
  text: { ext: 'txt', mime: 'text/plain', uti: 'public.plain-text' },
}

/**
 * Download a template or guide from Resources (public, no sign-in) and open the share sheet
 * so it can be opened in a PDF/Word app, saved to Files or sent on WhatsApp.
 * Unknown file types and the web preview open in the browser instead.
 */
export async function shareResourceFile(r: { title: string; kind: string; downloadPath: string }) {
  const url = `${API_URL}${r.downloadPath}`
  const t = EXT[r.kind]
  if (Platform.OS === 'web' || !t) {
    await WebBrowser.openBrowserAsync(url)
    return
  }
  const name = `${r.title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'xcel360-resource'}.${t.ext}`
  const res = await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}${name}`)
  if (res.status !== 200) throw new Error('Could not download this file. Please try again.')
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
  const res = await FileSystem.downloadAsync(`${API_URL}/api/mobile/v1/drafts/${draftId}/export?format=${format}`, target, {
    headers: { Authorization: `Bearer ${session.token}` },
  })
  if (res.status !== 200) throw new Error('Could not create the file. Please try again.')

  const mimeType = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.')
  await Sharing.shareAsync(res.uri, { mimeType, dialogTitle: name, UTI: format === 'pdf' ? 'com.adobe.pdf' : 'org.openxmlformats.wordprocessingml.document' })
}
