import { ref, shallowRef } from 'vue'
import { applySceneEdit, currentScene, restoreScene, sceneEditTool, systemPrompt } from './sceneAssistant'

export function createChatSession(provider) {
  const turns = ref([])
  const draft = ref('')
  const attachments = shallowRef([])
  const error = ref('')
  const pendingPrompt = ref('')
  let requestId = 0
  let retryingCodeRepair = false

  function invalidateRequest() {
    requestId++
    pendingPrompt.value = ''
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
      draft.value = turn.prompt
      attachments.value = turn.images
      retryingCodeRepair = turn.before.code !== undefined
      turns.value = turns.value.slice(0, index)
    } catch (err) {
      error.value = err.message
    }
  }

  async function send(repairErrors) {
    const repair = Boolean(repairErrors?.length)
    const images = repair ? [] : attachments.value
    const prompt = repair
      ? `Fix the following scene error(s). Preserve unrelated scene content.\n\n${repairErrors.join('\n')}`
      : draft.value.trim()
    if (!prompt || pendingPrompt.value) return
    const id = ++requestId
    error.value = ''
    pendingPrompt.value = prompt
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

      const turn = { prompt, images, before: base, reply: typeof result.text === 'string' ? result.text.trim() : '' }
      if (result.sceneJson !== undefined) {
        turn.editedScene = applySceneEdit(result.sceneJson, base)
        turn.reply ||= turn.editedScene ? 'Scene edit applied.' : 'This edit would leave the scene unchanged.'
      }
      if (!turn.reply) throw new Error('The model returned an empty reply.')
      turns.value.push(turn)
      if (!repair && draft.value.trim() === prompt) draft.value = ''
      if (!repair && attachments.value === images) attachments.value = []
      retryingCodeRepair = false
    } catch (err) {
      if (id === requestId) error.value = err.message
    } finally {
      if (id === requestId) pendingPrompt.value = ''
    }
  }

  return { turns, draft, attachments, error, pendingPrompt, send, newChat, editFrom }
}
