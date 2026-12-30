/**
 * FILE: plugin/src/project-settings/schemas.ts
 * DESCRIPTION: Validate the owning module data and inputs
 */
import { settingsIdPattern } from './identifier.ts'
import { z } from 'zod'
import { modelAssignmentSchema } from '../step-execution/schemas.ts'
import { defaultStepModel } from './templates.ts'
/**
 * Validate editable process fields while retaining additional route metadata.
 */
export const processDraftSchema = z.object({
  language: z.enum(['ru', 'en']).optional(),
  name: z.string().min(1),
  steps: z.array(z.object({
    id: z.string().regex(settingsIdPattern),
    title: z.string().min(1),
    description: z.string().refine(text => text.trim().length > 0, {
      message: 'Step description must not be empty.', params: { uiMessage: { key: 'descriptionRequired' } },
    }).optional(),
    role: z.string().regex(settingsIdPattern),
    model: modelAssignmentSchema.nullable().optional().transform(model => model ?? defaultStepModel()),
  }).passthrough().transform((step) => {
    // Removed assignments must not survive as additional route metadata.
    delete step.agentPreset
    return step
  })),
}).passthrough().superRefine((process, ctx) => {
  const ids = process.steps.map(step => step.id)
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['steps'], message: 'Process step IDs must be unique' , params: { uiMessage: { key: 'constraintProcessStepIDsMustBeUnique' } } })
})

/** Executable task routes must contain at least one step. */
export const processSchema = processDraftSchema.refine(process => process.steps.length > 0, { message: 'Add at least one step before creating a task.', path: ['steps'] , params: { uiMessage: { key: 'constraintAddAtLeastOneStepBeforeCreatingATask' } } })
