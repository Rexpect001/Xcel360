import { z } from 'zod'
import { TRACK_KINDS } from '@/data/track-record'

// Validation for the /impact page content saved from /admin/impact.
// Kept free of server imports so the admin form can share the types.

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates look like 2026-07-25')
const money = z.number().int().min(0).max(10_000_000_000).optional()

const entry = z.object({
  id: z.string().trim().min(1).max(60),
  kind: z.enum(TRACK_KINDS as [string, ...string[]]),
  title: z.string().trim().min(2, 'Every activity needs a title').max(140),
  date: isoDate,
  endDate: isoDate.optional(),
  dateText: z.string().trim().max(40).optional(),
  summary: z.string().trim().max(600).default(''),
  figures: z.array(z.object({ label: z.string().trim().min(1).max(40), value: z.string().trim().min(1).max(30) })).max(8).optional(),
  winners: z
    .array(
      z.object({
        place: z.string().trim().min(1).max(20),
        name: z.string().trim().min(1).max(80),
        project: z.string().trim().max(200).default(''),
        institution: z.string().trim().max(120).default(''),
        prize: z.string().trim().max(30).default(''),
      }),
    )
    .max(10)
    .optional(),
  costNaira: money,
  prizesNaira: money,
  link: z.string().trim().max(300).regex(/^(\/|https:\/\/)/, 'Links start with / or https://').optional(),
  flyers: z.array(z.string().trim().max(500).regex(/^(\/|https:\/\/)/, 'Flyer links start with / or https://')).max(6, 'Up to 6 flyers per activity').optional(),
  verified: z.boolean(),
  source: z.string().trim().max(300).optional(),
  todo: z.string().trim().max(600).optional(),
})

export const impactSchema = z.object({
  headline: z.object({
    eventRegistrations: z.number().int().min(0).nullable(),
    pastEventRegistrations: z.number().int().min(0),
    cohorts: z.number().int().min(0).nullable(),
    alumniStudents: z.number().int().min(0),
    alumniValueUsd: z.number().int().min(0),
    alumniPeriod: z.string().trim().max(40),
    showCosts: z.boolean(),
  }),
  entries: z.array(entry).max(200),
})
