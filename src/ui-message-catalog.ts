/**
 * FILE: plugin/src/ui-message-catalog.ts
 * DESCRIPTION: Define the shared message keys and their original parameter names
 */
export interface MessageParameters {
  assistantServices: { }
  assistantPreset: { }
  assistantUnverified: { }
  remoteProject: { }
  mainDirectoryChanged: { }
  assistantWrongProject: { }
  assistantConflict: { }
  assistantReadFailed: { }
  assistantProviderUnavailable: { provider: string }
  assistantModelUnavailable: { }
  assistantEffortUnavailable: { }
  assistantReloadPrompt: { }
  projectSelectionUnavailable: { }
  projectSelectionNotWritable: { }
  projectSelectionConnectionChanged: { }
  projectSelectionUnknown: { }
  projectSelectionRejected: { }
  projectSelectionRetry: { }
  projectListUnavailable: { }
  projectListReload: { }
  projectSelectionRefresh: { }

  inputCacheHit: { }
  modelToolTime: { }
  chatBreakdown: {  }
  noStatisticsChats: {  }
  modelTime: {  }
  toolTime: {  }
  statisticsPartial: { value: string }
  statisticsTimingDistributionIncomplete: {  }
  statisticsSpeedHint: { }
  statisticsSpeedNoSamples: { }
  statisticsSpeedZeroDuration: { }
  statisticsSpeedMissingBoundary: { }
  statisticsSpeedMissingFirst: { }
  statisticsSpeedMissingOutput: { }
  statisticsSpeedUnconfirmedRoute: { }
  statisticsArchived: {  }

