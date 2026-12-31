'use client'

import { askConfirm } from '@/components/ui/AskDialog'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Link from 'next/link'
import {
  User, Globe, BookOpen, Bell, Save, Check, Phone, GraduationCap, Building2, CalendarRange, Award,
  PenLine, X, Mail, Sparkles, ArrowRight, ShieldCheck, Briefcase, Camera, Loader2,
} from 'lucide-react'
import { profileCompleteness } from '@/lib/matching'
import { PICKER_COUNTRIES } from '@/lib/recommender/countries'
import { cn } from '@/lib/utils'
import XcelLoader from '@/components/ui/XcelLoader'
import LoadFailed from '@/components/ui/LoadFailed'

const DEGREE_CLASSES = [
  ['FIRST', 'First Class'], ['SECOND_UPPER', 'Second Class Upper (2:1)'], ['SECOND_LOWER', 'Second Class Lower (2:2)'],
  ['THIRD', 'Third Class'], ['PASS', 'Pass'],
] as const
const ENGLISH = [
  ['ENGLISH_MEDIUM', 'My degree was taught in English'], ['IELTS', 'IELTS'], ['TOEFL', 'TOEFL'], ['DUOLINGO', 'Duolingo'], ['PTE', 'PTE'], ['NONE', 'Not yet'],
] as const
const FUNDING_NEED = [['FULL', 'Fully funded only'], ['PARTIAL_OK', 'Partial funding is fine']] as const
const GENDERS = [['FEMALE', 'Woman'], ['MALE', 'Man'], ['OTHER', 'Other'], ['PREFER_NOT', 'Prefer not to say']] as const
const BIRTH_YEARS = Array.from({ length: 55 }, (_, i) => new Date().getFullYear() - 15 - i)
const JOB_SEEKING = [['JOB', 'A job'], ['INTERNSHIP', 'An internship'], ['BOTH', 'Either'], ['NOT_LOOKING', 'Not looking right now']] as const
const WORK_MODES = [['ANY', 'Any'], ['REMOTE', 'Remote only'], ['ONSITE', 'On-site']] as const
const JOB_LOCATIONS = ['Remote', 'Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Rwanda', 'Egypt', 'United Kingdom', 'United States', 'Canada', 'Germany', 'United Arab Emirates', 'Global']
const labelOf = (list: readonly (readonly [string, string])[], v: string | null) => list.find(([k]) => k === v)?.[1] ?? null

const PROGRAM_LEVELS = ['Undergrad', 'Masters', 'PhD', 'Postdoc']

const DEGREES = [
  'B.Sc', 'B.A', 'B.Eng', 'B.Tech', 'B.Ed', 'LL.B', 'MBBS',
  'HND', 'OND', 'M.Sc', 'M.A', 'M.Eng', 'MBA', 'M.Ed', 'PhD', 'Other',
]

const CURRENT_YEAR = new Date().getFullYear()
const GRAD_YEARS = Array.from({ length: 30 }, (_, i) => CURRENT_YEAR + 8 - i)

const COUNTRIES = [
  'United States', 'United Kingdom', 'Germany', 'Canada', 'Australia',
  'France', 'Netherlands', 'Sweden', 'Norway', 'Japan', 'South Korea',
  'China', 'Singapore', 'New Zealand', 'Switzerland', 'Belgium',
  'Europe (Multiple)', 'Global',
]

const FIELD_TAGS = [
  'Engineering', 'Computer Science', 'Mathematics', 'Physics', 'Chemistry',
  'Biology', 'Medicine', 'Agriculture', 'Environmental Science',
  'Social Sciences', 'Humanities', 'Arts', 'Law', 'Business',
  'Policy', 'International Relations', 'Education', 'Economics',
]

interface ProfileData {
  level: string | null
  targetCountries: string[]
  targetFields: string[]
  courseOfStudy: string | null
  degree: string | null
  graduationYear: number | null
  bio: string | null
  whatsappNumber: string | null
  school: string | null
  department: string | null
  notifyEmail: boolean
  notifyInApp: boolean
  nationality: string | null
  residenceCountry: string | null
  birthYear: number | null
  degreeClass: string | null
  cgpa: number | null
  cgpaScale: number | null
  englishProof: string | null
  workYears: number | null
  fundingNeed: string | null
  gender: string | null
  jobSeeking: string | null
  jobRoles: string[]
  jobSkills: string[]
  jobLocations: string[]
  workMode: string | null
}

