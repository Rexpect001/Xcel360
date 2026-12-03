/* Offline checks for the recommender (no database needed). Run: npx tsx scripts/test-recommender.ts */
import assert from 'node:assert/strict'
import { cosine, embed } from '../src/lib/recommender/embed'
import { checkEligibility, classFromCgpa } from '../src/lib/recommender/eligibility'
import { nationalityAllowed, canonicalCountry } from '../src/lib/recommender/countries'
import { auc, fit } from '../src/lib/recommender/train'
import { FEATURES, PRIOR, predict } from '../src/lib/recommender/model'
import { nextQuestion } from '../src/lib/recommender/questions'
import { scoreOpportunity } from '../src/lib/matching'

let passed = 0
const ok = (name: string, fn: () => void) => { fn(); passed++; console.log('  ✓', name) }

console.log('Meaning similarity')
const mech = embed('Mechanical Engineering')
ok('mechanical engineering is closer to energy systems than to law', () => {
  const a = cosine(mech, embed('MSc Renewable Energy Systems scholarship for engineers'))
  const b = cosine(mech, embed('LLM International Law scholarship'))
  console.log(`    energy ${a.toFixed(3)} vs law ${b.toFixed(3)}`)
  assert.ok(a > b + 0.1)
})
ok('microbiology is closer to public health than to accounting', () => {
  const a = cosine(embed('Microbiology'), embed('Master of Public Health epidemiology scholarship'))
  const b = cosine(embed('Microbiology'), embed('MBA accounting and finance award'))
  console.log(`    health ${a.toFixed(3)} vs accounting ${b.toFixed(3)}`)
  assert.ok(a > b)
})
ok('empty text has zero similarity', () => assert.equal(cosine(embed(''), mech), 0))

console.log('Countries')
ok('aliases and demonyms', () => {
  assert.equal(canonicalCountry('UK'), 'United Kingdom')
  assert.equal(canonicalCountry('nigerian'), 'Nigeria')
  assert.equal(canonicalCountry("Côte d'Ivoire"), "Cote d'Ivoire")
})
ok('regions', () => {
  assert.equal(nationalityAllowed('Nigeria', ['AFRICA']), true)
  assert.equal(nationalityAllowed('Nigeria', ['COMMONWEALTH']), true)
  assert.equal(nationalityAllowed('Nigeria', ['DEVELOPING']), true)
  assert.equal(nationalityAllowed('Nigeria', ['EU_EEA']), false)
  assert.equal(nationalityAllowed('Egypt', ['SUB_SAHARAN_AFRICA']), false)
  assert.equal(nationalityAllowed('Nigeria', ['Ghana', 'Kenya']), false)
  assert.equal(nationalityAllowed('Nigeria', []), null)
  assert.equal(nationalityAllowed(null, ['Ghana']), null)
  assert.equal(nationalityAllowed('Nigeria', ['Mars colonies']), null) // unreadable: never blocks
})

console.log('Eligibility')
const parsed = new Date()
ok('CGPA to class', () => {
  assert.equal(classFromCgpa(4.6, 5), 'FIRST')
  assert.equal(classFromCgpa(3.6, 5), 'SECOND_UPPER')
  assert.equal(classFromCgpa(3.2, 4), 'SECOND_UPPER')
  assert.equal(classFromCgpa(2.5, 5), 'SECOND_LOWER')
})
ok('blocks clear conflicts', () => {
  const r = checkEligibility({ nationality: 'Nigeria', birthYear: 1985, degreeClass: 'SECOND_LOWER', workYears: 0, gender: 'MALE' },
    { eligibleNationalities: ['EU_EEA'], maxAge: 35, minDegreeClass: 'SECOND_UPPER', minWorkYears: 2, genderOnly: 'FEMALE', eligibilityParsedAt: parsed })
  console.log('    blockers:', r.blockers.join(' | '))
  assert.equal(r.status, 'ineligible')
  assert.equal(r.blockers.length, 5)
})
ok('eligible when rules are met', () => {
  const r = checkEligibility({ nationality: 'Nigeria', degreeClass: 'FIRST' }, { eligibleNationalities: ['AFRICA'], minDegreeClass: 'SECOND_UPPER', eligibilityParsedAt: parsed })
  assert.equal(r.status, 'eligible')
})
ok('unknown when not read yet or profile is empty', () => {
  assert.equal(checkEligibility({ nationality: 'Nigeria' }, { eligibleNationalities: ['EU_EEA'] }).status, 'unknown')
  assert.equal(checkEligibility({}, { eligibleNationalities: ['EU_EEA'], eligibilityParsedAt: parsed }).status, 'unknown')
})
ok('age gets the benefit of the doubt at the boundary', () => {
  const year = new Date().getFullYear()
  assert.equal(checkEligibility({ birthYear: year - 36 }, { maxAge: 35, eligibilityParsedAt: parsed }).status, 'eligible')
  assert.equal(checkEligibility({ birthYear: year - 38 }, { maxAge: 35, eligibilityParsedAt: parsed }).status, 'ineligible')
})

