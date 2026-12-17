/**
 * DEFAULT content for the /impact page. Admins edit the live copy at
 * /admin/impact (stored in SiteSetting "impact"); this file is only used until
 * the first save, or if the stored copy cannot be read.
 *
 * The Foundation's track record: every programme, event and award.
 *
 * Only entries with `verified: true` appear on the public /impact page. An entry
 * is verified when its figures come from a record we hold (database, payment
 * records) or were confirmed by the founder from the Foundation's own books -
 * `source` says which. For grant applications, founder-confirmed figures still
 * need receipts; the evidence workbook tracks those.
 *
 * Money is kept as numbers (lower bounds: "over N200,000" is 200000) so the page
 * can total it. Live figures (members, certificates, 2026 registrations) and
 * upcoming events are read from the database on the page itself.
 */

export type TrackKind = 'cohort' | 'competition' | 'webinar' | 'award' | 'platform' | 'support'
export const TRACK_KINDS: TrackKind[] = ['cohort', 'competition', 'webinar', 'award', 'platform', 'support']

export interface TrackFigure {
  label: string
  value: string
}

export interface TrackWinner {
  place: string
  name: string
  project: string
  institution: string
  prize: string
}

export interface TrackEntry {
  id: string
  kind: TrackKind
  title: string
  /** ISO date (start date for multi-week programmes). */
  date: string
  endDate?: string
  /** Shown in place of the date when only the year or month is known, e.g. '2025'. */
  dateText?: string
  summary: string
  figures?: TrackFigure[]
  winners?: TrackWinner[]
  /** Total spent on this activity in naira, lower bound. */
  costNaira?: number
  /** The part of costNaira paid to students as prizes or awards. */
  prizesNaira?: number
  link?: string
  /** Flyer / poster image URLs (uploaded from /admin/impact). The first is the cover. */
  flyers?: string[]
  verified: boolean
  source?: string
  todo?: string
}

const FOUNDER = "Founder's records"

