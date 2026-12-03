/**
 * Country names and region groups used for nationality eligibility.
 *
 * Scholarships say "open to African nationals", "Commonwealth citizens",
 * "developing countries" and so on. The AI that reads eligibility text returns
 * country names or one of the REGION tokens below; this file decides whether a
 * student's nationality is covered.
 */

export const AFRICA = [
  'Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon',
  'Central African Republic', 'Chad', 'Comoros', 'Congo', 'DR Congo', "Cote d'Ivoire", 'Djibouti', 'Egypt',
  'Equatorial Guinea', 'Eritrea', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Ghana', 'Guinea', 'Guinea-Bissau',
  'Kenya', 'Lesotho', 'Liberia', 'Libya', 'Madagascar', 'Malawi', 'Mali', 'Mauritania', 'Mauritius', 'Morocco',
  'Mozambique', 'Namibia', 'Niger', 'Nigeria', 'Rwanda', 'Sao Tome and Principe', 'Senegal', 'Seychelles',
  'Sierra Leone', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'Tanzania', 'Togo', 'Tunisia', 'Uganda',
  'Zambia', 'Zimbabwe',
]

const NORTH_AFRICA = ['Algeria', 'Egypt', 'Libya', 'Morocco', 'Tunisia', 'Sudan', 'Mauritania']

export const WEST_AFRICA = [
  'Benin', 'Burkina Faso', 'Cabo Verde', "Cote d'Ivoire", 'Gambia', 'Ghana', 'Guinea', 'Guinea-Bissau', 'Liberia',
  'Mali', 'Mauritania', 'Niger', 'Nigeria', 'Senegal', 'Sierra Leone', 'Togo',
]

export const EAST_AFRICA = ['Burundi', 'Djibouti', 'Eritrea', 'Ethiopia', 'Kenya', 'Rwanda', 'Somalia', 'South Sudan', 'Tanzania', 'Uganda']

export const COMMONWEALTH = [
  'Antigua and Barbuda', 'Australia', 'Bahamas', 'Bangladesh', 'Barbados', 'Belize', 'Botswana', 'Brunei',
  'Cameroon', 'Canada', 'Cyprus', 'Dominica', 'Eswatini', 'Fiji', 'Gabon', 'Gambia', 'Ghana', 'Grenada', 'Guyana',
  'India', 'Jamaica', 'Kenya', 'Kiribati', 'Lesotho', 'Malawi', 'Malaysia', 'Maldives', 'Malta', 'Mauritius',
  'Mozambique', 'Namibia', 'Nauru', 'New Zealand', 'Nigeria', 'Pakistan', 'Papua New Guinea', 'Rwanda',
  'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'Seychelles',
  'Sierra Leone', 'Singapore', 'Solomon Islands', 'South Africa', 'Sri Lanka', 'Tanzania', 'Togo', 'Tonga',
  'Trinidad and Tobago', 'Tuvalu', 'Uganda', 'United Kingdom', 'Vanuatu', 'Zambia',
]

export const EU_EEA = [
  'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Denmark', 'Estonia', 'Finland', 'France',
  'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands',
  'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden', 'Iceland', 'Liechtenstein', 'Norway',
]

/** High-income countries (World Bank). "Developing countries" means everyone else. */
const HIGH_INCOME = new Set([
  ...EU_EEA.filter((c) => !['Bulgaria'].includes(c)), 'United Kingdom', 'United States', 'Canada', 'Australia',
  'New Zealand', 'Japan', 'South Korea', 'Singapore', 'Switzerland', 'Israel', 'United Arab Emirates', 'Qatar',
  'Saudi Arabia', 'Kuwait', 'Bahrain', 'Oman', 'Brunei', 'Taiwan', 'Hong Kong', 'Bahamas', 'Barbados',
  'Trinidad and Tobago', 'Uruguay', 'Chile', 'Panama', 'Seychelles',
])

