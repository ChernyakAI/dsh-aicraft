/**
 * FILE: plugin/src/task-management/schemas.ts
 * DESCRIPTION: Validate the owning module data and inputs
 */
import { taskIdPattern } from './identifier.ts'
import { settingsIdPattern } from '../project-settings/identifier.ts'
import { z } from 'zod'
/** Preserve saved identifiers verbatim for directory and process checks.
 */
export const stateSchema = z.object({
  taskType: z.string().min(1),
  taskIdentifier: z.string().min(1),
  taskTitle: z.string().trim().min(1).optional(), // Missing only in legacy states.
  status: z.enum(['open', 'completed', 'cancelled']),
  updatedAt: z.iso.datetime().optional(),
  createdBranch: z.string().optional(),
  stepStates: z.array(z.object({
    id: z.string().min(1), status: z.enum(['done', 'current', 'pending', 'skipped', 'cancelled']),
  })).min(1),
}).strict().superRefine((state, ctx) => {
  const ids = state.stepStates.map(step => step.id)
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['stepStates'], message: 'Step IDs must be unique' , params: { uiMessage: { key: 'constraintStepIDsMustBeUnique' } } })
  if (state.stepStates.filter(step => step.status === 'current').length > 1) {
    ctx.addIssue({ code: 'custom', path: ['stepStates'], message: 'Only one step may be current' , params: { uiMessage: { key: 'constraintOnlyOneStepMayBeCurrent' } } })
  }
})
export const requestSchema = z.object({
  taskIdentifier: z.string().regex(taskIdPattern, 'Task ID must contain 1–128 letters, digits, hyphens or underscores, starting with a letter or digit.')
    .refine(id => !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id), { message: 'This Task ID is reserved by Windows. Choose another ID.', params: { uiMessage: { key: 'reservedTaskId' } } }),
  title: z.string().trim().min(1), processId: z.string().regex(settingsIdPattern), requestText: z.string().trim().min(1),
})