  themeNamespacesUnavailable: { }
  themeConnectionChanged: { }
  costConnectionChanged: { }
  panel: {  }
  subtitle: {  }
  project: {  }
  projectPath: {  }
  chooseProject: {  }
  noTask: {  }
  loadingTask: {  }
  loadFailed: {  }
  ambiguous: {  }
  invalid: {  }
  task: {  }
  taskPicker: {  }
  chooseTask: {  }
  openTask: {  }
  process: {  }
  step: {  }
  editor: {  }
  preview: {  }
  editorMode: {  }
  save: {  }
  saved: {  }
  reload: {  }
  readOnly: {  }
  closeMaterial: {  }
  materialWindow: {  }
  markdownSource: {  }
  discardClosePrompt: {  }
  discardReloadPrompt: {  }
  discardChanges: {  }
  keepEditing: {  }
  settings: {  }
  currentTaskSection: {  }
  backToCurrentTask: {  }
  createFirstTask: {  }
  stages: {  }
  materials: {  }
  views: {  }
  stageMaterials: {  }
  deleteStepMaterials: {  }
  backMaterials: {  }
  allMaterials: {  }
  noMaterials: {  }
  loadingMaterials: {  }
  loadingDocument: {  }
  copy: {  }
  copied: {  }
  footnotes: {  }
  retry: {  }
  role: {  }
  modelColumn: {  }
  stepActions: { step: string | number }
  stepStatus: {  }
  pending: {  }
  running: {  }
  completed: {  }
  skipped: {  }
  cancelled: {  }
  currentStage: {  }
  refresh: {  }
  refreshBusyOperation: {  }
  refreshUnsavedChanges: {  }
  branch: {  }
  createdBranch: {  }
  prepare: {  }
  initProject: {  }
  preparing: {  }
  create: {  }
  creating: {  }
  creationRefused: {  }
  taskCreated: {  }
  creationInitialState: {  }
  creationAwaitingRead: {  }
  creationUnknown: {  }
  creationNotFound: {  }
  creationCheckFailed: {  }
  creationFound: {  }
  checkCreation: {  }
  creationReadFailed: {  }
  title: {  }
  requirements: {  }
  creationBlocked: {  }
  actions: {  }
  goToStep: {  }
  returnTo: {  }
  returnStep: {  }
  returnTarget: {  }
  setStepModel: {  }
  showStepPrompt: {  }
  runStep: {  }
  runStepWithModel: {  }
  chooseModel: {  }
  loadingModels: {  }
  cancel: {  }
  close: {  }
  completeStep: {  }
  skipStep: {  }
  closeTask: {  }
  reopenTask: {  }
  finishPrompt: {  }
  savedModelHint: {  }
  runModelHint: {  }
  saving: {  }
  model: {  }
  stopGenerating: {  }
  archiveChat: {  }
  stopPrompt: {  }
  archivePrompt: {  }
  showMoreChats: {  }
  runHistory: {  }
  openRun: {  }
  starting: {  }
  interrupted: {  }
  runFailed: {  }
  results: {  }
  uiCost: {  }
  uiTokens: {  }
  uiCostAlt: {  }
  uiTime: {  }
  uiLLM: {  }
  uiTools: {  }
  uiModels: {  }
  uiNoRecordedModelRequests: {  }
  uiDeepSeekCostBreakdown: {  }
  uiTotal: {  }
  uiStatisticsTemporarilyUnavailable: {  }
  uiInitializeAICraftProject: {  }
  uiProcessTemplate: {  }
  uiCreateANewProcessManually: {  }
  uiNewFeatureRuDemo: {  }
  uiNewFeatureEnDemo: {  }
  uiProcessID: {  }
  uiProcessName: {  }
  uiResetToDefault: {  }
  uiUnsavedChanges: {  }
  uiResetInputPrompt: {  }
  uiSaveAndClose: {  }
  uiTaskRequest: {  }
  uiTaskPath: {  }
  uiTaskTotals: {  }
  uiCheckThisOriginalLaunchBeforeStartingAnotherOne: {  }
  uiCheckOriginalLaunch: {  }
  uiProjectConfiguration: {  }
  uiProjectWideSettings: {  }
  uiProjectRules: {  }
  uiProcessSettings: {  }
  uiNewProcess: {  }
  uiTemplate: {  }
  uiStepName: {  }
  uiSelectARole: {  }
  uiUnavailable: {  }
  uiReasoningEffort: {  }
  uiModelDefault: {  }
  uiApplyStep: {  }
  uiReloadSettings: {  }
  uiReloadSteps: {  }
  uiNewStep: {  }
  uiProcessSteps: {  }
  uiMoveUp: {  }
  uiMoveDown: {  }
  uiEditStep: {  }
  uiRemoveStep: {  }
  uiModelCatalogUnavailable: {  }
  uiCancelChanges: {  }
  uiProjectRoles: {  }
  uiRoles: {  }
  uiReloadRoles: {  }
  uiNewRole: {  }
  uiName: {  }
  uiEditRole: {  }
  uiDeleteRole: {  }
  uiRoleID: {  }
  uiDiscardUnsavedRoleChanges: {  }
  uiOpenCallerChat: {  }
  reasonUseALowercaseIdentifierWithLettersDigitsAndHyphens: {  }
  reasonProcessDefinitionIsInvalid: {  }
  reasonChooseABundledTemplateOnlyForANewProcess: {  }
  reasonProcessAndStepNamesMustNotBeEmpty: {  }
  reasonInitializeAnAICraftProjectFirst: {  }
  reasonProcessTemplateMustBeARegularFile: {  }
  reasonProcessChangedOutsideTheEditorReloadSettingsBeforeSaving: {  }
  reasonCreateRoleValue0BeforeSavingThisProcess: { value0: string | number }
  reasonProcessTemplateIsTooLarge: {  }
  reasonProcessValue0ContainsInvalidJSONC: { value0: string | number }
  reasonRoleValue0HasNoInstructions: { value0: string | number }
  reasonTheProjectHasNoProjectRules: {  }
  reasonProcessFilenamesMustBeLowercaseIdentifiers: {  }
  reasonEnterAProcessNameAndNamesForAnySteps: {  }
  reasonChooseASupportedRoleForEachStep: {  }
  reasonAProcessWithThisIDAlreadyExistsChooseAnotherID: {  }
  reasonRoleInstructionsMustBeNonemptyUTF8TextAtMost2MiB: {  }
  reasonARoleWithThisIDAlreadyExists: {  }
  reasonRoleChangedOutsideTheEditorReloadSettingsBeforeDeleting: {  }
  reasonThisFilesystemDoesNotSupportLocalRoleDeletion: {  }
  reasonThisFilesystemDoesNotSupportLocalRulesRenaming: {  }
  reasonProjectRulesChangedBeforeRenamingTryAgain: {  }
  reasonExecutorInputMustBeAFileValue0: { value0: string | number }
  reasonExecutorInputMustNotBeEmptyValue0: { value0: string | number }
  reasonTaskDirectoryValue0AlreadyExistsChooseAnotherTaskID: { value0: string | number }
  reasonTheSelectedProcessDoesNotExist: {  }
  reasonFinishTheOpenTaskBeforeReopeningAnotherTaskRefreshIfTheProject: {  }
  reasonTheClosedTaskWasNotFound: {  }
  reasonWaitForTheActiveExecutorToFinishBeforeReopeningATask: {  }
  reasonTheCurrentTaskChangedOrIsAmbiguousRefreshTheProject: {  }
  reasonTheTaskStateFileIsMissing: {  }
  reasonTheCurrentStageChangedFromExpectedStepTheOriginalRequestWasNot: {  }
  reasonTheTaskIsAlreadyClosed: {  }
  reasonWaitForTheActiveExecutorToFinishBeforeChangingTheTask: {  }
  reasonTheRequestedStepIsNotInTheSavedProcess: {  }
  reasonCancelledStepsCannotBeSelected: {  }
  reasonOnlyTheCurrentRunningStepCanReturnToAnEarlierStep: {  }
  reasonReturnRequiresAnEarlierStepThatIsNotCancelled: {  }
  reasonOnlyTheCurrentRunningStepCanBeCompletedOrSkipped: {  }
  reasonTaskIdentifierMustMatchTheTaskDirectory: {  }
  reasonTaskTypeMustNameAProcessFile: {  }
  reasonTaskProcessContainsInvalidJSONC: {  }
  reasonStepStatesMustMatchTheProcessSteps: {  }
  reasonInvalidTaskIdentifier: {  }
  reasonExecutorHistoryBelongsToADifferentTask: {  }
  reasonExecutorHistoryContainsDuplicateAttemptIDs: {  }
  reasonTheRunMustBelongToTheOriginalTask: {  }
  reasonNewRecordsRequireTheirOriginalTaskIdentity: {  }
  reasonTheOriginalAttemptIsAlreadyRegistered: {  }
  reasonRunHistoryCannotBeChangedWhileMultipleTasksAreOpen: {  }
  reasonInvalidTaskOrStepID: {  }
  reasonOnlyTheOpenUnambiguousTaskCanBeChanged: {  }
  reasonTaskProcessMustBeARegularFile: {  }
  reasonTaskProcessChangedWhileLoadingRefreshBeforeSaving: {  }
  reasonWaitForTheTaskExecutorBeforeChangingItsModel: {  }
  reasonStepIsMissingFromTheTaskProcess: {  }
  reasonTheOriginalFileVersionIsRequired: {  }
  reasonTaskIsMissingOrInvalid: {  }
  reasonTheFileChangedOutsideTheEditorReloadItBeforeResettingThePrompt: {  }
  reasonTheGeneratedPromptMustNotContainNULBytes: {  }
  reasonTheGeneratedPromptIsTooLargeLimit2MiB: {  }
  reasonSpecifyExactlyOneRunIdOrAttemptId: {  }
  reasonTheConversationIsNotLinkedToThisRun: {  }
  reasonTheSessionProjectDiffersFromTheOriginalWorkspace: {  }
  reasonTheOriginalAttemptIsNotRecordedAtThisReadBoundary: {  }
  reasonAttemptIdMustContain1128LettersDigitsUnderscoresOrHyphens: {  }
  reasonTheAttemptIdAlreadyIdentifiesADifferentOriginalRequest: {  }
  reasonAcceptanceOfTheOriginalAssignmentIsNotEstablished: {  }
  reasonTheAcceptedOriginalDispatchHasNoMessageReceipt: {  }
  reasonLegacyRecordsCannotAcquireGuessedDispatchFacts: {  }
  reasonDispatchFactsCannotBeReversed: {  }
  reasonTheInitialMessageLinkIsImmutable: {  }
  reasonAnEstablishedDispatchReasonIsImmutable: {  }
  reasonAcceptanceRequiresTheNativeMessageIdentity: {  }
  reasonRejectionRequiresAnEstablishedReason: {  }
  reasonTheOriginalRunIdentityIsImmutable: {  }
  reasonArtifactPathMustBeInsideAicraft: {  }
  reasonArtifactIsOutsideTheSelectedProject: {  }
  reasonArtifactIsOutsideAicraft: {  }
  reasonArtifactDirectoryNestingIsTooDeep: {  }
  reasonTooManyArtifactsToDisplayLimit500Files: {  }
  reasonStopTheTaskExecutorBeforeDeletingStepArtifacts: {  }
  reasonStepArtifactsMustBeARegularDirectory: {  }
  reasonThisFilesystemDoesNotSupportLocalArtifactDeletion: {  }
  reasonArtifactMustBeARegularFile: {  }
  reasonArtifactIsTooLargeLimit2MiB: {  }
  reasonTheFileChangedWhileReadingReloadIt: {  }
  reasonThisFileCannotBeDisplayedAsUTF8Text: {  }
  reasonBinaryFilesAreNotSupportedByThisViewer: {  }
  reasonOnlyMdFilesCanBeEdited: {  }
  reasonMarkdownMustNotContainNULBytes: {  }
  reasonArtifactMustBeAnExistingRegularFile: {  }
  reasonTheFileChangedOutsideTheEditorYourChangesHaveNotBeenSavedReloa: {  }
  reasonEmptySessionPathSegment: {  }
  reasonEmptySessionProjectPath: {  }
  reasonInvalidStoredSessionSnapshot: {  }
  reasonStoredSessionHasNoValidProject: {  }
  reasonStoredSessionBelongsToAnotherProject: {  }
  reasonSessionSourceRemainedUnstable: {  }
  reasonAICraftAccountingRequiresTheSessionProjectDirectory: {  }
  reasonTheSessionDoesNotBelongToThisTask: {  }
  reasonCouldNotReadCompleteGitOutput: {  }
  reasonTheOperationReturnedWithoutPublicationConfirmation: {  }
  reasonTheSelectedProjectIsNoLongerRegisteredInDSH: {  }
  reasonTheFilesystemProviderCannotReadThisProject: {  }
  reasonTheSessionDirectoryIsNotARegisteredDSHProject: {  }
  reasonAICraftWatchDirectoryIsOutsideTheProject: {  }
  reasonTheActualCallerAndStandingPolicyMustBelongToTheRegisteredProje: {  }
  reasonTheOpenTaskIsAmbiguousOrInvalid: {  }
  reasonNoTaskIsOpenInTheCallingProject: {  }
  reasonAICraftHelpRequiresTheActualCallingAgent: {  }
  reasonExpectedStepAndTargetStepDoNotMatchTheSelectedAction: {  }
  reasonTaskWorkCouldNotBeCompletelyObserved: {  }
  reasonTheCallingConversationWorkCouldNotBeCompletelyObserved: {  }
  reasonTheCurrentTaskChangedOrIsAmbiguous: {  }
  reasonOnlyTheCurrentRunningStageCanStartAnExecutor: {  }
  reasonTheStageModelAssignmentChangedDuringLaunchPreparation: {  }
  reasonAnExecutorIsAlreadyActiveForThisTask: {  }
  reasonTheSavedPromptIsEmptyEditAndSaveValue0InputPromptMdBeforeStart: { value0: string | number }
  reasonTheNativeParentDiffersFromTheSavedRunLink: {  }
  reasonTheNativeMessageSenderDoesNotMatchTheSavedConversationPair: {  }
  reasonTheHostIsMissingRequiredNativeExecutionServicesValue0: { value0: string | number }
  reasonEarlyExecutorAccountingIsUnavailable: {  }
  reasonExecutorPresetUnavailable: { preset: string }
  edtPresetPermissionUnavailable: undefined
  reasonCannotSelectExecutorPreset: undefined
  reasonResolvedModelChangedDuringLaunch: undefined
  reasonEdtPresetProfileUnavailable: undefined
  reasonEdtPresetProfileChangedDuringLaunch: undefined
  reasonTaskDataChangedDuringLaunch: undefined
  reasonEdtPresetPermissionChangedDuringLaunch: undefined
  reasonTheActualCallingAgentIsNoLongerLive: {  }
  reasonTheHostMustProvideTheExactSpawnBackend: {  }
  reasonTheSpawnBackendCannotPrepareAContinuableExecutor: {  }
  reasonTheSpawnBackendDoesNotGuaranteeAFreshConversation: {  }
  reasonTheSpawnBackendCannotSelectExplicitExecutorModelOptions: {  }
  reasonTheOriginalWorkspaceDisappearedBeforeDispatch: {  }
  reasonTheAwaitedExecutorCreationListenerIsUnavailable: {  }
  reasonNativeExecutionServicesChangedAfterAdmission: {  }
  reasonTheReservedExecutorIdentityChangedBeforeDispatch: {  }
  reasonTheConversationSourceDoesNotBelongToTheOriginalProject: {  }
  reasonTheNativeConversationCutIsInconsistent: {  }
  originalDetails: {  }
  operationFailed: {  }
  outcomeUnknown: {  }
  savedRefreshFailed: {  }
  taskRequestTitle: { title: string | number }
  taskPathLabel: { path: string | number }
  notAssigned: {  }
  unavailable: {  }
  launchAwaiting: {  }
  launchFound: { outcome: string | number; availability: string | number }
  executorStarted: { sessionId: string | number }
  verificationForeign: {  }
  launchDocumentReadable: {  }
  automaticUpdatesEnded: {  }
  processMissing: {  }
  createProcess: {  }
  useTemplate: {  }
  addStep: {  }
  editStep: {  }
  invalidProcessId: {  }
  settingsLoadFailed: {  }
  loadingSettings: {  }
  moveStepUp: { number: string | number }
  moveStepDown: { number: string | number }
  editStepNumber: { number: string | number }
  removeStepNumber: { number: string | number }
  saveProcess: {  }
  editRoleId: { id: string | number }
  deleteRoleId: { id: string | number }
  saveRole: {  }
  deleting: {  }
  deleteRolePrompt: { id: string | number }
  saveBeforeClosing: {  }
  returnStepHint: {  }
  totalTaskTime: {  }
  time: {  }
  calculating: {  }
  detailedUsage: {  }
  details: {  }
  runStatistics: {  }
  taskStatistics: {  }
  chatStatistics: {  }
  local: {  }
  na: {  }
  hours: { value: string | number }
  minutes: { value: string | number }
  seconds: { value: string | number }
  modelProvider: {  }
  requests: {  }
  tokens: {  }
  input: {  }
  output: {  }
  cacheHit: {  }
  estimatedCost: {  }
  estimatedCostUsd: {  }
  tariffPeriod: {  }
  tokenCategory: {  }
  uncachedInput: {  }
  cachedInput: {  }
  peak: {  }
  offPeak: {  }
  statisticsTariffs: {  }
  statisticsHint: {  }
  requestGroup: {  }
  knowledgeGroup: {  }
  invalidTaskState: {  }
  taskReadAccessDenied: {  }
  taskReadSourceUnavailable: {  }
  invalidProcess: {  }
  invalidRunHistory: {  }
  sessionCatalogUnconfirmed: { }
  sourceUnavailable: {  }
  taskDirectoryRequired: {  }
  ambiguousTasks: {  }
  statisticsSourceMissing: { id: string | number }
  statisticsIncomplete: { detail: string | number }
  reasonTheInitialNativeTurnIsNotEstablishedAtThisReadBoundary: {  }
  reasonNoMessageWasSelected: {  }
  reasonTheReservedExecutorIdentityWasNotPublished: {  }
  reasonTheObservedConversationHasNoCompletedDSHTurn: {  }
  reasonTheDeliveryOfTheInitialResultIsNotLinkedToASpecificNativeNotif: {  }
  reasonTheOriginalMessageSourceIsUnavailable: {  }
  reasonTheSelectedInputIsNotRetainedInTheObservedPrefix: {  }
  reasonTheOriginalInputCannotBeLinkedToAResponse: {  }
  reasonAnotherNativeInputPreventsLinkingLaterOutputToThisExactMessage: {  }
  reasonNativeControlOutputDoesNotEstablishARelatedAnswer: {  }
  reasonTheSavedRunHasNoCompletedDSHTurn: {  }
  reasonSomeSessionStatisticsAreUnavailable: {  }
  reasonEarlierSubagentUsageMayBeMissing: {  }
  reasonDelegationAccountingMetadataIsUnavailable: {  }
  reasonSomeTimingDataIsUnavailable: {  }
  reasonSubagentDiscoveryIsUnavailable: {  }
  reasonExternalSubagentUsageIsUnavailable: {  }
  reasonSomeRequestsDidNotReportCompleteTokenUsage: {  }
  reasonSomeRequestsDidNotReportCacheDetails: {  }
  reasonNativeJobObservationIsUnavailable: {  }
  reasonNativeJobEventsUnavailableValue0: { value0: string | number }
  reasonNativeDescendantDiscoveryIsUnavailable: {  }
  reasonValue0Value1: { value0: string | number; value1: string | number }
  reasonValue0ExternalExecutionStateIsNotEstablished: { value0: string | number }
  reasonRelatedNativeWorkChangedDuringDiscovery: {  }
  reasonNativeJobServiceChangedDuringDiscovery: {  }
  constraintProcessStepIDsMustBeUnique: {  }
  constraintAddAtLeastOneStepBeforeCreatingATask: {  }
  constraintStepIDsMustBeUnique: {  }
  constraintOnlyOneStepMayBeCurrent: {  }
  constraintAttemptRecordsRequireAllDurableLinkageFields: {  }
  constraintRunRequestMustNameTheSavedStep: {  }
  constraintAcceptedDispatchRequiresItsNativeMessageID: {  }
  constraintInitialNativeMessageLinksMustAgree: {  }
  constraintNativeChildExecutionRequiresItsActualCallerAndExactSpawnBackend: {  }
  reasonRunPublicationUnconfirmed: { phase: string | number }
  constraintStandaloneExecutionLinks: {  }
  initializing: {  }
  initializeProject: {  }
  selectProcess: {  }
  executionInputsUnavailable: {  }
  runHistoryReadFailed: { path: string | number }
  prepareFirst: {  }
  taskAlreadyOpen: { id: string | number }
  addProcessFirst: {  }
  addStepsFirst: {  }
  projectReadFailed: {  }
  materialsReadFailed: {  }
  dispatchRejected: {  }
  conversationUnavailable: { id: string | number }
  validationMinimum: { field: string | number; minimum: string | number }
  validationMaximum: { field: string | number; maximum: string | number }
  validationFormat: { field: string | number; format: string | number }
  validationChoice: { field: string | number; values: string | number }
  validationType: { field: string | number; expected: string | number }
  validationUnknownFields: { fields: string }
  validationField: { field: string | number }
  dshTurnEnded: { kind: string | number }
  available: {  }
  unknown: {  }
  active: {  }
  inactive: {  }
  taskId: {  }
  initializeHint: {  }
  processIdHint: {  }
  resetPromptHint: {  }
  resetPromptWarning: {  }
  deleteMaterialsPrompt: {  }
  launchUnconfirmed: {  }
  processScopeHint: {  }
  newProcessHint: {  }
  unsavedNavigationHint: {  }
  taskIdHint: {  }
  missingInput: { path: string | number }
  taskChangeConfirmed: {  }
  reservedTaskId: {  }
  descriptionRequired: {  }
  documentReadFailed: {  }
  documentSaveFailed: {  }
  promptResetFailed: {  }
  processSaveFailed: {  }
  roleSaveFailed: {  }
  rolesReadFailed: {  }
  roleDeleteFailed: {  }
  outcomeUnknownMaterial: { path: string | number }
}
