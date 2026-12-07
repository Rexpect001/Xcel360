import * as ImagePicker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { api, post } from '@/lib/api'

/**
 * Lets the student pick a photo (system photo picker, cropped square), shrinks
 * it to 512px and saves it to their account. Returns the new URL, or null if
 * they cancelled. Throws ApiError on upload failure.
 */
export async function pickAndUploadAvatar(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  })
  if (picked.canceled || !picked.assets?.[0]?.uri) return null

  const rendered = await ImageManipulator.manipulate(picked.assets[0].uri).resize({ width: 512 }).renderAsync()
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true })
  if (!saved.base64) throw new Error('Could not read that photo. Please try another.')

  const r = await api<{ image: string }>('/me/avatar', post({ image: saved.base64 }))
  return r.image
}

export async function removeAvatar(): Promise<void> {
  await api('/me/avatar', { method: 'DELETE' })
}
