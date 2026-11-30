<template>
  <section class="ai-tab" aria-label="Ray Optics AI" @keydown.stop @keyup.stop @keypress.stop>
    <div class="ai-chat" ref="chat">
      <p class="small">Sending a message shares the current scene JSON and any attached image with Puter and the selected model and uses your Puter allowance. AI scene edits apply automatically and can be restored from the chat.</p>
      <div v-if="!connected">
        <p class="small">Ray Optics cannot guarantee that bugs or security issues on this site will never cause unintended use of your Puter credits or charges to your Puter account. Review your Puter billing settings before connecting.</p>
        <button type="button" class="btn btn-sm btn-secondary"
          :disabled="!ready || busy" @click="connect()">Connect Puter</button>
      </div>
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
        <a href="https://puter.com/dashboard" target="_blank" rel="noopener noreferrer">Manage billing on Puter</a>
      </details>
      <button v-if="turns.length || pendingPrompt" type="button" class="btn btn-sm btn-secondary"
        :disabled="connecting" @click="newChat">New chat</button>
      <div v-for="(turn, index) in turns" :key="index" class="ai-turn">
        <div class="ai-user-header">
          <strong>You</strong>
          <button type="button" class="btn btn-sm btn-secondary" :disabled="connecting"
            title="Restore the scene and chat to before this message"
            @click="editFrom(index)">Edit from here</button>
        </div>
        <p class="ai-message">{{ turn.prompt }}</p>
        <p v-if="turn.image" class="small ai-message">Image attached · {{ turn.image.name }}</p>
        <p class="ai-message"><strong>AI</strong>{{ turn.reply }}</p>
        <div v-if="turn.editedScene" class="small">Scene edit applied</div>
      </div>
      <p v-if="pendingPrompt" class="ai-message"><strong>You</strong>{{ pendingPrompt }}</p>
      <p v-if="busy" role="status">{{ connecting ? 'Connecting…' : 'Thinking…' }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
    <button v-if="hasSceneErrors" type="button" class="btn btn-sm btn-secondary ai-fix"
      :disabled="!connected || busy" @click="sendRepair">Fix the error</button>
    <form v-if="connected" class="ai-form" @submit.prevent="send()">
      <div class="ai-attachment small">
        <input ref="imageInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif"
          hidden @change="chooseImage">
        <button type="button" class="btn btn-sm btn-secondary"
          :disabled="busy || selectedModel.acceptsImage === false" @click="imageInput.click()">Attach image</button>
        <span v-if="attachment">{{ attachment.name }}</span>
        <button v-if="attachment" type="button" class="btn btn-sm btn-secondary"
          :disabled="busy" @click="attachment = null">Remove</button>
        <span v-if="selectedModel.acceptsImage === false">This model accepts text only.</span>
      </div>
      <textarea v-model="draft" class="form-control form-control-sm" rows="2" aria-label="Message" @paste="pasteImage"
        placeholder="Ask about your scene or request an edit"></textarea>
      <button class="btn btn-sm btn-primary"
        :disabled="busy || !draft.trim() || (attachment && selectedModel.acceptsImage === false)">Send</button>
    </form>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { createChatSession } from '../../services/ai/chatSession'
import * as puter from '../../services/ai/providers/puter'
import { activeErrors } from '../../composables/useStatus'

const {
  ready, connected, checkingAccount, username, allowance, lastCost, models, modelId,
  catalogUnavailable, thinking, selectedModel, modelPrice, formatCredit, formatAllowance,
  refreshAccount, refreshModels
} = puter

const { turns, pendingPrompt, draft, attachment, error, send, newChat, editFrom } = createChatSession(puter)
const chat = ref(null)
const imageInput = ref(null)
const connecting = ref(false)
const busy = computed(() => connecting.value || Boolean(pendingPrompt.value))
const hasSceneErrors = computed(() => activeErrors.value.length > 0)

function sendRepair() {
  return send(activeErrors.value)
}

function chooseImage(event) {
  const input = event.target
  const image = input.files[0]
  input.value = ''
  if (!image) return
  attachImage(image)
}

function pasteImage(event) {
  const image = Array.from(event.clipboardData?.files ?? []).find(file => file.type.startsWith('image/'))
  if (!image || busy.value || selectedModel.value.acceptsImage === false) return
  if (!event.clipboardData.getData('text/plain')) event.preventDefault()
  attachImage(image)
}

function attachImage(image) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(image.type)
      || image.size === 0 || image.size > 5_000_000) {
    error.value = 'Choose a PNG, JPEG, WebP, or GIF image up to 5 MB.'
    return
  }
  error.value = ''
  attachment.value = image
}

onMounted(async () => {
  try {
    await puter.initialize()
  } catch (err) {
    error.value = err.message
  }
})

async function connect(switchAccount = false) {
  connecting.value = true
  error.value = ''
  try {
    await puter.connect(switchAccount)
    if (switchAccount) newChat()
  } catch (err) {
    error.value = err?.msg || err?.message || 'Could not connect to Puter.'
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

.ai-form {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: flex-end;
  gap: 8px;
  padding: 8px 12px;
}

.ai-fix {
  align-self: flex-start;
  margin: 4px 12px;
}

.ai-form textarea {
  flex: 1;
  min-width: 0;
  resize: none;
}

.ai-attachment {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
}
</style>