const ASIA = [
  'Afghanistan', 'Bangladesh', 'Bhutan', 'Cambodia', 'China', 'India', 'Indonesia', 'Japan', 'Kazakhstan',
  'Kyrgyzstan', 'Laos', 'Malaysia', 'Maldives', 'Mongolia', 'Myanmar', 'Nepal', 'Pakistan', 'Philippines',
  'Singapore', 'South Korea', 'Sri Lanka', 'Tajikistan', 'Thailand', 'Timor-Leste', 'Turkmenistan', 'Uzbekistan',
  'Vietnam',
]

const LATIN_AMERICA = [
  'Argentina', 'Bolivia', 'Brazil', 'Chile', 'Colombia', 'Costa Rica', 'Cuba', 'Dominican Republic', 'Ecuador',
  'El Salvador', 'Guatemala', 'Haiti', 'Honduras', 'Mexico', 'Nicaragua', 'Panama', 'Paraguay', 'Peru', 'Uruguay',
  'Venezuela', 'Jamaica',
]

const MIDDLE_EAST = [
  'Bahrain', 'Iran', 'Iraq', 'Israel', 'Jordan', 'Kuwait', 'Lebanon', 'Oman', 'Palestine', 'Qatar', 'Saudi Arabia',
  'Syria', 'Turkey', 'United Arab Emirates', 'Yemen',
]

const OTHER = [
  'Albania', 'Andorra', 'Armenia', 'Azerbaijan', 'Belarus', 'Bosnia and Herzegovina', 'Georgia', 'Kosovo', 'Moldova',
  'Monaco', 'Montenegro', 'North Macedonia', 'Russia', 'San Marino', 'Serbia', 'Ukraine', 'United Kingdom',
  'United States', 'Canada', 'Australia', 'New Zealand', 'Switzerland', 'Taiwan', 'Hong Kong', 'North Korea',
  'Fiji', 'Papua New Guinea', 'Samoa', 'Tonga', 'Vanuatu', 'Solomon Islands', 'Kiribati', 'Tuvalu', 'Nauru',
  'Antigua and Barbuda', 'Bahamas', 'Barbados', 'Belize', 'Dominica', 'Grenada', 'Guyana', 'Saint Kitts and Nevis',
  'Saint Lucia', 'Saint Vincent and the Grenadines', 'Suriname', 'Trinidad and Tobago', 'Brunei', 'Cyprus',
]

/** Every country, sorted, for profile pickers. Nigeria and neighbours are first because most students are there. */
export const ALL_COUNTRIES: string[] = Array.from(
  new Set([...AFRICA, ...EU_EEA, ...COMMONWEALTH, ...ASIA, ...LATIN_AMERICA, ...MIDDLE_EAST, ...OTHER]),
).sort((a, b) => a.localeCompare(b))

export const PICKER_COUNTRIES = ['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Cameroon', 'Uganda', 'Ethiopia', 'Egypt']
  .concat(ALL_COUNTRIES.filter((c) => !['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Cameroon', 'Uganda', 'Ethiopia', 'Egypt'].includes(c)))

/** Region tokens the eligibility reader may return. */
export const REGIONS: Record<string, (country: string) => boolean> = {
  AFRICA: (c) => AFRICA.includes(c),
  SUB_SAHARAN_AFRICA: (c) => AFRICA.includes(c) && !NORTH_AFRICA.includes(c),
  WEST_AFRICA: (c) => WEST_AFRICA.includes(c),
  EAST_AFRICA: (c) => EAST_AFRICA.includes(c),
  COMMONWEALTH: (c) => COMMONWEALTH.includes(c),
  EU_EEA: (c) => EU_EEA.includes(c),
  DEVELOPING: (c) => !HIGH_INCOME.has(c),
  ASIA: (c) => ASIA.includes(c),
  LATIN_AMERICA: (c) => LATIN_AMERICA.includes(c),
  MIDDLE_EAST: (c) => MIDDLE_EAST.includes(c),
}

