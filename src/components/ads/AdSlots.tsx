'use client'

import { createContext, useContext } from 'react'

/**
 * AdSense unit slot ids, read on the server at request time (see adSlotsFromEnv in lib/ads.ts)
 * and handed to the ad components here. NEXT_PUBLIC_* values are baked in at build time and the
 * Docker build never receives them, so slots set on the container would otherwise never reach
 * the browser.
 */
export type AdSlotMap = Partial<Record<string, string>>

const AdSlotsContext = createContext<AdSlotMap>({})

export function AdSlotsProvider({ slots, children }: { slots: AdSlotMap; children: React.ReactNode }) {
  return <AdSlotsContext.Provider value={slots}>{children}</AdSlotsContext.Provider>
}

export const useAdSlots = () => useContext(AdSlotsContext)
