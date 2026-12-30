import { z } from 'zod'

// User registration schema
export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  email: z.string().email('Invalid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
})

export type RegisterInput = z.infer<typeof registerSchema>

// Login schema
export const loginSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
})

export type LoginInput = z.infer<typeof loginSchema>

// Profile update schema
export const profileUpdateSchema = z.object({
  level: z.enum(['Undergrad', 'Masters', 'PhD', 'Postdoc']).nullable().optional(),
  targetCountries: z.array(z.string()).max(20, 'Too many countries selected').optional(),
  targetFields: z.array(z.string()).max(20, 'Too many fields selected').optional(),
  bio: z.string().max(1000, 'Bio is too long').nullable().optional(),
  courseOfStudy: z.string().min(2).max(200).nullable().optional(),
  degree: z.string().min(2).max(100).nullable().optional(),
  graduationYear: z
    .number()
    .int()
    .min(1950)
    .max(new Date().getFullYear() + 10)
    .nullable()
    .optional(),
  whatsappNumber: z
    .string()
    .regex(/^[+]?[(]?[0-9]{1,4}[)]?[-\s.]?[0-9]{1,4}[-\s.]?[0-9]{1,9}$/, 'Invalid phone number format')
    .nullable()
    .optional(),
  school: z.string().min(2).max(200).nullable().optional(),
  department: z.string().min(2).max(200).nullable().optional(),
  notifyEmail: z.boolean().optional(),
  notifyInApp: z.boolean().optional(),
  reminderDays: z.array(z.number().min(1).max(365)).max(10).optional(),
  // Eligibility facts for the recommender (all optional)
  nationality: z.string().min(2).max(80).nullable().optional(),
  residenceCountry: z.string().min(2).max(80).nullable().optional(),
  birthYear: z.number().int().min(1940).max(new Date().getFullYear() - 12).nullable().optional(),
  degreeClass: z.enum(['FIRST', 'SECOND_UPPER', 'SECOND_LOWER', 'THIRD', 'PASS']).nullable().optional(),
  cgpa: z.number().min(0).max(100).nullable().optional(),
  cgpaScale: z.number().refine((v) => [4, 5, 7, 10, 20, 100].includes(v), 'Unknown grading scale').nullable().optional(),
  englishProof: z.enum(['IELTS', 'TOEFL', 'DUOLINGO', 'PTE', 'ENGLISH_MEDIUM', 'NONE']).nullable().optional(),
  englishScore: z.number().min(0).max(200).nullable().optional(),
  workYears: z.number().int().min(0).max(60).nullable().optional(),
  startYear: z.number().int().min(new Date().getFullYear() - 1).max(new Date().getFullYear() + 8).nullable().optional(),
  fundingNeed: z.enum(['FULL', 'PARTIAL_OK']).nullable().optional(),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT']).nullable().optional(),
  circumstances: z.array(z.enum(['REFUGEE', 'DISABILITY', 'FIRST_GEN', 'LOW_INCOME'])).max(4).optional(),
  researchInterests: z.array(z.string().min(2).max(80)).max(10).optional(),
  skippedQuestions: z.array(z.string().max(30)).max(20).optional(),
  // Job preferences for job matching (all optional)
  jobSeeking: z.enum(['JOB', 'INTERNSHIP', 'BOTH', 'NOT_LOOKING']).nullable().optional(),
  jobRoles: z.array(z.string().trim().min(2).max(60)).max(8).optional(),
  jobSkills: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  jobLocations: z.array(z.string().trim().min(2).max(80)).max(10).optional(),
  workMode: z.enum(['REMOTE', 'ONSITE', 'ANY']).nullable().optional(),
})

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>

// Opportunity schema
export const opportunitySchema = z.object({
  title: z.string().min(2).max(500),
  category: z.enum(['SCHOLARSHIP', 'JOB', 'INTERNSHIP']).optional(),
  fellowship: z.boolean().optional(),
  programLevel: z.array(z.string()).min(0).default([]),
  field: z.string().max(100).default('General'),
  fieldTags: z.array(z.string()).max(20).default([]),
  country: z.string().min(2).max(100),
  region: z.string().max(100).nullable().optional(),
  hostOrg: z.string().min(2).max(200),
  fundingType: z.string().max(100).default('Fully funded'),
  deadline: z.string().nullable().optional().transform((val) => {
    if (!val) return null
    // Accept YYYY-MM-DD or full ISO datetime
    const d = new Date(val)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }),
  eligibility: z.string().min(2).max(10000).default(''),
  requiredDocs: z.array(z.string()).max(50).default([]),
  applicationLink: z.string().max(2000).default(''),
  description: z.string().max(10000).nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  featured: z.boolean().optional(),
  // Job/Internship-specific fields
  jobType: z.string().max(50).nullable().optional(),
  salary: z.string().max(100).nullable().optional(),
  company: z.string().max(200).nullable().optional(),
  remote: z.boolean().optional(),
  experienceLevel: z.string().max(50).nullable().optional(),
  skills: z.array(z.string()).max(20).optional(),
})

export type OpportunityInput = z.infer<typeof opportunitySchema>

// Application status update schema
export const applicationUpdateSchema = z.object({
  status: z.enum(['INTERESTED', 'PREPARING', 'SUBMITTED', 'INTERVIEW', 'RESULT']).optional(),
  notes: z.string().max(5000).nullable().optional(),
})

export type ApplicationUpdateInput = z.infer<typeof applicationUpdateSchema>

// Checklist item update schema
export const checklistUpdateSchema = z.object({
  completed: z.boolean(),
})

export type ChecklistUpdateInput = z.infer<typeof checklistUpdateSchema>

// Email subscription schema
export const emailSubscribeSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase(),
})

export type EmailSubscribeInput = z.infer<typeof emailSubscribeSchema>

// Validate and sanitize input
export function validateInput<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; errors: z.ZodError } {
  const result = schema.safeParse(data)
  
  if (!result.success) {
    return { success: false, errors: result.error }
  }
  
  return { success: true, data: result.data }
}