const EMPTY: ProfileData = {
  level: null,
  targetCountries: [],
  targetFields: [],
  courseOfStudy: null,
  degree: null,
  graduationYear: null,
  bio: null,
  whatsappNumber: null,
  school: null,
  department: null,
  notifyEmail: true,
  notifyInApp: true,
  nationality: null,
  residenceCountry: null,
  birthYear: null,
  degreeClass: null,
  cgpa: null,
  cgpaScale: null,
  englishProof: null,
  workYears: null,
  fundingNeed: null,
  gender: null,
  jobSeeking: null,
  jobRoles: [],
  jobSkills: [],
  jobLocations: [],
  workMode: null,
}

const inputCls =
  'w-full text-sm text-ink-900 border border-surface-200 rounded-xl pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent bg-white placeholder:text-ink-400'

function chipCls(active: boolean) {
  return `inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border font-medium transition-all ${
    active
      ? 'bg-brand-600 text-white border-brand-600'
      : 'bg-white text-ink-700 border-surface-200 hover:border-brand-400 hover:text-brand-700'
  }`
}

function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: string[]
  selected: string[]
  onChange: (val: string[]) => void
}) {
  const toggle = (item: string) => {
    onChange(selected.includes(item) ? selected.filter((x) => x !== item) : [...selected, item])
  }

  return (
    <div>
      <p className="block text-sm font-medium text-ink-800 mb-2">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((item) => {
          const active = selected.includes(item)
          return (
            <button key={item} type="button" onClick={() => toggle(item)} aria-pressed={active} className={chipCls(active)}>
              {active && <Check className="h-3 w-3" />}
              {item}
            </button>
          )
        })}
      </div>
      {selected.length > 0 && <p className="text-xs text-brand-700 mt-1.5 font-semibold">{selected.length} selected</p>}
    </div>
  )
}