export const REGION_TOKENS = Object.keys(REGIONS)

const ALIASES: Record<string, string> = {
  uk: 'United Kingdom', 'great britain': 'United Kingdom', britain: 'United Kingdom', england: 'United Kingdom',
  scotland: 'United Kingdom', wales: 'United Kingdom', 'northern ireland': 'United Kingdom',
  usa: 'United States', us: 'United States', 'u.s.': 'United States', 'u.s.a.': 'United States',
  'united states of america': 'United States', america: 'United States',
  'ivory coast': "Cote d'Ivoire", "côte d'ivoire": "Cote d'Ivoire", 'cote divoire': "Cote d'Ivoire",
  'democratic republic of the congo': 'DR Congo', drc: 'DR Congo', 'congo-kinshasa': 'DR Congo',
  'republic of the congo': 'Congo', 'congo-brazzaville': 'Congo', 'the gambia': 'Gambia',
  swaziland: 'Eswatini', 'cape verde': 'Cabo Verde', 'south korea': 'South Korea', korea: 'South Korea',
  'republic of korea': 'South Korea', uae: 'United Arab Emirates', czechia: 'Czech Republic',
  'east timor': 'Timor-Leste', burma: 'Myanmar', 'the netherlands': 'Netherlands', holland: 'Netherlands',
  'sao tome': 'Sao Tome and Principe', 'são tomé and príncipe': 'Sao Tome and Principe',
  'tanzania, united republic of': 'Tanzania', 'viet nam': 'Vietnam', 'russian federation': 'Russia',
}

const byLower = new Map(ALL_COUNTRIES.map((c) => [c.toLowerCase(), c]))

/** "nigeria", "Nigerian" (best effort), "UK" -> canonical name, or null. */
export function canonicalCountry(value: string | null | undefined): string | null {
  if (!value) return null
  const v = value.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!v) return null
  return byLower.get(v) ?? (ALIASES[v] ? ALIASES[v] : null) ?? demonym(v)
}

/** A few demonyms students type ("Nigerian", "Ghanaian"). */
function demonym(v: string): string | null {
  const map: Record<string, string> = {
    nigerian: 'Nigeria', ghanaian: 'Ghana', kenyan: 'Kenya', 'south african': 'South Africa', cameroonian: 'Cameroon',
    ugandan: 'Uganda', ethiopian: 'Ethiopia', egyptian: 'Egypt', tanzanian: 'Tanzania', rwandan: 'Rwanda',
    zambian: 'Zambia', zimbabwean: 'Zimbabwe', senegalese: 'Senegal', beninese: 'Benin', togolese: 'Togo',
    'sierra leonean': 'Sierra Leone', liberian: 'Liberia', gambian: 'Gambia', malawian: 'Malawi', indian: 'India',
    pakistani: 'Pakistan', bangladeshi: 'Bangladesh', british: 'United Kingdom', american: 'United States',
  }
  return map[v] ?? null
}

/**
 * Is `nationality` covered by the listing's eligible list?
 * Returns null when the list is empty or none of its entries can be read (unknown, never a blocker).
 */
export function nationalityAllowed(nationality: string | null | undefined, eligible: string[] | null | undefined): boolean | null {
  const nat = canonicalCountry(nationality)
  if (!nat || !eligible?.length) return null
  let understood = false
  for (const raw of eligible) {
    const token = raw.trim().toUpperCase().replace(/[\s-]+/g, '_')
    if (token === 'ALL' || token === 'ANY' || token === 'WORLDWIDE' || token === 'INTERNATIONAL') return true
    const region = REGIONS[token]
    if (region) {
      understood = true
      if (region(nat)) return true
      continue
    }
    const country = canonicalCountry(raw)
    if (country) {
      understood = true
      if (country === nat) return true
    }
  }
  return understood ? false : null
}
