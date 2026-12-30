/**
 * FILE: plugin/src/step-execution/application/start-run.ts
 * DESCRIPTION: Publish an original attempt before native dispatch and retain uncertain outcomes
 */
import { messageParts, ownMessage, withUiMessage, type UiMessage } from '../../ui-message.ts'
import { advanceDispatch, sameAttempt } from '../domain/run-state.ts'
import type { StartRunDependencies } from '../ports.ts'
import type { CallContext, LaunchKind, LastConfirmedState, OperationProblem, OperationResult, RunObservation, RunRequest, RunView } from '../types.ts'
import { OperationRefusal, operationProblem } from '../../operation-problem.ts'
import { OperationUncertainty, verification } from './observe-run.ts'

/** Retain the localized reasons already supplied by each operation owner.
 */
function withCauses(heading: UiMessage, problems: OperationProblem[]): UiMessage {
  const details = [...new Set(problems.filter(problem => !problem.uiMessage)
    .flatMap(problem => [problem.message, ...(problem.cause ? [problem.cause] : [])]))]
  const related = problems.flatMap((problem) => {
    if (!problem.uiMessage) return []
    const [first, ...rest] = messageParts(problem.uiMessage)
    const cause = problem.cause
    if (!cause || [first, ...rest].some(part => part.details?.includes(cause))) return [first, ...rest]
    return [{ ...first, details: [...first.details ?? [], cause] }, ...rest]
  })
  return { ...heading, ...(details.length ? { details } : {}), ...(related.length ? { related } : {}) }
}

function refusedProblem(problem: OperationProblem) {
  const code = problem.code === 'outcome-unknown' ? 'dependency-unavailable' : problem.code
  return { ...problem, code }
}

/**
 * Classify the whole launch by native receipt and publication, retaining uncertainty after possible acceptance.
 * Repeated attempt IDs observe their original run before any new-start checks.
 */
