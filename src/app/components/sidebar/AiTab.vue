<template>
  <section class="ai-tab" aria-label="Ray Optics AI" @keydown.stop @keyup.stop @keypress.stop>
    <div class="ai-chat" :class="{ 'ai-chat-signed-out': !connected }" ref="chat">
      <p v-if="connected" class="small">{{ $t('simulator:sidebar.ai.connect.editBehavior') }}</p>
      <template v-if="!connected">
        <section class="ai-connect-card">
          <h2>{{ $t('simulator:sidebar.ai.connect.title') }}</h2>
          <p>{{ $t('simulator:sidebar.ai.connect.description') }}</p>
          <button type="button" class="btn btn-sm ai-connect-button"
            :disabled="!ready || busy" @click="connect()">{{ $t('simulator:sidebar.ai.connect.button') }}</button>
          <p class="ai-connect-sign-in">{{ $t('simulator:sidebar.ai.connect.signInHint') }}</p>
          <details>
            <summary>{{ $t('simulator:sidebar.ai.connect.details') }}</summary>
            <p>{{ $t('simulator:sidebar.ai.connect.dataSharing') }}</p>
            <p>{{ $t('simulator:sidebar.ai.connect.session') }}</p>
            <p>{{ $t('simulator:sidebar.ai.connect.billing') }}</p>
            <a class="ai-connect-link" href="https://puter.com/dashboard" target="_blank" rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.manageBilling') }}</a>
          </details>
          <a class="ai-connect-link ai-external-chatbot" href="https://github.com/ricktu288/ray-optics/tree/master/ai-tools"
            target="_blank" rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.externalChatbot') }}</a>
        </section>
      </template>
      <fieldset v-else class="ai-options" :disabled="busy">
        <label class="ai-model">
          Model
          <select v-model="modelId" class="form-select form-select-sm" @change="thinking = ''">
            <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name }}</option>
          </select>
          <span v-if="modelPrice" class="small">{{ modelPrice }}</span>
        </label>
        <label>
          Thinking
          <select v-model="thinking" class="form-select form-select-sm">
            <option value="">Default</option>
            <option v-for="effort in selectedModel.efforts ?? []" :key="effort" :value="effort">
              {{ effort }}
            </option>
          </select>
        </label>
      </fieldset>
      <p v-if="connected && catalogUnavailable" class="small">
        Could not load the Puter model catalog.
        <button type="button" class="btn btn-sm btn-secondary" :disabled="busy" @click="refreshModels">Retry</button>
      </p>
      <details v-if="connected" class="ai-account small">
        <summary>Puter account<span v-if="username"> ({{ username }})</span></summary>
        <div v-if="allowance">
          Monthly allowance remaining:
          {{ formatAllowance(allowance) }}
        </div>
        <div v-else>{{ checkingAccount ? 'Checking monthly allowance…' : 'Monthly allowance unavailable' }}</div>
        <div v-if="lastCost !== null">Last reply cost: {{ formatCredit(lastCost) }}</div>
        <button type="button" class="btn btn-sm btn-secondary" :disabled="busy || checkingAccount"
          @click="refreshAccount">Refresh usage</button>
        <button type="button" class="btn btn-sm btn-secondary" :disabled="busy"
          @click="connect(true)">Switch account</button>
        <button type="button" class="btn btn-sm btn-secondary" :disabled="busy"
          @click="signOut">{{ $t('simulator:sidebar.ai.temporarySignOut') }}</button>
        <a href="https://puter.com/dashboard" target="_blank" rel="noopener noreferrer">Manage billing on Puter</a>
      </details>
      <button v-if="turns.length || pendingPrompt" type="button" class="btn btn-sm btn-secondary"
        :disabled="connecting" @click="newChat">New chat</button>
      <div v-if="!turns.length && !pendingPrompt" class="ai-starter-group">
        <h2 v-if="!connected" class="ai-starter-heading">{{ $t('simulator:sidebar.ai.starters.heading') }}</h2>
        <div class="ai-starters">
          <button v-for="starter in starters" :key="starter.id" type="button" class="ai-starter"
            :disabled="composerDisabled || (starter.image && attachDisabled)" @click="applyStarter(starter)">
            <span v-if="starter.parts"><template v-for="(part, index) in starter.parts" :key="index"><mark
              v-if="part.type === 'slot'" class="ai-starter-slot">{{ part.text }}</mark><code
              v-else-if="part.type === 'module'" class="ai-starter-module">{{ part.text }}</code><template
              v-else>{{ part.text }}</template></template></span>
            <span v-else>{{ starter.label }}</span>
          </button>
        </div>
      </div>
      <div v-for="(turn, index) in turns" :key="index" class="ai-turn">
        <div class="ai-user-header">
          <strong>You</strong>
          <button type="button" class="btn btn-sm btn-secondary" :disabled="connecting"
            title="Restore the scene and chat to before this message"
            @click="editFrom(index)">Edit from here</button>
        </div>
        <p class="ai-message">{{ turn.prompt }}</p>
        <p v-for="(image, imageIndex) in turn.images" :key="imageIndex" class="small ai-message">Image attached · {{ image.name }}</p>
        <p class="ai-message"><strong>AI</strong>{{ turn.reply }}</p>
        <div v-if="turn.editedScene" class="small">Scene edit applied</div>
      </div>
      <p v-if="pendingPrompt" class="ai-message"><strong>You</strong>{{ pendingPrompt }}</p>
      <p v-if="pendingPrompt" role="status">Thinking…</p>
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
    <button v-if="hasSceneErrors" type="button" class="btn btn-sm btn-secondary ai-fix"
      :disabled="!connected || busy" @click="sendRepair">Fix the error</button>
    <form class="ai-form" :class="{ 'ai-form-drag-over': fileDragDepth > 0 && !attachDisabled, 'ai-form-signed-out': !connected }"
      @submit.prevent="sendDraft" @dragenter="onImageDragEnter" @dragleave="onImageDragLeave"
      @dragover="onImageDragOver" @drop="dropImages">
      <textarea ref="draftInput" v-model="draft" class="ai-draft" rows="2" :disabled="composerDisabled"
        :aria-label="$t('simulator:sidebar.ai.composer.message')"
        :placeholder="$t('simulator:sidebar.ai.composer.placeholder')"
        @keydown.enter="onDraftEnter" @paste="pasteImages"></textarea>
      <div class="ai-composer-actions">
        <input ref="imageInput" type="file" :accept="imageTypes.join(',')" multiple hidden
          :disabled="attachDisabled" @change="chooseImages">
        <button type="button" class="ai-icon-button" :disabled="attachDisabled"
          :aria-label="$t('simulator:sidebar.ai.composer.attachImages')"
          :title="$t('simulator:sidebar.ai.composer.attachImages')" @click="imageInput.click()">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m6 9.5 4.5-4.6a1.5 1.5 0 0 1 2.1 2.1l-5.1 5.2a3 3 0 0 1-4.2-4.3l5.2-5.3" />
          </svg>
        </button>
        <button type="submit" class="ai-icon-button ai-send" :disabled="sendDisabled"
          :aria-label="$t('simulator:sidebar.ai.composer.send')"
          :title="$t('simulator:sidebar.ai.composer.send')">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3m-4 4 4-4 4 4" /></svg>
        </button>
      </div>
      <div v-if="previews.length" class="ai-previews">
        <div v-for="({ image, url }, index) in previews" :key="url" class="ai-preview">
          <img :src="url" :alt="image.name" :title="image.name">
          <button type="button" class="ai-icon-button ai-remove" :disabled="composerDisabled"
            :aria-label="$t('simulator:sidebar.ai.composer.removeImage', { name: image.name })"
            :title="$t('simulator:sidebar.ai.composer.removeImage', { name: image.name })"
            @click="attachments = attachments.filter((_, i) => i !== index)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>
          </button>
        </div>
      </div>
      <span v-if="connected && textOnly" class="small ai-composer-hint">{{ $t('simulator:sidebar.ai.composer.textOnly') }}</span>
      <span v-if="connected" class="small ai-composer-hint">{{ $t('simulator:sidebar.ai.connect.sendReminder') }}</span>
    </form>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import i18next from 'i18next'
