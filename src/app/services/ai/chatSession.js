import i18next from 'i18next'
import { ref, shallowRef } from 'vue'
import { applySceneEdit, currentScene, restoreScene, InvalidSceneProposalError, sceneEditTool, systemPrompt } from './sceneAssistant'

function truncateDiagnostic(text) {
  const limit = 4_000
  if (text.length <= limit) return text
  const marker = '\n… [middle of diagnostic omitted] …\n'
  const head = 2_500
  return text.slice(0, head) + marker + text.slice(-(limit - head - marker.length))
}

export function createChatSession(provider) {
  const turns = ref([])
  const draft = ref('')
  const attachments = shallowRef([])
  const error = ref('')
  const pendingTurn = shallowRef(null)
  const proposalRepair = shallowRef(null)
  let requestId = 0
  let requestController
  let retryingCodeRepair = false

  function invalidateRequest() {
    requestId++
    requestController?.abort()
    requestController = undefined
    pendingTurn.value = null
    error.value = ''
  }

  function cancelSend() {
    const turn = pendingTurn.value
    if (!turn) return false
    invalidateRequest()
    draft.value = turn.originalDraft
    attachments.value = turn.images
    return true
  }

  function newChat() {
    invalidateRequest()
    turns.value = []
    draft.value = ''
    attachments.value = []
    proposalRepair.value = null
    retryingCodeRepair = false
  }

  function editFrom(index) {
    const turn = turns.value[index]
    error.value = ''
    try {
      restoreScene(turn.before)
      invalidateRequest()
      draft.value = turn.message
      attachments.value = turn.images
      proposalRepair.value = turn.beforeProposal ?? null
      retryingCodeRepair = turn.before.code !== undefined
      turns.value = turns.value.slice(0, index)
      return true
    } catch (err) {
      error.value = err.message
    }
  }

  async function send(repairErrors) {
    const rejected = proposalRepair.value
    const repair = Boolean(rejected || repairErrors?.length)
    const images = attachments.value
    const originalDraft = draft.value
    const message = originalDraft.trim()
    const request = rejected
      ? rejected.request
        + (message ? `\n\nAdditional user instructions:\n${message}` : '')
      : repair
      ? `Fix the following scene error(s). Preserve unrelated scene content.\n\n${truncateDiagnostic(repairErrors.join('\n'))}`
        + (message ? `\n\nAdditional user instructions:\n${message}` : '')
      : message
    const prompt = rejected
      ? `Fix the invalid scene proposal returned for the previous request. Preserve the intended edit and return complete valid scene JSON.\n\nOriginal request:\n${request}\n\nValidation error:\n${truncateDiagnostic(rejected.error)}\n\nRejected scene JSON:\n${rejected.json}`
      : request
    if (!prompt || pendingTurn.value) return
    const id = ++requestId
    requestController = new AbortController()
    const { signal } = requestController
    error.value = ''
    draft.value = ''
    attachments.value = []
    pendingTurn.value = { message, originalDraft, images, repair }
    const turn = {
      prompt: rejected ? ['Repair the previous invalid scene proposal.', message].filter(Boolean).join('\n\n') : request,
      message,
      images,
      repair,
      beforeProposal: rejected
    }
    let base
    try {
      base = currentScene(repair || retryingCodeRepair)
      if (rejected && (base.json !== rejected.base.json || base.code !== rejected.base.code)) {
        proposalRepair.value = null
        throw new Error(i18next.t('simulator:sidebar.ai.errors.sceneChanged'))
      }
      const sceneContext = base.code === undefined
        ? `Current scene JSON:\n${base.json}`
        : `Current simulator scene version: ${JSON.parse(base.json).version}\nCode tab contents (may be invalid JSON):\n${base.code}`
      const messages = turns.value.flatMap(turn => [
        { role: 'user', content: turn.prompt },
        { role: 'assistant', content: turn.reply || 'The proposed scene could not be applied.' }
      ])
      const result = await provider.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages,
          { role: 'user', content: `${sceneContext}\n\nRequest:\n${prompt}` }
        ],
        tool: sceneEditTool,
        images,
        signal
      })
      if (id !== requestId) return

      if (rejected && result.sceneJson === undefined) {
        throw new Error(i18next.t('simulator:sidebar.ai.errors.missingScene'))
      }
      turn.before = base
      turn.reply = typeof result.text === 'string' ? result.text.trim() : ''
      if (result.sceneJson !== undefined) {
        turn.editedScene = applySceneEdit(result.sceneJson, base)
        turn.reply ||= turn.editedScene ? 'Scene edit applied.' : 'This edit would leave the scene unchanged.'
      }
      if (!turn.reply) throw new Error(i18next.t('simulator:sidebar.ai.errors.emptyReply'))
      turns.value.push(turn)
      proposalRepair.value = null
      retryingCodeRepair = false
    } catch (err) {
      if (id === requestId) {
        if (err instanceof InvalidSceneProposalError) {
          turns.value.push({ ...turn, invalidScene: true })
          proposalRepair.value = { base, json: err.json, error: err.message, request }
        } else {
          if (!draft.value) draft.value = originalDraft
          if (!attachments.value.length) attachments.value = images
          error.value = err.message
        }
      }
    } finally {
      if (id === requestId) {
        requestController = undefined
        pendingTurn.value = null
      }
    }
  }

  return { turns, draft, attachments, error, pendingTurn, proposalRepair, send, cancelSend, newChat, editFrom }
}