console.log('Match score')
const profile = { level: 'Masters', targetCountries: ['United Kingdom'], targetFields: ['Engineering'], courseOfStudy: 'Mechanical Engineering', department: null, degree: 'B.Eng', graduationYear: 2022, nationality: 'Nigeria' }
const opp = { title: 'Commonwealth Masters', programLevel: ['Masters'], field: 'STEM', fieldTags: ['Engineering'], country: 'United Kingdom', fundingType: 'Fully funded', featured: false, deadline: new Date(Date.now() + 30 * 864e5), eligibility: 'Open to Commonwealth citizens' }
ok('eligible listing scores high and says so', () => {
  const m = scoreOpportunity({ ...opp, eligibleNationalities: ['COMMONWEALTH'], eligibilityParsedAt: parsed }, profile)
  console.log(`    ${m.score}% · ${m.reasons.join(', ')}`)
  assert.ok(m.score >= 80 && m.eligible)
})
ok('ineligible listing drops to the bottom with the reason', () => {
  const m = scoreOpportunity({ ...opp, eligibleNationalities: ['EU_EEA'], eligibilityParsedAt: parsed }, profile)
  console.log(`    ${m.score}% · ${m.reasons.join(', ')}`)
  assert.ok(m.score <= 5 && m.eligible === false)
})

console.log('Quick questions')
ok('asks nationality first, then skips what was skipped', () => {
  assert.equal(nextQuestion({ nationality: null })?.key, 'nationality')
  assert.equal(nextQuestion({ nationality: 'Nigeria', skippedQuestions: ['degreeClass'] })?.key, 'birthYear')
  assert.equal(nextQuestion({ nationality: 'Nigeria', cgpa: 4.1 })?.key, 'birthYear')
})

console.log('Self-training (synthetic students)')
ok('AUC basics', () => {
  assert.equal(auc([0.9, 0.8, 0.2, 0.1], [1, 1, 0, 0]), 1)
  assert.equal(auc([0.1, 0.2, 0.8, 0.9], [1, 1, 0, 0]), 0)
  assert.equal(auc([0.5, 0.5], [1, 0]), 0.5)
})
// Simulate: students mostly act on listings similar to what they opened before (behavior_sim),
// and ignore listings with high popularity alone. The prior weights don't know this mix.
const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
const samples = Array.from({ length: 6000 }, (_, k) => {
  const x = FEATURES.map(() => rand())
  const z = -3 + 5 * x[FEATURES.indexOf('behavior_sim')] + 2 * x[FEATURES.indexOf('rule_score')] - 2 * x[FEATURES.indexOf('popularity')]
  const y = rand() < 1 / (1 + Math.exp(-z)) ? 1 : 0
  return { x, y, w: y ? 2 : 1, t: k }
})
const train = samples.slice(0, 4800), test = samples.slice(4800)
const learned = fit(train, PRIOR)
const aPrior = auc(test.map((s) => predict(PRIOR, s.x)), test.map((s) => s.y))
const aNew = auc(test.map((s) => predict(learned, s.x)), test.map((s) => s.y))
console.log(`  ✓ training learns a preference the starting weights don't know
    AUC prior ${aPrior.toFixed(3)} -> trained ${aNew.toFixed(3)}; popularity weight ${PRIOR.weights[FEATURES.indexOf('popularity')]} -> ${learned.weights[FEATURES.indexOf('popularity')].toFixed(2)}`)
assert.ok(aNew > aPrior + 0.02, 'trained model should beat the prior')
assert.ok(learned.weights[FEATURES.indexOf('popularity')] < 0, 'should learn popularity is negative here')
passed++
console.log(`\n${passed} checks passed`)