import { createChatSession } from '../../services/ai/chatSession'
import * as puter from '../../services/ai/providers/puter'
import { activeErrors } from '../../composables/useStatus'
import { applyTextareaAutoResize } from '../../utils/textareaAutoResize'
import { app } from '../../services/app'

const {
  ready, connected, checkingAccount, username, allowance, lastCost, models, modelId,
  catalogUnavailable, thinking, selectedModel, modelPrice, formatCredit, formatAllowance,
  refreshAccount, refreshModels
} = puter

const { turns, pendingPrompt, draft, attachments, error, send, newChat, editFrom } = createChatSession(puter)
const chat = ref(null)
const imageInput = ref(null)
const draftInput = ref(null)
const fileDragDepth = ref(0)
const connecting = ref(false)
const signingOut = ref(false)
const busy = computed(() => connecting.value || signingOut.value || Boolean(pendingPrompt.value))
const hasSceneErrors = computed(() => activeErrors.value.length > 0)

function sendRepair() {
  return send(activeErrors.value)
}

async function signOut() {
  signingOut.value = true
  error.value = ''
  try {
    await puter.signOut()
  } catch (err) {
    error.value = err?.msg || err?.message || i18next.t('simulator:sidebar.ai.signOutError')
  } finally {
    signingOut.value = false
  }
}

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const composerDisabled = computed(() => !connected.value || busy.value)
const textOnly = computed(() => selectedModel.value.acceptsImage === false)
const attachDisabled = computed(() => composerDisabled.value || textOnly.value)
const sendDisabled = computed(() => composerDisabled.value || !draft.value.trim()
  || (attachments.value.length > 0 && textOnly.value))