export const TRACK_RECORD: TrackEntry[] = [
  {
    id: 'cohort-1',
    kind: 'cohort',
    title: 'Cohort 1: Scholarship Mentorship Programme',
    figures: [{ label: 'Participants', value: '100' }],
    date: '2023-06-01',
    endDate: '2023-08-31',
    summary: 'Our first mentorship cohort: finding the right scholarships and writing statements of purpose.',
    costNaira: 30000,
    verified: true,
    source: `Programmes table (dates); ${FOUNDER} (cost)`,
    todo: 'Founder: participant list to collect for grant evidence.',
  },
  {
    id: 'webinar-a-z',
    kind: 'webinar',
    title: 'A-Z of Fully Funded Scholarship Application',
    date: '2023-11-25',
    summary: 'A public webinar walking students through a full scholarship application, start to finish.',
    costNaira: 120000,
    verified: true,
    source: `Events table; ${FOUNDER} (publicity and logistics)`,
  },
  {
    id: 'cohort-2',
    kind: 'cohort',
    title: 'Cohort 2: Scholarship Mentorship Programme',
    figures: [{ label: 'Participants', value: '50+' }],
    date: '2024-01-15',
    endDate: '2024-04-15',
    summary: 'CVs, reference letters and one-on-one coaching for each mentee.',
    costNaira: 30000,
    verified: true,
    source: `Programmes table (dates); ${FOUNDER} (cost)`,
    todo: 'Founder: participant list to collect for grant evidence.',
  },
  {
    id: 'cohort-3',
    kind: 'cohort',
    title: 'Cohort 3: Scholarship Mentorship Programme',
    figures: [{ label: 'Participants', value: '50+' }],
    date: '2024-09-01',
    endDate: '2024-11-30',
    summary: 'Full application reviews and interview preparation.',
    costNaira: 30000,
    verified: true,
    source: `Programmes table (dates); ${FOUNDER} (cost)`,
    todo: 'Founder: participant list to collect for grant evidence.',
  },
  {
    id: 'cohort-4',
    kind: 'cohort',
    title: 'Cohort 4: Scholarship Mentorship Programme',
    figures: [{ label: 'Participants', value: '50+' }],
    date: '2025-01-01',
    dateText: '2025',
    summary: 'Our fourth mentorship cohort.',
    costNaira: 30000,
    verified: true,
    source: FOUNDER,
    todo: 'Founder confirmed it ran in 2025. Exact months still to add.',
  },
  {
    id: 'webinar-roadmap',
    kind: 'webinar',
    title: 'Roadmap to Fully Funded Scholarship Opportunities',
    date: '2024-12-22',
    summary: 'A panel of five speakers, scholars and professionals, on planning a path to a funded degree abroad.',
    figures: [{ label: 'Speakers', value: '5' }],
    costNaira: 200000,
    verified: true,
    source: `Events table (speakers); ${FOUNDER} (publicity, design, logistics)`,
  },
  {
    id: 'best-graduating-2025',
    kind: 'award',
    title: 'Best Graduating Student Award, Federal University Oye-Ekiti',
    date: '2025-06-01',
    dateText: '2025',
    summary: 'A cash prize from Xcel360 to the best graduating student.',
    costNaira: 100000,
    prizesNaira: 100000,
    verified: true,
    source: FOUNDER,
    todo: 'Exact date, department, recipient (with consent) and transfer receipt.',
  },
  {
    id: 'own-your-narrative',
    kind: 'competition',
    title: 'Own Your Narrative: Webinar Series & Poster Presentation',
    date: '2025-07-06',
    summary:
      'A webinar series on telling your story well in applications, interviews and careers, with a poster presentation competition and cash prizes for the winners.',
    // N300,000 prizes and volunteers + N160,000 publicity and logistics.
    costNaira: 460000,
    verified: true,
    source: `Events table; ${FOUNDER} (N300k prizes and volunteers, N160k event costs)`,
    todo: 'Split of the N300,000 between prizes and volunteers (winner recalled as N150,000); entries, judges, winners.',
  },
  {
    id: 'king-fahd',
    kind: 'webinar',
    title: 'King Fahd Scholarship Info Session',
    date: '2025-11-29',
    summary: 'An information session on the King Fahd University scholarship, led by a current scholar.',
    verified: true,
    source: 'Events table',
  },
  {
    id: 'platform-launch',
    kind: 'platform',
    title: 'Xcel360 platform and Android app',
    date: '2026-02-26',
    summary:
      'The free website and Android app: verified scholarships, jobs and internships, deadline reminders, profile matching and application-writing tools.',
    figures: [
      { label: 'Website build', value: '$1,500+' },
      { label: 'Mobile app build', value: '\u20a6800,000+' },
    ],
    // $1,500-1,600 for the website, about N1.5m at the time, plus N800,000 for the app.
    costNaira: 2300000,
    verified: true,
    source: `Users table (first account 26 Feb 2026); ${FOUNDER} (build costs)`,
  },
  {
    id: 'best-graduating-2026',
    kind: 'award',
    title: 'Best Graduating Student Award, Federal University Oye-Ekiti',
    date: '2026-06-26',
    summary: 'For the second year, a cash prize from Xcel360 to the best graduating student.',
    costNaira: 100000,
    prizesNaira: 100000,
    verified: true,
    source: FOUNDER,
    todo: 'Department, recipient (with consent) and transfer receipt.',
  },
  {
    id: 'ai-webinar-2026',
    kind: 'webinar',
    title: "Leveraging AI in Today's World",
    date: '2026-06-28',
    summary:
      'Our largest webinar so far, and the first where every participant received a verifiable certificate of participation.',
    figures: [
      { label: 'Registered', value: '473' },
      { label: 'Certificates issued', value: '473' },
    ],
    verified: true,
    source: 'Event registrations and certificates tables',
  },
  {
    id: 'poster-2026',
    kind: 'competition',
    title: '2026 AI Poster Presentation Competition',
    date: '2026-04-23',
    endDate: '2026-07-25',
    summary:
      'Students presented research on AI in today\u2019s world. Entries went through judged poster review, then a live presentation finale on 25 July 2026.',
    figures: [
      { label: 'Students registered', value: '459' },
      { label: 'Entries', value: '40' },
      { label: 'Judges', value: '13' },
      { label: 'Prize money paid', value: '\u20a6225,000' },
    ],
    winners: [
      {
        place: 'First',
        name: 'Michael Omijie',
        project: 'Pocket Legal AI: Making Nigerian Contract Law Accessible to Everyone',
        institution: 'University of Benin',
        prize: '\u20a6100,000',
      },
      {
        place: 'Second',
        name: 'Joshua Adebayo Oluwasegun',
        project: 'Digital Twin of a 6-DOF Robotic Arm',
        institution: 'Federal University Oye-Ekiti',
        prize: '\u20a675,000',
      },
      {
        place: 'Third',
        name: 'Bayonle Ibrahim Adeniyi',
        project: 'Biomass Derived Carbon Quantum Dots',
        institution: 'Federal University Oye-Ekiti',
        prize: '\u20a650,000',
      },
    ],
    link: 'https://edifier.thexcel360.com',
    // N225,000 prizes + N260,000-300,000 volunteers and logistics.
    costNaira: 485000,
    prizesNaira: 225000,
    verified: true,
    source: `Edifier portal; payment records (prizes, 30 Jul 2026); ${FOUNDER} (volunteers, logistics)`,
  },
  {
    id: 'cv-sop-reviews',
    kind: 'support',
    title: 'CV and statement of purpose reviews',
    date: '2025-01-01',
    dateText: '2025 to date',
    summary:
      'Volunteer reviewers read and corrected students\u2019 CVs and statements of purpose, and every document was put through an AI-writing and plagiarism check before submission.',
    figures: [{ label: 'Documents checked', value: '100+' }],
    // N100,000 volunteer reviewers + N90,000 AI and plagiarism checking service.
    costNaira: 190000,
    verified: true,
    source: FOUNDER,
    todo: 'Started 2025, still running. Receipts for the checking service.',
  },
  {
    id: 'passport-sponsorship',
    kind: 'support',
    title: 'International passport sponsorship',
    date: '2023-01-01',
    dateText: '2023',
    summary:
      'Many scholarships need a passport before you can apply or travel. We paid for international passports for students who could not afford one.',
    figures: [{ label: 'Students sponsored', value: '2' }],
    verified: true,
    source: FOUNDER,
    todo: 'Month, cost per passport, students (with consent), receipts.',
  },
  {
    id: 'clarity-zone-2026',
    kind: 'webinar',
    title: 'Clarity Zone, in collaboration',
    date: '2026-12-27',
    summary: 'A live webinar run in collaboration with Clarity Zone on getting clear about your next step: study, work or research.',
    link: '/ClarityZone',
    verified: true,
    source: 'Event registrations table',
  },
]

/** Headline figures that are not the sum of the entries. Blank = work it out from live data. */
export interface ImpactHeadline {
  /** Total event registrations shown; when blank, pastEventRegistrations + live 2026 registrations. */
  eventRegistrations: number | null
  /** Registrations for events before 2026, run on Zoom and Google Forms. */
  pastEventRegistrations: number
  /** Shown in place of the number of cohort entries, when more cohorts ran than are listed. */
  cohorts: number | null
  alumniStudents: number
  alumniValueUsd: number
  alumniPeriod: string
  /** Show what each activity cost, and the total. */
  showCosts: boolean
}

export interface ImpactContent {
  headline: ImpactHeadline
  entries: TrackEntry[]
}

export const DEFAULT_IMPACT: ImpactContent = {
  headline: {
    eventRegistrations: 2800,
    pastEventRegistrations: 2000,
    cohorts: 4,
    alumniStudents: 3,
    alumniValueUsd: 500000,
    alumniPeriod: '2024 to 2025',
    showCosts: true,
  },
  entries: TRACK_RECORD,
}