function Card({ icon: Icon, title, hint, children, wide }: {
  icon: typeof User
  title: string
  hint?: string
  children: React.ReactNode
  wide?: boolean
}) {
  return (
    <section className={`dash-panel p-5 sm:p-6 ${wide ? 'lg:col-span-2' : ''}`}>
      <div className="flex items-center gap-2 mb-4">
        <span className="w-8 h-8 bg-brand-50 rounded-lg flex items-center justify-center shrink-0">
          <Icon className="h-4 w-4 text-brand-700" />
        </span>
        <div>
          <h3 className="font-semibold text-ink-900">{title}</h3>
          {hint && <p className="text-xs text-ink-600">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

function Optional() {
  return <span className="text-ink-500 font-normal">(optional)</span>
}

export default function ProfilePage() {
  const { data: session } = useSession()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState<ProfileData>(EMPTY)
  const [form, setForm] = useState<ProfileData>(EMPTY)

  const load = () => {
    setLoading(true)
    setFailed(false)
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (data) {
          const loaded: ProfileData = {
            level: data.level ?? null,
            targetCountries: data.targetCountries ?? [],
            targetFields: data.targetFields ?? [],
            courseOfStudy: data.courseOfStudy ?? null,
            degree: data.degree ?? null,
            graduationYear: data.graduationYear ?? null,
            bio: data.bio ?? null,
            whatsappNumber: data.whatsappNumber ?? null,
            school: data.school ?? null,
            department: data.department ?? null,
            notifyEmail: data.notifyEmail ?? true,
            notifyInApp: data.notifyInApp ?? true,
            nationality: data.nationality ?? null,
            residenceCountry: data.residenceCountry ?? null,
            birthYear: data.birthYear ?? null,
            degreeClass: data.degreeClass ?? null,
            cgpa: data.cgpa ?? null,
            cgpaScale: data.cgpaScale ?? null,
            englishProof: data.englishProof ?? null,
            workYears: data.workYears ?? null,
            fundingNeed: data.fundingNeed ?? null,
            gender: data.gender ?? null,
            jobSeeking: data.jobSeeking ?? null,
            jobRoles: data.jobRoles ?? [],
            jobSkills: data.jobSkills ?? [],
            jobLocations: data.jobLocations ?? [],
            workMode: data.workMode ?? null,
          }
          setForm(loaded)
          setSaved(loaded)
          // A brand-new profile goes straight to the form
          if (profileCompleteness(loaded) === 0 && !loaded.school && !loaded.bio) setEditing(true)
        } else {
          setEditing(true) // signed in, but no profile yet
        }
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        // A CGPA means nothing without its scale
        body: JSON.stringify(form.cgpa != null && !form.cgpaScale ? { ...form, cgpa: null } : form),
      })
      if (!res.ok) throw new Error('Failed to save')
      toast.success('Profile saved. Your matches are updated.')
      setSaved(form)
      setEditing(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      toast.error('Failed to save profile. Try again.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <XcelLoader variant="page" label="Opening your profile" />
  }
  if (failed) return <LoadFailed what="your profile" onRetry={load} />

  const completion = profileCompleteness(saved)
  const name = session?.user?.name ?? 'Your profile'
  const initials = name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'U'
  const set = <K extends keyof ProfileData>(key: K, value: ProfileData[K]) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <div className="max-w-6xl">
      {/* Header: who you are and how complete the profile is */}
      <section className="dash-panel p-5 sm:p-6 mb-6 flex flex-col md:flex-row md:items-center gap-5">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <ProfilePhoto initials={initials} />
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl text-ink-900 truncate">{name}</h1>
            {session?.user?.email && (
              <p className="text-sm text-ink-700 truncate flex items-center gap-1.5 mt-0.5">
                <Mail className="h-4 w-4 text-ink-500 shrink-0" /> {session.user.email}
              </p>
            )}
          </div>
        </div>
        <div className="md:w-64">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-ink-900">Profile strength</span>
            <span className="font-semibold text-brand-700 tabular-nums">{completion}%</span>
          </div>
          <div
            className="mt-2 h-2 rounded-full bg-ink-100 overflow-hidden"
            role="meter"
            aria-label="Profile strength"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={completion}
          >
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${completion}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-ink-700">
            {completion < 100 ? 'Complete it for sharper scholarship matches.' : 'Complete. Your matches use all of it.'}
          </p>
        </div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="btn-primary shrink-0">
            <PenLine className="h-4 w-4" /> Edit profile
          </button>
        )}
      </section>

      {!editing ? (
        <ProfileView data={saved} onEdit={() => setEditing(true)} />
      ) : (
        <>
          <div className="mb-5">
            <h2 className="font-display text-2xl text-ink-900">Edit your profile</h2>
            <p className="text-ink-700 mt-1 text-sm">Your level, fields and countries decide which scholarships we match to you.</p>
          </div>

          <form onSubmit={handleSave} className="grid lg:grid-cols-2 gap-5 items-start">
            <Card icon={BookOpen} title="Study level" hint="The level you want to study at next">
              <div className="flex flex-wrap gap-2">
                {PROGRAM_LEVELS.map((lvl) => {
                  const active = form.level === lvl
                  return (
                    <button key={lvl} type="button" aria-pressed={active} onClick={() => set('level', active ? null : lvl)} className={chipCls(active)}>
                      {active && <Check className="h-3.5 w-3.5" />}
                      {lvl}
                    </button>
                  )
                })}
              </div>
            </Card>

            <Card icon={User} title="Short bio" hint="Optional. Helps mentors and advisors know your goals">
              <textarea
                rows={3}
                placeholder="A brief description of your background and goals..."
                value={form.bio ?? ''}
                onChange={(e) => set('bio', e.target.value || null)}
                className="w-full text-sm text-ink-900 border border-surface-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-none placeholder:text-ink-400"
              />
            </Card>

            <Card icon={Sparkles} title="Fields of interest">
              <MultiSelect
                label="What subjects are you interested in?"
                options={FIELD_TAGS}
                selected={form.targetFields}
                onChange={(val) => set('targetFields', val)}
              />
            </Card>

            <Card icon={Globe} title="Target countries">
              <MultiSelect
                label="Where would you like to study?"
                options={COUNTRIES}
                selected={form.targetCountries}
                onChange={(val) => set('targetCountries', val)}
              />
            </Card>

            <Card icon={Award} title="Education background" hint="Helps us match scholarships to your exact qualification">
              <div className="space-y-4">
                <div>
                  <label htmlFor="course" className="block text-sm font-medium text-ink-800 mb-1.5">Course of study <Optional /></label>
                  <div className="relative">
                    <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500" />
                    <input id="course" type="text" placeholder="e.g., Mechanical Engineering" value={form.courseOfStudy ?? ''} onChange={(e) => set('courseOfStudy', e.target.value || null)} className={inputCls} />
                  </div>
                  <p className="text-xs text-ink-600 mt-1">The exact course you studied or are studying. This powers your match score.</p>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="degree" className="block text-sm font-medium text-ink-800 mb-1.5">Degree <Optional /></label>
                    <div className="relative">
                      <GraduationCap className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500 pointer-events-none" />
                      <select id="degree" value={form.degree ?? ''} onChange={(e) => set('degree', e.target.value || null)} className={`${inputCls} appearance-none`}>
                        <option value="">Select degree...</option>
                        {DEGREES.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="gradyear" className="block text-sm font-medium text-ink-800 mb-1.5">Graduation year <Optional /></label>
                    <div className="relative">
                      <CalendarRange className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500 pointer-events-none" />
                      <select
                        id="gradyear"
                        value={form.graduationYear ?? ''}
                        onChange={(e) => set('graduationYear', e.target.value ? parseInt(e.target.value, 10) : null)}
                        className={`${inputCls} appearance-none`}
                      >
                        <option value="">Select year...</option>
                        {GRAD_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                    <p className="text-xs text-ink-600 mt-1">Actual or expected</p>
                  </div>
                </div>
              </div>
            </Card>

            <Card icon={Building2} title="School and contact">
              <div className="space-y-4">
                <div>
                  <label htmlFor="school" className="block text-sm font-medium text-ink-800 mb-1.5">School / university <Optional /></label>
                  <div className="relative">
                    <GraduationCap className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500" />
                    <input id="school" type="text" placeholder="e.g., University of Lagos" value={form.school ?? ''} onChange={(e) => set('school', e.target.value || null)} className={inputCls} />
                  </div>
                </div>
                <div>
                  <label htmlFor="department" className="block text-sm font-medium text-ink-800 mb-1.5">Department <Optional /></label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500" />
                    <input id="department" type="text" placeholder="e.g., Computer Science" value={form.department ?? ''} onChange={(e) => set('department', e.target.value || null)} className={inputCls} />
                  </div>
                </div>
                <div>
                  <label htmlFor="whatsapp" className="block text-sm font-medium text-ink-800 mb-1.5">WhatsApp number <Optional /></label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500" />
                    <input id="whatsapp" type="tel" placeholder="+234 812 345 6789" value={form.whatsappNumber ?? ''} onChange={(e) => set('whatsappNumber', e.target.value || null)} className={inputCls} />
                  </div>
                  <p className="text-xs text-ink-600 mt-1">To connect with mentors and opportunities</p>
                </div>
              </div>
            </Card>

            <Card icon={ShieldCheck} title="Eligibility details" hint="Used only to hide scholarships you can't apply for. All optional." wide>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <SelectField id="nationality" label="Citizenship" value={form.nationality ?? ''} onChange={(v) => set('nationality', v || null)}
                  options={PICKER_COUNTRIES.map((c) => [c, c] as const)} />
                <SelectField id="residence" label="Country you live in" value={form.residenceCountry ?? ''} onChange={(v) => set('residenceCountry', v || null)}
                  options={PICKER_COUNTRIES.map((c) => [c, c] as const)} />
                <SelectField id="birthyear" label="Year of birth" value={form.birthYear?.toString() ?? ''} onChange={(v) => set('birthYear', v ? parseInt(v, 10) : null)}
                  options={BIRTH_YEARS.map((y) => [String(y), String(y)] as const)} />
                <SelectField id="degreeclass" label="Degree class (or expected)" value={form.degreeClass ?? ''} onChange={(v) => set('degreeClass', v || null)} options={DEGREE_CLASSES} />
                <div>
                  <label htmlFor="cgpa" className="block text-sm font-medium text-ink-800 mb-1.5">CGPA <Optional /></label>
                  <div className="flex gap-2">
                    <input id="cgpa" type="number" inputMode="decimal" step="0.01" min={0} max={100} placeholder="e.g. 4.21"
                      value={form.cgpa ?? ''} onChange={(e) => set('cgpa', e.target.value ? parseFloat(e.target.value) : null)}
                      className="w-full text-sm text-ink-900 border border-surface-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white" />
                    <label htmlFor="cgpascale" className="sr-only">Grading scale</label>
                    <select id="cgpascale" value={form.cgpaScale ?? ''} onChange={(e) => set('cgpaScale', e.target.value ? parseFloat(e.target.value) : null)}
                      className="text-sm text-ink-900 border border-surface-200 rounded-xl px-2 py-2.5 bg-white">
                      <option value="">out of…</option>
                      {[5, 4, 7, 10, 100].map((n) => <option key={n} value={n}>/ {n}</option>)}
                    </select>
                  </div>
                </div>
                <SelectField id="english" label="Proof of English" value={form.englishProof ?? ''} onChange={(v) => set('englishProof', v || null)} options={ENGLISH} />
                <SelectField id="workyears" label="Years of work experience" value={form.workYears?.toString() ?? ''} onChange={(v) => set('workYears', v ? parseInt(v, 10) : null)}
                  options={[0, 1, 2, 3, 4, 5, 6, 8, 10, 15].map((n) => [String(n), n === 0 ? 'None yet' : `${n}${n >= 10 ? '+' : ''}`] as const)} />
                <SelectField id="fundingneed" label="Funding you need" value={form.fundingNeed ?? ''} onChange={(v) => set('fundingNeed', v || null)} options={FUNDING_NEED} />
                <SelectField id="gender" label="Gender (for women-only awards)" value={form.gender ?? ''} onChange={(v) => set('gender', v || null)} options={GENDERS} />
              </div>
            </Card>

            <Card icon={Briefcase} title="Work you want" hint="Optional. Lets us match jobs and internships to you and remind you before they close." wide>
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <SelectField id="jobseeking" label="Are you looking for" value={form.jobSeeking ?? ''} onChange={(v) => set('jobSeeking', v || null)} options={JOB_SEEKING} />
                  <SelectField id="workmode" label="Remote or on-site" value={form.workMode ?? ''} onChange={(v) => set('workMode', v || null)} options={WORK_MODES} />
                </div>
                {form.jobSeeking !== 'NOT_LOOKING' && (
                  <>
                    <TagsInput id="jobroles" label="Roles you want" placeholder="e.g. Data analyst, then press Enter" max={8}
                      values={form.jobRoles} onChange={(v) => set('jobRoles', v)} />
                    <TagsInput id="jobskills" label="Your skills" placeholder="e.g. Excel, Python, Sales, then press Enter" max={20}
                      values={form.jobSkills} onChange={(v) => set('jobSkills', v)} minLen={1} />
                    <MultiSelect label="Where would you work?" options={JOB_LOCATIONS} selected={form.jobLocations} onChange={(v) => set('jobLocations', v)} />
                  </>
                )}
              </div>
            </Card>

            <Card icon={Bell} title="Notification preferences" wide>
              <div className="grid sm:grid-cols-2 gap-3">
                {([
                  { key: 'notifyEmail', label: 'Email notifications', description: 'Deadline reminders and new scholarship alerts by email' },
                  { key: 'notifyInApp', label: 'In-app notifications', description: 'Updates and reminders inside your dashboard' },
                ] as const).map(({ key, label, description }) => (
                  <label key={key} className="flex items-start gap-3 cursor-pointer group rounded-xl border border-surface-200 p-3 hover:border-brand-300">
                    <input type="checkbox" checked={form[key]} onChange={(e) => set(key, e.target.checked)} className="sr-only peer" />
                    <span
                      aria-hidden
                      className={`mt-0.5 w-5 h-5 shrink-0 rounded border-2 flex items-center justify-center transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 ${
                        form[key] ? 'bg-brand-600 border-brand-600' : 'border-surface-300 group-hover:border-brand-400'
                      }`}
                    >
                      {form[key] && <Check className="h-3 w-3 text-white" />}
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-ink-900">{label}</span>
                      <span className="block text-xs text-ink-600">{description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </Card>

            {/* Save bar stays in reach on long forms */}
            <div className="lg:col-span-2 sticky bottom-3 z-10 flex flex-wrap gap-3 rounded-2xl border border-surface-200 bg-white/95 p-3 shadow-soft backdrop-blur">
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? 'Saving...' : 'Save profile'}
              </button>
              {completion > 0 && (
                <button
                  type="button"
                  onClick={() => { setForm(saved); setEditing(false) }}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-semibold text-ink-700 hover:bg-surface-100 transition-colors"
                >
                  <X className="h-4 w-4" /> Cancel
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  )
}

/** Read-only profile summary, shown before the user chooses to edit. */
function ProfileView({ data, onEdit }: { data: ProfileData; onEdit: () => void }) {
  const missing = <span className="text-ink-500 italic">Not added</span>
  const chips = (items: string[]) =>
    items.length ? (
      <div className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <span key={i} className="rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800 ring-1 ring-brand-100">{i}</span>
        ))}
      </div>
    ) : missing

  const cards = [
    {
      title: 'What you are looking for', icon: Sparkles,
      rows: [
        { label: 'Study level', value: data.level ?? missing },
        { label: 'Fields of interest', value: chips(data.targetFields) },
        { label: 'Target countries', value: chips(data.targetCountries) },
      ],
    },
    {
      title: 'Education', icon: Award,
      rows: [
        { label: 'Course of study', value: data.courseOfStudy ?? missing },
        { label: 'Degree', value: data.degree ?? missing },
        { label: 'Graduation year', value: data.graduationYear ?? missing },
        { label: 'School / university', value: data.school ?? missing },
        { label: 'Department', value: data.department ?? missing },
      ],
    },
    {
      title: 'Eligibility', icon: ShieldCheck,
      rows: [
        { label: 'Citizenship', value: data.nationality ?? missing },
        { label: 'Lives in', value: data.residenceCountry ?? missing },
        { label: 'Year of birth', value: data.birthYear ?? missing },
        { label: 'Degree class', value: labelOf(DEGREE_CLASSES, data.degreeClass) ?? (data.cgpa != null ? `CGPA ${data.cgpa}${data.cgpaScale ? ` / ${data.cgpaScale}` : ''}` : missing) },
        { label: 'English', value: labelOf(ENGLISH, data.englishProof) ?? missing },
        { label: 'Work experience', value: data.workYears != null ? (data.workYears === 0 ? 'None yet' : `${data.workYears} years`) : missing },
        { label: 'Funding', value: labelOf(FUNDING_NEED, data.fundingNeed) ?? missing },
      ],
    },
    {
      title: 'Work you want', icon: Briefcase,
      rows: [
        { label: 'Looking for', value: labelOf(JOB_SEEKING, data.jobSeeking) ?? missing },
        { label: 'Roles', value: chips(data.jobRoles) },
        { label: 'Skills', value: chips(data.jobSkills) },
        { label: 'Locations', value: chips(data.jobLocations) },
        { label: 'Remote or on-site', value: labelOf(WORK_MODES, data.workMode) ?? missing },
      ],
    },
    {
      title: 'Contact', icon: Phone,
      rows: [{ label: 'WhatsApp', value: data.whatsappNumber ?? missing }],
    },
    {
      title: 'Notifications', icon: Bell,
      rows: [
        { label: 'Email alerts', value: data.notifyEmail ? 'On' : 'Off' },
        { label: 'In-app alerts', value: data.notifyInApp ? 'On' : 'Off' },
      ],
    },
  ]

  return (
    <div className="grid lg:grid-cols-2 gap-5 items-start">
      {cards.map(({ title, icon: Icon, rows }) => (
        <section key={title} className="dash-panel p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="flex items-center gap-2 font-semibold text-ink-900">
              <span className="w-8 h-8 bg-brand-50 rounded-lg flex items-center justify-center"><Icon className="h-4 w-4 text-brand-700" /></span>
              {title}
            </h2>
            <button type="button" onClick={onEdit} className="text-sm font-semibold text-brand-700 hover:underline">Edit</button>
          </div>
          <dl className="divide-y divide-surface-100">
            {rows.map((r) => (
              <div key={r.label} className="grid sm:grid-cols-[150px_1fr] gap-1 sm:gap-4 py-2.5">
                <dt className="text-sm font-medium text-ink-600">{r.label}</dt>
                <dd className="text-sm text-ink-900">{r.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <section className="dash-panel p-5 sm:p-6 lg:col-span-2">
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 font-semibold text-ink-900">
            <span className="w-8 h-8 bg-brand-50 rounded-lg flex items-center justify-center"><User className="h-4 w-4 text-brand-700" /></span>
            About you
          </h2>
          <button type="button" onClick={onEdit} className="text-sm font-semibold text-brand-700 hover:underline">Edit</button>
        </div>
        <p className="text-sm leading-relaxed text-ink-800 whitespace-pre-line">
          {data.bio || <span className="text-ink-500 italic">Add a short bio so mentors and advisors know your goals.</span>}
        </p>
        <Link href="/dashboard" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          See your matched scholarships <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  )
}

function SelectField({ id, label, value, onChange, options }: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly (readonly [string, string])[]
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink-800 mb-1.5">{label} <Optional /></label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm text-ink-900 border border-surface-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white">
        <option value="">Choose…</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}

/** Free-text chips: type a value and press Enter or comma to add it. */
function TagsInput({ id, label, placeholder, values, onChange, max, minLen = 2 }: {
  id: string
  label: string
  placeholder: string
  values: string[]
  onChange: (v: string[]) => void
  max: number
  /** Shortest accepted entry (1 for skills like "C" or "R"). */
  minLen?: number
}) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const items = raw.split(',').map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => t.length >= minLen && t.length <= (minLen === 1 ? 40 : 60))
    const next = [...values]
    for (const t of items) if (!next.some((v) => v.toLowerCase() === t.toLowerCase()) && next.length < max) next.push(t)
    onChange(next)
    setDraft('')
  }
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink-800 mb-1.5">{label} <Optional /></label>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {values.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800 ring-1 ring-brand-100">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="text-brand-600 hover:text-brand-900">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        id={id}
        type="text"
        value={draft}
        disabled={values.length >= max}
        placeholder={values.length >= max ? `Up to ${max}` : placeholder}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (draft.trim()) add(draft) }
          else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1))
        }}
        onBlur={() => { if (draft.trim()) add(draft) }}
        className="w-full text-sm text-ink-900 border border-surface-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white placeholder:text-ink-400 disabled:bg-surface-50"
      />
    </div>
  )
}

/** Square-crops and shrinks a chosen photo in the browser (512px JPEG) before upload. */
function cropToSquare(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight)
      const size = Math.min(512, side)
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('canvas')); return }
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.86))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')) }
    img.src = url
  })
}