const previews = ref([])
const starters = ref([])
const starterKey = 'simulator:sidebar.ai.starters'
let lastStarterContext

function makeContextualStarter(id, slotKey, options = {}) {
  const slot = i18next.t(`${starterKey}.${slotKey}`)
  const template = i18next.t(`${starterKey}.${id}`, { module: '\u0001', slot: '\u0002' })
  const parts = template.split(/([\u0001\u0002])/).map(text => {
    if (text === '\u0001') return { type: 'module', text: options.module }
    if (text === '\u0002') return { type: 'slot', text: slot }
    return { type: 'text', text }
  })
  return { id, parts, ...options }
}

function updateStarters() {
  const scene = app.scene
  const moduleIds = new Set()
  let objectCount = 0
  for (const obj of scene?.objs ?? []) {
    if (obj.constructor.type !== 'ModuleObj') {
      objectCount++
    } else if (scene.modules[obj.module]?.objs?.length) {
      moduleIds.add(obj.module)
    }
  }
  const eligibleModules = [...moduleIds].sort()
  const hasObjects = objectCount >= (eligibleModules.length ? 2 : 1)
  const context = JSON.stringify([hasObjects, eligibleModules])
  if (context === lastStarterContext) return
  lastStarterContext = context

  const concreteIds = Object.keys(i18next.getResource('en', 'simulator', 'sidebar.ai.starters.concrete'))
  const contextual = []
  if (hasObjects) {
    contextual.push(makeContextualStarter('groupObjects', 'objectsSlot'))
  }
  if (eligibleModules.length) {
    const module = eligibleModules[Math.floor(Math.random() * eligibleModules.length)]
    const property = `[${i18next.t(`${starterKey}.propertySlot`)}]`
    contextual.push(makeContextualStarter('addParameter', 'parameterSlot', {
      module,
      replacement: i18next.t(`${starterKey}.parameterReplacement`, { property }),
      selection: property
    }))
  }
  if (!contextual.length) {
    contextual.push(makeContextualStarter('image', 'imageSlot', {
      prompt: i18next.t(`${starterKey}.imagePrompt`),
      image: true
    }))
  }
  const concrete = []
  while (concrete.length + contextual.length < 3 && concreteIds.length) {
    const [id] = concreteIds.splice(Math.floor(Math.random() * concreteIds.length), 1)
    concrete.push({ id: `concrete.${id}`, label: i18next.t(`${starterKey}.concrete.${id}`) })
  }
  starters.value = [...concrete, ...contextual]
}

async function applyStarter(starter) {
  if (composerDisabled.value || (starter.image && attachDisabled.value)) return
  let start = 0
  let length = 0
  let prompt = starter.prompt ?? starter.label ?? ''
  if (starter.parts && !starter.image) {
    for (const part of starter.parts) {
      if (part.type === 'slot') {
        const selection = starter.selection ?? `[${part.text}]`
        const replacement = starter.replacement ?? selection
        start = prompt.length + replacement.indexOf(selection)
        length = selection.length
        prompt += replacement
      } else {
        prompt += part.text
      }
    }
  }
  draft.value = prompt
  if (starter.image) {
    imageInput.value.click()
    return
  }
  await nextTick()
  const input = draftInput.value
  if (!input) return
  input.focus()
  if (!length) start = draft.value.length
  input.setSelectionRange(start, start + length)
}

