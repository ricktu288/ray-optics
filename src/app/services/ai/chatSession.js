import i18next from 'i18next'
import { ref, shallowRef } from 'vue'
import { applySceneEdit, currentScene, restoreScene, sceneEditTool, systemPrompt } from './sceneAssistant'

export function createChatSession(provider) {
  const turns = ref([])
  const draft = ref('')
  const attachments = shallowRef([])
  const error = ref('')
  const pendingTurn = shallowRef(null)
  let requestId = 0
  let retryingCodeRepair = false

  function invalidateRequest() {
    requestId++
    pendingTurn.value = null
    error.value = ''
  }

  function newChat() {
    invalidateRequest()
    turns.value = []
    draft.value = ''
    attachments.value = []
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
      retryingCodeRepair = turn.before.code !== undefined
      turns.value = turns.value.slice(0, index)
      return true
    } catch (err) {
      error.value = err.message
    }
  }

  async function send(repairErrors) {
    const repair = Boolean(repairErrors?.length)
    const images = attachments.value
    const originalDraft = draft.value
    const message = originalDraft.trim()
    const prompt = repair
      ? `Fix the following scene error(s). Preserve unrelated scene content.\n\n${repairErrors.join('\n')}`
        + (message ? `\n\nAdditional user instructions:\n${message}` : '')
      : message
    if (!prompt || pendingTurn.value) return
    const id = ++requestId
    error.value = ''
    draft.value = ''
    pendingTurn.value = { message, images, repair }
    try {
      const base = currentScene(repair || retryingCodeRepair)
      const sceneContext = base.code === undefined
        ? `Current scene JSON:\n${base.json}`
        : `Current simulator scene version: ${JSON.parse(base.json).version}\nCode tab contents (may be invalid JSON):\n${base.code}`
      const messages = turns.value.flatMap(turn => [
        { role: 'user', content: turn.prompt },
        { role: 'assistant', content: turn.reply }
      ])
      const result = await provider.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages,
          { role: 'user', content: `${sceneContext}\n\nRequest:\n${prompt}` }
        ],
        tool: sceneEditTool,
        images
      })
      if (id !== requestId) return

      const turn = { prompt, message, images, repair, before: base, reply: typeof result.text === 'string' ? result.text.trim() : '' }
      if (result.sceneJson !== undefined) {
        turn.editedScene = applySceneEdit(result.sceneJson, base)
        turn.reply ||= turn.editedScene ? 'Scene edit applied.' : 'This edit would leave the scene unchanged.'
      }
      if (!turn.reply) throw new Error(i18next.t('simulator:sidebar.ai.errors.emptyReply'))
      turns.value.push(turn)
      if (attachments.value === images) attachments.value = []
      retryingCodeRepair = false
    } catch (err) {
      if (id === requestId) {
        if (!draft.value) draft.value = originalDraft
        error.value = err.message
      }
    } finally {
      if (id === requestId) pendingTurn.value = null
    }
  }

  return { turns, draft, attachments, error, pendingTurn, send, newChat, editFrom }
}