/** Profile picture with change / remove. Saved to the account, so the app and comments show it too. */
function ProfilePhoto({ initials }: { initials: string }) {
  const { data: session, update } = useSession()
  const router = useRouter()
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { setImage(session?.user?.image ?? null) }, [session?.user?.image])

  const choose = async (file: File | undefined) => {
    if (!file) return
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast.error('Please choose a JPG, PNG or WebP photo.')
      return
    }
    setBusy(true)
    try {
      const dataUrl = await cropToSquare(file)
      const res = await fetch('/api/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not save your photo.')
      setImage(data.image)
      await update({ image: data.image })
      router.refresh()
      toast.success('Photo updated')
    } catch (e) {
      toast.error(e instanceof Error && e.message !== 'unreadable' && e.message !== 'canvas' ? e.message : 'That photo could not be read. Try another one.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const remove = async () => {
    if (!(await askConfirm('Remove your profile photo?', { yes: 'Remove', danger: true }))) return
    setBusy(true)
    try {
      const res = await fetch('/api/profile/avatar', { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setImage(null)
      await update({ image: null })
      router.refresh()
      toast.success('Photo removed')
    } catch {
      toast.error('Could not remove it. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={image ? 'Change profile photo' : 'Add a profile photo'}
        className="group relative h-16 w-16 rounded-2xl overflow-hidden bg-brand-600 text-white flex items-center justify-center font-display text-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          initials
        )}
        <span className={cn('absolute inset-0 flex items-center justify-center bg-ink-900/45 transition-opacity', busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        </span>
        {!image && !busy && (
          <span aria-hidden className="absolute bottom-0.5 right-0.5 h-5 w-5 rounded-full bg-white text-brand-700 flex items-center justify-center shadow">
            <Camera className="h-3 w-3" />
          </span>
        )}
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => choose(e.target.files?.[0])} />
      {image ? (
        <button type="button" onClick={remove} disabled={busy} className="text-[11px] font-semibold text-ink-500 hover:text-red-600">Remove</button>
      ) : (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="text-[11px] font-semibold text-brand-700 hover:underline">Add photo</button>
      )}
    </div>
  )
}