watch(attachments, (images, _, onCleanup) => {
  const entries = images.map(image => ({ image, url: URL.createObjectURL(image) }))
  previews.value = entries
  onCleanup(() => entries.forEach(({ url }) => URL.revokeObjectURL(url)))
})

function sendDraft() {
  if (!sendDisabled.value) return send()
}

function onDraftEnter(event) {
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!event.repeat) sendDraft()
}

function chooseImages(event) {
  const input = event.target
  const images = Array.from(input.files)
  input.value = ''
  attachImages(images)
}

function onImageDragOver(event) {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.stopPropagation()
  event.preventDefault()
  event.dataTransfer.dropEffect = attachDisabled.value ? 'none' : 'copy'
}

function onImageDragEnter(event) {
  if (event.dataTransfer?.types.includes('Files')) fileDragDepth.value++
}

function onImageDragLeave() {
  if (fileDragDepth.value > 0) fileDragDepth.value--
}

function dropImages(event) {
  fileDragDepth.value = 0
  const files = event.dataTransfer?.files
  if (!files?.length) return
  event.stopPropagation()
  event.preventDefault()
  attachImages(Array.from(files))
}

function pasteImages(event) {
  if (attachDisabled.value) return
  const images = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'))
  if (!images.length) return
  if (!event.clipboardData.getData('text/plain')) event.preventDefault()
  attachImages(images)
}

function attachImages(images) {
  if (attachDisabled.value || !images.length) return
  const validImages = images.filter(image => imageTypes.includes(image.type)
    && image.size > 0 && image.size <= 5_000_000)
  if (validImages.length) attachments.value = [...attachments.value, ...validImages]
  error.value = validImages.length === images.length
    ? ''
    : i18next.t('simulator:sidebar.ai.composer.invalidImage')
}

let draftResizeObserver
onMounted(async () => {
  updateStarters()
  document.addEventListener('sceneChanged', updateStarters)
  document.addEventListener('sceneObjsChanged', updateStarters)
  if (!CSS.supports('field-sizing', 'content')) {
    const resizeDraft = () => applyTextareaAutoResize(draftInput.value)
    watch(draft, resizeDraft, { flush: 'post' })
    let lastWidth
    draftResizeObserver = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (width === lastWidth) return
      lastWidth = width
      resizeDraft()
    })
    draftResizeObserver.observe(draftInput.value)
  }
  try {
    await puter.initialize()
  } catch (err) {
    error.value = err.message
  }
})

onUnmounted(() => {
  draftResizeObserver?.disconnect()
  document.removeEventListener('sceneChanged', updateStarters)
  document.removeEventListener('sceneObjsChanged', updateStarters)
})

async function connect(switchAccount = false) {
  connecting.value = true
  error.value = ''
  try {
    await puter.connect(switchAccount)
    if (switchAccount) newChat()
  } catch (err) {
    const message = err?.msg || err?.message || (typeof err === 'string' ? err : '')
    if (message !== 'Authentication window was closed by the user without completing the process.') {
      error.value = message || 'Could not connect to Puter.'
    }
  } finally {
    connecting.value = false
  }
}

watch([() => turns.value.length, pendingPrompt, error], async () => {
  await nextTick()
  if (chat.value) chat.value.scrollTop = chat.value.scrollHeight
})
</script>

<style scoped>
.ai-tab {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  color: #eee;
}

.ai-chat {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  padding: 12px;
}

.ai-chat-signed-out {
  display: flex;
  flex-direction: column;
  container-type: size;
}

.ai-chat-signed-out > * {
  flex-shrink: 0;
}

.ai-chat-signed-out .ai-starter-group {
  margin-block: auto;
  padding-block: 12px;
}

.ai-chat-signed-out .ai-starters {
  margin-top: 0;
  gap: clamp(8px, calc(8cqh - 28px), 28px);
}

.ai-starter-heading {
  margin: 0 0 clamp(12px, calc(5cqh - 12px), 20px);
  font-size: 13px;
}

.ai-connect-card {
  padding: 10px 12px;
  border: 1px solid rgba(120, 210, 235, 0.32);
  border-radius: 6px;
  background: rgba(100, 190, 220, 0.20);
  box-shadow: 0 0 0 1px rgba(100, 200, 230, 0.07);
  color: rgba(225, 246, 252, 0.94);
  font-size: 12px;
  line-height: 1.45;
}

