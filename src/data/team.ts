/**
 * The team shown on the About page.
 * Photo: a cut-out with a transparent background (like the founder's), saved in
 * public/brand/team/ as .webp or .png, head and shoulders, about 900px wide.
 * On the live site the section stays hidden until all seven have a photo.
 */
export interface TeamMember {
  name: string
  role: string
  photo: string | null
}

export const TEAM: TeamMember[] = [
  { name: 'Alabi Johnson', role: 'Founder', photo: '/brand/founder-alabi-johnson.webp' },
  { name: 'Team member 2', role: 'Role goes here', photo: null },
  { name: 'Team member 3', role: 'Role goes here', photo: null },
  { name: 'Team member 4', role: 'Role goes here', photo: null },
  { name: 'Team member 5', role: 'Role goes here', photo: null },
  { name: 'Team member 6', role: 'Role goes here', photo: null },
  { name: 'Team member 7', role: 'Role goes here', photo: null },
]

export const TEAM_READY = TEAM.every((m) => m.photo)
