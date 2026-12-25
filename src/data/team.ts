/**
 * The team shown on the About page. Add a person once their photo is ready.
 * Photo: a cut-out with a transparent background, blue-black and white with a white
 * outline like the others, saved in public/brand/team/ as .webp, head and shoulders,
 * about 900px wide. From five people the row starts moving (see TeamSection).
 */
export interface TeamMember {
  name: string
  role: string
  photo: string
}

export const TEAM: TeamMember[] = [
  { name: 'Alabi Johnson', role: 'Founder', photo: '/brand/founder-alabi-johnson.webp' },
  { name: 'Oluwaseun Shodipo', role: 'Co-founder', photo: '/brand/team/oluwaseun-shodipo.webp' },
  { name: 'David Akindoyin', role: 'Admin Coordinator', photo: '/brand/team/david-akindoyin.webp' },
]