.ai-connect-card h2 {
  margin: 0 0 6px;
  font-size: 15px;
}

.ai-connect-card p {
  margin: 0 0 8px;
}

.ai-connect-card .ai-connect-sign-in {
  margin: 4px 0 0;
}

.ai-external-chatbot {
  display: inline-block;
  margin-top: 8px;
}

.ai-connect-link {
  font-size: 11px;
  color: rgba(120, 198, 255, 0.9);
  text-decoration: none;
  text-underline-offset: 2px;
}

.ai-connect-link:hover,
.ai-connect-link:focus-visible {
  color: rgba(140, 218, 255, 0.95);
  text-decoration: underline;
}

.ai-connect-card details {
  margin-top: 8px;
}

.ai-connect-card details p {
  margin: 6px 0;
}

.ai-connect-card summary {
  cursor: pointer;
}

.ai-connect-button {
  border-color: rgba(120, 210, 235, 0.45);
  background: rgba(86, 219, 240, 0.25);
  color: inherit;
}

.ai-connect-button:hover:enabled {
  background: rgba(86, 219, 240, 0.35);
  color: #fff;
}

.ai-message {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ai-message strong {
  display: block;
}

.ai-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.ai-model {
  min-width: 0;
  max-width: 100%;
}

.ai-account {
  margin-bottom: 12px;
}

.ai-account button {
  margin: 4px 6px 4px 0;
}

.ai-turn {
  margin: 12px 0;
}

.ai-user-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.ai-form,
.ai-starter {
  border-radius: 6px;
}

.ai-form {
  background: rgba(255, 255, 255, 0.06);
}

.ai-starters {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

.ai-starter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 9px 10px;
  border: 0;
  background: rgba(255, 255, 255, 0.09);
  color: inherit;
  font-size: 13px;
  text-align: start;
  overflow-wrap: anywhere;
}

.ai-starter:hover:enabled {
  background: rgba(255, 255, 255, 0.15);
}

.ai-starter-slot {
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(120, 198, 255, 0.2);
  color: inherit;
}

.ai-starter-module {
  color: inherit;
  font-size: inherit;
}

.ai-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  max-height: 75%;
  overflow-y: auto;
  margin: 8px 12px;
  padding: 8px;
}

.ai-form-drag-over {
  background: rgba(120, 198, 255, 0.12);
  box-shadow: inset 0 0 0 1px rgba(120, 198, 255, 0.6);
}

.ai-form-signed-out {
  opacity: 0.8;
}

.ai-fix {
  align-self: flex-start;
  margin: 4px 12px;
}

.ai-draft {
  display: block;
  width: 100%;
  min-height: calc(2lh + 8px);
  max-height: min(12rem, 30vh);
  field-sizing: content;
  padding: 3px 6px;
  resize: none;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
}

.ai-draft::placeholder {
  color: rgba(255, 255, 255, 0.4);
}

.ai-draft:focus {
  outline: none;
  border-color: rgba(120, 198, 255, 0.6);
}

.ai-composer-actions,
.ai-previews {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ai-composer-actions {
  flex-wrap: nowrap;
}

.ai-previews,
.ai-composer-hint {
  grid-column: 1 / -1;
}

.ai-preview {
  position: relative;
}

.ai-preview img {
  display: block;
  width: 52px;
  height: 52px;
  object-fit: contain;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
}

.ai-icon-button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(55, 60, 65, 0.22);
  color: rgba(255, 255, 255, 0.84);
}

.ai-composer-actions .ai-icon-button {
  border: 0;
  border-radius: 50%;
  background: transparent;
}

.ai-composer-actions .ai-icon-button:hover:enabled {
  background: rgba(255, 255, 255, 0.12);
}

.ai-composer-actions .ai-send {
  background-color: rgba(192, 192, 192, 0.2);
  transition: background-color 0.2s;
}

.ai-composer-actions .ai-send:hover:enabled {
  background-color: rgba(168, 168, 168, 0.8);
  color: #fff;
}

.ai-icon-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ai-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 22px;
  height: 22px;
  background: #282c30;
}

.ai-remove:hover:enabled {
  background: #3e444a;
}

.ai-draft:disabled,
.ai-starter:disabled,
.ai-icon-button:disabled {
  cursor: not-allowed;
}

.ai-starter-heading,
.ai-draft:disabled,
.ai-starter:disabled,
.ai-icon-button:disabled {
  opacity: 0.6;
}
</style>
