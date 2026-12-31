import * as Crypto from 'expo-crypto'
import { ApiError, apiBody, post } from '@/lib/api'
import type { DraftCheck } from '@/lib/types'

export interface GenerateResult { text: string; checks?: DraftCheck[]; draftId: string | null; credits: number | null; truncated?: boolean }

export const newRequestId = () => Crypto.randomUUID()

/**
 * Ask for a draft. If the connection drops while it is being written, ask again with the same id:
 * the server then returns that draft and does not charge a second time.
 */
export async function writeDraft(body: Record<string, unknown>, requestId: string): Promise<GenerateResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await apiBody<GenerateResult>('/tools/generate', post({ ...body, requestId }))
    } catch (e) {
      const again = e instanceof ApiError && (e.lost || e.code === 'STILL_WRITING')
      if (!again) throw e
      if (attempt === 4) throw new Error('We lost the connection before your draft arrived. Tap the button again to get it. You will not be charged twice.')
      await new Promise((r) => setTimeout(r, attempt * 2000))
    }
  }
}
