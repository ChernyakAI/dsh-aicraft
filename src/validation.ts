/**
 * FILE: plugin/src/validation.ts
 * DESCRIPTION: Retain schema diagnostics and describe the violated constraint structurally
 */
import { z } from 'zod'
import { withUiMessage, type UiMessage } from './ui-message.ts'

/**
 * Validate at the owner's boundary; custom constraints supply their own descriptors in issue params.
 */
export function validate<S extends z.ZodType>(schema: S, input: unknown, fields: Record<string, string> = {}): z.output<S> {
  try { return schema.parse(input) }
  catch (error) {
    if (!(error instanceof z.ZodError)) throw error
    const issues = error.issues.map((issue) => {
      const field = issue.path[0]
      return typeof field === 'string' && Object.hasOwn(fields, field)
        ? { ...issue, path: [fields[field]!, ...issue.path.slice(1)] } : issue
    })
    const [first, ...related] = issues.map(validationMessage)
    // Keep Zod's original issues and stack for diagnostics, never serialize its internal issue parameters.
    error.message = issues.map(issue => z.prettifyError({ issues: [issue] })).join('\n')
    throw withUiMessage(error, related.length ? { ...first!, related } : first!)
  }
}

/** Translate each violation independently, retaining the field even for custom constraints.
 */
function validationMessage(issue: z.core.$ZodIssue): UiMessage {
  if (issue.code === 'unrecognized_keys') {
    const fields = issue.keys.map(key => [...issue.path, key].join('.')).join(', ')
    return { key: 'validationUnknownFields', params: { fields } }
  }
  const field = issue.path.join('.') || 'value'
  let uiMessage: UiMessage
  if (issue.code === 'custom' && issue.params?.uiMessage) uiMessage = issue.params.uiMessage as UiMessage
  else if (issue.code === 'too_small') uiMessage = { key: 'validationMinimum', params: { field, minimum: String(issue.minimum) } }
  else if (issue.code === 'too_big') uiMessage = { key: 'validationMaximum', params: { field, maximum: String(issue.maximum) } }
  else if (issue.code === 'invalid_format') uiMessage = { key: 'validationFormat', params: { field, format: 'pattern' in issue ? String(issue.pattern) : issue.format } }
  else if (issue.code === 'invalid_value') uiMessage = { key: 'validationChoice', params: { field, values: issue.values.map(String).join(', ') } }
  else if (issue.code === 'invalid_type') uiMessage = { key: 'validationType', params: { field, expected: issue.expected } }
  else uiMessage = { key: 'validationField', params: { field } }
  if (issue.code === 'custom' && issue.path.length) return { ...uiMessage, details: [field] }
  return uiMessage
}