export async function startRun(deps: StartRunDependencies, context: CallContext, taskId: string, attemptId: string,
  request: RunRequest, signal: AbortSignal, kind: LaunchKind): Promise<OperationResult<RunObservation>> {
  const check = verification(context, taskId, { attemptId })
  let externalMayHaveStarted = false
  let registrationMayHaveStarted = false
  let pendingWrite: 'registered' | 'submitting' | 'accepted' | 'rejected' | undefined
  let lookupCompleted = false
  let readingExisting = false
  let dispatchRefusal: OperationProblem | undefined
  let lastConfirmedState: LastConfirmedState | undefined
  let confirmation: { run: RunView; observation?: RunObservation } | undefined
  try {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(attemptId)) throw withUiMessage(new OperationRefusal('invalid-input', 'attemptId must contain 1–128 letters, digits, underscores or hyphens'), ownMessage({ key: 'reasonAttemptIdMustContain1128LettersDigitsUnderscoresOrHyphens' }))
    return await deps.store.transaction(context, taskId, signal, async (writer) => {
      const { runs, preparationIssue } = await writer.read()
      const previous = runs.find(run => run.attemptId === attemptId)
      lookupCompleted = true
      if (previous) {
        if (!sameAttempt(previous, context.callerSessionId, request, kind)) throw withUiMessage(new OperationRefusal('state-conflict', 'The attemptId already identifies a different original request'), ownMessage({ key: 'reasonTheAttemptIdAlreadyIdentifiesADifferentOriginalRequest' }))
        readingExisting = true
        lastConfirmedState = { taskId, attemptId, runId: previous.id,
          ...(previous.dispatch?.phase === 'accepted' ? { stepId: previous.stepId, sessionId: previous.sessionId } : {}) }
        let run = previous
        let recovered: Awaited<ReturnType<NonNullable<typeof deps.reader.acceptedMessage>>>
        if (run.dispatch?.phase === 'rejected') throw withUiMessage(new OperationRefusal(run.dispatch.reasonCode ?? 'dependency-unavailable', run.dispatch.reason ?? 'The original dispatch was rejected'), run.dispatch.reasonMessage ?? ownMessage({ key: 'dispatchRejected', details: run.dispatch.reason ? [run.dispatch.reason] : [] }))
        if (run.dispatch?.phase !== 'accepted') {
          externalMayHaveStarted = run.dispatch?.phase === 'submitting'
          recovered = await deps.reader.acceptedMessage?.(context, run, signal)
          if (!recovered) return { operationStatus: 'unknown', problem: operationProblem(context, withUiMessage(new Error('Acceptance of the original assignment is not established'), ownMessage({ key: 'reasonAcceptanceOfTheOriginalAssignmentIsNotEstablished' }))), verification: check,
            lastConfirmedState }
          const messageId = recovered.messageId
          externalMayHaveStarted = true
          run = { ...advanceDispatch(run, { phase: 'accepted', messageId, reason: null }), status: 'running', initialTurn: { turn: null, messageId } }
          lastConfirmedState = { taskId, attemptId, runId: run.id, stepId: run.stepId, sessionId: run.sessionId }
          const outcome = recovered.observation?.initialOutcome
          if (outcome && outcome.state !== 'unknown') run = { ...run, status: outcome.state,
            finishedAt: new Date().toISOString(), error: outcome.reason ?? null, errorMessage: outcome.reasonMessage }
          pendingWrite = 'accepted'
          await writer.save(run)
          pendingWrite = undefined
        }
        if (!run.dispatch?.messageId) throw withUiMessage(new Error('The accepted original dispatch has no message receipt'), ownMessage({ key: 'reasonTheAcceptedOriginalDispatchHasNoMessageReceipt' }))
        confirmation = { run }
        if (recovered?.observationError !== undefined) throw recovered.observationError
        confirmation.observation = recovered?.observation
          ? { ...recovered.observation, link: run } : await deps.reader.observe(context, run, signal)
        return { operationStatus: 'confirmed', value: confirmation.observation }
      }
      if (preparationIssue) throw preparationIssue
      const model = await deps.validate(context, taskId, request, signal)
      const admission = await deps.runtime.admit(context, signal, kind)
      try {
        const prepared = await deps.prepare(context, taskId, attemptId, request, model, admission, signal)
        registrationMayHaveStarted = true
        pendingWrite = 'registered'
        await writer.save(prepared.run)
        pendingWrite = undefined
        lastConfirmedState = { taskId, attemptId, runId: prepared.run.id }
        prepared.run = advanceDispatch(prepared.run, { phase: 'submitting', messageId: null, reason: null })
        pendingWrite = 'submitting'
        await writer.save(prepared.run)
        pendingWrite = undefined
        let result: OperationResult<{ messageId: string }> | undefined
        let recovered: Awaited<ReturnType<NonNullable<typeof deps.reader.acceptedMessage>>>
        try { await deps.validateDispatch(context, taskId, prepared.run, signal) }
        catch (error) { result = { operationStatus: 'rejected', problem: refusedProblem(operationProblem(context, error)) } }
        if (!result) {
          externalMayHaveStarted = true
          try { result = await deps.runtime.start(context, prepared, signal) }
          catch (error) { result = { operationStatus: 'unknown', problem: operationProblem(context, error), verification: check } }
        }
        if (result.operationStatus === 'unknown') {
          const uncertain = result
          let readFailure: OperationProblem | undefined
          try { recovered = await deps.reader.acceptedMessage?.(context, prepared.run, signal) }
          catch (error) { readFailure = operationProblem(context, error) }
          if (!recovered) {
            const details = [uncertain.problem.message, uncertain.problem.cause, readFailure?.message, readFailure?.cause]
              .filter((value): value is string => Boolean(value))
            return { ...uncertain, problem: { ...uncertain.problem, code: 'outcome-unknown',
              message: 'Acceptance of the original assignment is not established',
              uiMessage: withCauses(ownMessage({ key: 'reasonAcceptanceOfTheOriginalAssignmentIsNotEstablished' }),
                [uncertain.problem, ...(readFailure ? [readFailure] : [])]),
              cause: [...new Set(details)].join('\n') }, verification: check, lastConfirmedState }
          }
          result = { operationStatus: 'confirmed', value: { messageId: recovered.messageId } }
        }
        if (result.operationStatus === 'rejected') {
          externalMayHaveStarted = false
          const problem = refusedProblem(result.problem)
          dispatchRefusal = problem
          const rejected = advanceDispatch(prepared.run, { phase: 'rejected', messageId: null, reason: problem.message,
            reasonCode: problem.code, reasonMessage: problem.uiMessage })
          pendingWrite = 'rejected'
          await writer.save({ ...rejected, status: 'failed', finishedAt: new Date().toISOString(), error: problem.message, errorMessage: problem.uiMessage })
          pendingWrite = undefined
          return { operationStatus: 'rejected', problem }
        }
        const accepted = advanceDispatch(prepared.run, { phase: 'accepted', messageId: result.value.messageId, reason: null })
        lastConfirmedState = { taskId, attemptId, runId: accepted.id, stepId: accepted.stepId, sessionId: accepted.sessionId }
        prepared.run = { ...accepted, status: 'running', initialTurn: { turn: null, messageId: result.value.messageId } }
        pendingWrite = 'accepted'
        await writer.save(prepared.run)
        pendingWrite = undefined
        confirmation = { run: prepared.run }
        if (recovered?.observationError !== undefined) throw recovered.observationError
        confirmation.observation = recovered?.observation ?? await deps.reader.observe(context, prepared.run, signal)
        return { operationStatus: 'confirmed', value: confirmation.observation }
      } finally { deps.runtime.releaseAdmission(admission) }
    })
  } catch (error) {
    const problem = operationProblem(context, error)
    const presentation = problem.uiMessage ? { reasonMessage: problem.uiMessage } : {}
    const activityPresentation = problem.uiMessage ? { reasonMessages: [problem.uiMessage] } : {}
    if (confirmation) return { operationStatus: 'confirmed', refreshIssue: problem, value: confirmation.observation ?? {
      link: confirmation.run,
      initialOutcome: { state: 'unknown', reason: problem.message, ...presentation },
      activity: {
        selected: { state: 'unknown', complete: false, participants: [], reasons: [problem.message], ...activityPresentation },
        others: { state: 'unknown', complete: false, participants: [], reasons: [problem.message], ...activityPresentation },
      },
      availability: { executor: { state: 'unavailable', reason: problem.message, ...presentation },
        caller: confirmation.run.callerSessionId ? { state: 'unavailable', reason: problem.message, ...presentation } : null },
      delivery: confirmation.run.executionBackend?.kind === 'spawn-in-process' ? { state: 'unknown' } : { state: 'not-requested' },
      response: { state: 'unknown', reason: problem.message, ...presentation },
      result: null,
    } }
    if (dispatchRefusal) return {
      operationStatus: 'unknown',
      problem: { ...dispatchRefusal, code: 'outcome-unknown', cause: [dispatchRefusal.cause, `Publication of the rejected attempt is not confirmed: ${problem.message}`, problem.cause]
        .filter(Boolean).join('\n'),
      uiMessage: withCauses(ownMessage({ key: 'reasonRunPublicationUnconfirmed', params: { phase: 'rejected' } }), [dispatchRefusal, problem]) },
      verification: check, lastConfirmedState,
    }
    return error instanceof OperationRefusal && !externalMayHaveStarted
      || !registrationMayHaveStarted && !externalMayHaveStarted && !(error instanceof OperationUncertainty)
      && !readingExisting && (lookupCompleted || error instanceof OperationRefusal)
      ? { operationStatus: 'rejected', problem: { ...problem, code: error instanceof OperationRefusal ? error.code : 'dependency-unavailable' } }
      : { operationStatus: 'unknown', problem: { ...problem, code: 'outcome-unknown',
        ...(pendingWrite ? { message: `Publication of the ${pendingWrite} attempt is not confirmed: ${problem.message}`,
          uiMessage: withCauses(ownMessage({ key: 'reasonRunPublicationUnconfirmed', params: { phase: pendingWrite } }), [problem]) } : {}) },
      verification: error instanceof OperationUncertainty ? error.verification : check,
      ...(lastConfirmedState === undefined ? {} : { lastConfirmedState }) }
  }
}
