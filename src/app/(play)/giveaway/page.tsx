import type { Metadata } from 'next'
import Giveaway from './Giveaway'

export const metadata: Metadata = {
  title: 'Giveaway',
  description: 'Answer a few quick scholarship questions, spin the wheel and you could win a gift card. Free, no account needed.',
  alternates: { canonical: '/giveaway' },
}

export default function GiveawayPage() {
  return <Giveaway />
}
