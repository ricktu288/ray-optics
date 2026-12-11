<template>
  <section class="ai-tab" aria-label="Ray Optics AI" @keydown.stop @keydown.esc="closePanelOnEscape" @keyup.stop @keypress.stop>
    <header class="ai-header" :class="{ 'ai-header-with-controls': connected, 'ai-header-floating': floatHeaderControls }">
      <div v-if="connected" ref="headerControls" class="ai-header-controls">
        <button v-if="turns.length || pendingTurn || proposalRepair" type="button" class="ai-header-bubble ai-new-chat"
          :disabled="connecting || signingOut" :aria-label="$t('simulator:sidebar.ai.newChat')"
          v-tooltip-popover="{ title: $t('simulator:sidebar.ai.newChat') }" @click="newChat">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 3H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8M7 9l.5-2 4.7-4.7a.9.9 0 0 1 1.3 1.3L8.8 8.5 7 9Z"
              stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button type="button" class="ai-header-bubble ai-quota-bubble" :aria-expanded="openPanel === 'quota'"
          :class="quotaColorClass"
          :aria-label="quotaButtonLabel" v-tooltip-popover="{ title: quotaButtonLabel }"
          aria-controls="ai-quota-panel" @click="togglePanel('quota')">
          <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <circle class="ai-quota-track" cx="18" cy="18" r="17" />
            <circle v-if="quotaPercent > 0" class="ai-quota-fill" cx="18" cy="18" r="17"
              pathLength="100" :stroke-dasharray="`${quotaPercent} 100`" transform="rotate(-90 18 18)" />
          </svg>
          <span aria-hidden="true">{{ quotaNumberLabel }}</span>
        </button>
        <button type="button" class="ai-header-bubble" :aria-expanded="openPanel === 'settings'"
          :aria-label="$t('simulator:sidebar.ai.account.settings')" v-tooltip-popover="{ title: $t('simulator:sidebar.ai.account.settings') }"
          aria-controls="ai-settings-panel" @click="togglePanel('settings')">
          <SettingsIcon />
        </button>
      </div>
      <div v-if="connected" ref="headerPopups" class="ai-header-popups">
        <section v-show="openPanel === 'quota'" id="ai-quota-panel" class="ai-header-panel" aria-labelledby="ai-quota-heading">
          <h2 id="ai-quota-heading">{{ $t('simulator:sidebar.ai.account.remaining') }}</h2>
          <div v-if="allowance" class="ai-quota-summary" :class="quotaColorClass">
            <div class="ai-quota-values">
              <strong>{{ allowanceLabel }}</strong>
              <span v-if="quotaPercent !== null">{{ quotaPercentLabel }}</span>
            </div>
            <progress v-if="quotaPercent !== null" :value="quotaPercent" max="100" aria-labelledby="ai-quota-heading"></progress>
          </div>
          <p v-else class="ai-panel-note">{{ $t(checkingAccount ? 'simulator:sidebar.ai.account.checking' : 'simulator:sidebar.ai.account.unavailable') }}</p>
          <p class="ai-panel-note">{{ $t('simulator:sidebar.ai.account.purchasedCredits') }}</p>
          <p class="ai-panel-note">{{ $t('simulator:sidebar.ai.account.notice') }}</p>
          <div class="ai-panel-actions">
            <button type="button" class="ai-panel-button" :disabled="busy || checkingAccount"
              @click="refreshAccount">{{ $t('simulator:sidebar.ai.account.refresh') }}</button>
            <a class="ai-connect-link" href="https://puter.com/dashboard" target="_blank"
              rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.manageBilling') }}</a>
          </div>
        </section>
        <section v-show="openPanel === 'settings'" id="ai-settings-panel" class="ai-header-panel" aria-labelledby="ai-settings-heading">
          <h2 id="ai-settings-heading">{{ $t('simulator:sidebar.ai.account.settings') }}</h2>
          <div class="ai-panel-account">
            <div class="ai-panel-account-label">
              <strong>{{ $t('simulator:sidebar.ai.account.title') }}</strong>
              <span v-if="username" class="ai-panel-note">{{ username }}</span>
            </div>
            <div class="ai-panel-actions">
              <button type="button" class="ai-panel-button" :disabled="busy"
                @click="connect(true)">{{ $t('simulator:sidebar.ai.account.switchAccount') }}</button>
              <button type="button" class="ai-panel-button" :disabled="busy"
                @click="signOut">{{ $t('simulator:sidebar.ai.account.signOut') }}</button>
            </div>
          </div>
          <fieldset class="ai-options" :disabled="busy">
            <label>
              {{ $t('simulator:sidebar.ai.account.model') }}
              <span v-if="referenceInputPrice > 0" class="ai-panel-note">
                {{ $t('simulator:sidebar.ai.account.inputPriceHint') }}
              </span>
              <select :value="modelId" class="form-select form-select-sm"
                :aria-describedby="hasExpensiveModel ? 'ai-expensive-model-hint' : undefined"
                @change="selectModel($event.target.value)">
                <option v-if="!modelId" value="" disabled>{{ $t('simulator:sidebar.ai.account.chooseModel') }}</option>
                <option v-for="model in models" :key="model.id" :value="model.id">
                  {{ modelOptionLabel(model) }}
                </option>
              </select>
            </label>
            <p v-if="hasExpensiveModel" id="ai-expensive-model-hint" class="ai-warning-hint" role="status">
              {{ $t('simulator:sidebar.ai.account.expensiveModelHint') }}
            </p>
          </fieldset>
          <div class="ai-panel-actions">
            <button type="button" class="ai-panel-button" :disabled="busy || !defaultModelId"
              @click="selectModel('')">{{ $t('simulator:sidebar.ai.account.resetModel') }}</button>
          </div>
          <a class="ai-connect-link" :href="externalChatbotUrl"
            target="_blank" rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.externalChatbot') }}</a>
          <p v-if="catalogUnavailable" class="ai-panel-note">
            {{ $t('simulator:sidebar.ai.account.catalogUnavailable') }}
            <button type="button" class="ai-panel-button" :disabled="busy"
              @click="refreshModels">{{ $t('simulator:sidebar.ai.account.retry') }}</button>
          </p>
        </section>
      </div>
      <div class="ai-header-body">
        <section v-if="!checkingConnection && !connected" class="ai-connect-card">
          <h2>{{ $t('simulator:sidebar.ai.connect.title') }}</h2>
          <p>{{ $t('simulator:sidebar.ai.connect.description') }}</p>
          <button type="button" class="btn btn-sm ai-connect-button"
            :disabled="busy" @click="connect()">{{ $t('simulator:sidebar.ai.connect.button') }}</button>
          <p class="ai-connect-sign-in">{{ $t('simulator:sidebar.ai.connect.signInHint') }}</p>
          <a class="ai-connect-link ai-external-chatbot" :href="externalChatbotUrl"
            target="_blank" rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.externalChatbot') }}</a>
        </section>
        <template v-else-if="connected">
          <section v-if="!usageNoticeDismissed" class="ai-connect-card ai-usage-notice">
            <button type="button" class="ai-dismiss-notice"
              :aria-label="$t('simulator:sidebar.ai.account.dismiss')" v-tooltip-popover="{ title: $t('simulator:sidebar.ai.account.dismiss') }"
              @click="dismissUsageNotice">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              </svg>
            </button>
            <h2>{{ $t('simulator:sidebar.ai.account.noticeTitle') }}</h2>
            <p>{{ $t('simulator:sidebar.ai.account.notice') }}</p>
          </section>
        </template>
      </div>
    </header>
    <div class="ai-chat" :class="{ 'ai-chat-signed-out': !connected, 'ai-chat-empty': !turns.length && !pendingTurn, 'ai-chat-under-controls': floatHeaderControls }" ref="chat">
      <div v-if="!turns.length && !pendingTurn" class="ai-starter-group">
        <h2 class="ai-starter-heading">{{ $t('simulator:sidebar.ai.starters.heading') }}</h2>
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
        <p class="ai-send-reminder">{{ $t('simulator:sidebar.ai.connect.sendReminder') }}</p>
      </div>
      <div v-for="(turn, index) in displayTurns" :key="index" class="ai-turn">
        <div class="ai-user-message">
          <button v-if="index < turns.length" type="button" class="ai-restore-button" :disabled="composerDisabled"
            :aria-label="$t('simulator:sidebar.ai.chat.restoreAndEdit')"
            v-tooltip-popover="{ title: $t('simulator:sidebar.ai.chat.restoreAndEdit') }" @click="restoreAndEdit(index)">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <path d="M2.5 7a5.6 5.6 0 1 1 .8 4.4M2.5 3v4h4"
                stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <div class="ai-chat-bubble ai-user-bubble" :aria-label="$t('simulator:sidebar.ai.chat.you')">
            <div v-if="turn.images.length" class="ai-sent-images">
              <img v-for="(image, imageIndex) in turn.images" :key="imageIndex"
                :src="sentImageUrls.get(image)" :alt="image.name" v-tooltip-popover="{ title: image.name }">
            </div>
            <p v-if="turn.repair" class="ai-bubble-note">{{ $t('simulator:sidebar.ai.chat.repairRequest') }}</p>
            <p v-if="turn.message" class="ai-bubble-text">{{ turn.message }}</p>
          </div>
        </div>
        <div v-if="!turn.pending" class="ai-chat-bubble ai-assistant-bubble"
          :aria-label="$t('simulator:sidebar.ai.chat.assistant')">
          <p v-if="turn.reply" class="ai-bubble-text">{{ turn.reply }}</p>
          <p v-if="turn.invalidScene" class="ai-bubble-note">{{ $t('simulator:sidebar.ai.chat.invalidScene') }}</p>
          <p v-else-if="turn.editedScene" class="ai-bubble-note">{{ $t('simulator:sidebar.ai.chat.sceneEdited') }}</p>
        </div>
        <p v-else class="ai-chat-bubble ai-assistant-bubble ai-bubble-note ai-thinking" role="status">
          {{ $t('simulator:sidebar.ai.chat.thinking') }}
          <span class="ai-thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>
        </p>
      </div>
    </div>
    <form class="ai-form" :class="{ 'ai-form-drag-over': fileDragDepth > 0 && !attachDisabled, 'ai-form-signed-out': !connected }"
      @submit.prevent="sendDraft" @dragenter="onImageDragEnter" @dragleave="onImageDragLeave"
      @dragover="onImageDragOver" @drop="dropImages">
      <textarea ref="draftInput" v-model="draft" class="ai-draft" rows="2" :disabled="composerDisabled"
        :aria-label="$t('simulator:sidebar.ai.composer.message')"
        :aria-describedby="composerDescriptionIds"
        :placeholder="$t('simulator:sidebar.ai.composer.placeholder')"
        @keydown.enter="onDraftEnter" @paste="pasteImages"></textarea>
      <div class="ai-composer-actions">
        <input ref="imageInput" type="file" :accept="imageTypes.join(',')" multiple hidden
          :disabled="attachDisabled" @change="chooseImages">
        <button type="button" class="ai-icon-button" :disabled="attachDisabled"
          :aria-label="$t('simulator:sidebar.ai.composer.attachImages')"
          v-tooltip-popover="{ title: $t('simulator:sidebar.ai.composer.attachImages'), placement: 'top' }" @click="imageInput.click()">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m6 9.5 4.5-4.6a1.5 1.5 0 0 1 2.1 2.1l-5.1 5.2a3 3 0 0 1-4.2-4.3l5.2-5.3" />
          </svg>
        </button>
        <button v-if="pendingTurn" type="button" class="ai-icon-button ai-send"
          :aria-label="$t('simulator:sidebar.ai.composer.cancelSend')"
          v-tooltip-popover="{ title: $t('simulator:sidebar.ai.composer.cancelSend'), placement: 'top' }"
          @click="cancelDraft">
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" /></svg>
        </button>
        <button v-else type="submit" class="ai-icon-button ai-send" :disabled="sendDisabled"
          :aria-label="$t('simulator:sidebar.ai.composer.send')"
          v-tooltip-popover="{ title: $t('simulator:sidebar.ai.composer.send'), placement: 'top' }">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3m-4 4 4-4 4 4" /></svg>
        </button>
      </div>
      <div v-if="previews.length" class="ai-previews">
        <div v-for="({ image, url }, index) in previews" :key="url" class="ai-preview">
          <img :src="url" :alt="image.name" v-tooltip-popover="{ title: image.name, placement: 'top' }">
          <button type="button" class="ai-icon-button ai-remove" :disabled="composerDisabled"
            :aria-label="$t('simulator:sidebar.ai.composer.removeImage', { name: image.name })"
            v-tooltip-popover="{ title: $t('simulator:sidebar.ai.composer.removeImage', { name: image.name }), placement: 'top' }"
            @click="attachments = attachments.filter((_, i) => i !== index)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>
          </button>
        </div>
      </div>
      <p v-if="connected && (proposalRepair || hasSceneErrors)" id="ai-repair-hint" class="ai-composer-hint ai-repair-hint">
        {{ $t(proposalRepair ? 'simulator:sidebar.ai.composer.proposalRepairHint' : 'simulator:sidebar.ai.composer.repairHint') }}
      </p>
      <p v-if="hasLargeScene" id="ai-large-scene-hint" class="ai-composer-hint ai-warning-hint">
        {{ $t('simulator:sidebar.ai.composer.largeSceneHint') }}
      </p>
      <p v-if="error" class="ai-composer-hint ai-repair-hint" role="alert">{{ error }}</p>
      <p v-else-if="connected && !selectedModel && (models.length || catalogUnavailable)"
        class="ai-composer-hint ai-repair-hint" role="alert">
        {{ $t('simulator:sidebar.ai.errors.modelUnavailable') }}
      </p>
      <span v-if="connected && textOnly" class="small ai-composer-hint">{{ $t('simulator:sidebar.ai.composer.textOnly') }}</span>
    </form>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import i18next from 'i18next'
import { createChatSession } from '../../services/ai/chatSession'
import * as puter from '../../services/ai/providers/puter'
import { activeErrors } from '../../composables/useStatus'
import { vTooltipPopover } from '../../directives/tooltip-popover'
import { applyTextareaAutoResize } from '../../utils/textareaAutoResize'
import { app } from '../../services/app'
import SettingsIcon from '../SettingsIcon.vue'

const externalChatbotUrl = 'https://github.com/ricktu288/ray-optics/tree/master/ai-tools'

const {
  connected, checkingAccount, username, allowance, models, modelId, defaultModelId,
  catalogUnavailable, selectedModel, referenceInputPrice,
  refreshAccount, refreshModels, selectModel
} = puter

const { turns, pendingTurn, draft, attachments, error, proposalRepair, send, cancelSend, newChat, editFrom } = createChatSession(puter)
const chat = ref(null)
const imageInput = ref(null)
const draftInput = ref(null)
const fileDragDepth = ref(0)
const connecting = ref(false)
const checkingConnection = ref(!connected.value && puter.hasSavedConnection())
const signingOut = ref(false)
const openPanel = ref('')
const headerControls = ref(null)
const headerPopups = ref(null)
const displayTurns = computed(() => {
  const pending = pendingTurn.value
  if (!pending) return turns.value.slice()
  return [...turns.value, { ...pending, pending: true }]
})
const sentImageUrls = shallowRef(new Map())
const usageNoticeKey = 'ray-optics.ai.puter-usage-notice-dismissed'
const usageNoticeDismissed = ref(false)
const floatHeaderControls = computed(() => connected.value && usageNoticeDismissed.value)
const busy = computed(() => connecting.value || signingOut.value || Boolean(pendingTurn.value))
const hasSceneErrors = computed(() => activeErrors.value.length > 0)
const largeSceneThreshold = 30_000
const sceneRevision = ref(0)
const sceneEncoder = new TextEncoder()
const hasLargeScene = computed(() => {
  // The simulator scene is not reactive. Recheck after a scene change event.
  sceneRevision.value
  if (!connected.value || !app.scene) return false
  return sceneEncoder.encode(app.scene.toJSON()).length >= largeSceneThreshold
})
const composerDescriptionIds = computed(() => [
  connected.value && (proposalRepair.value || hasSceneErrors.value) && 'ai-repair-hint',
  hasLargeScene.value && 'ai-large-scene-hint'
].filter(Boolean).join(' ') || undefined)
const quotaPercent = computed(() => {
  const info = allowance.value
  if (!info || info.monthUsageAllowance <= 0) return null
  return Math.min(100, Math.max(0, info.remaining / info.monthUsageAllowance * 100))
})
const quotaColorClass = computed(() => {
  if (quotaPercent.value === null || quotaPercent.value >= 50) return ''
  return quotaPercent.value < 20 ? 'ai-quota-low' : 'ai-quota-medium'
})
const quotaPercentLabel = computed(() => new Intl.NumberFormat(i18next.resolvedLanguage, {
  style: 'percent'
}).format(quotaPercent.value / 100))
const quotaNumberLabel = computed(() => quotaPercent.value === null
  ? '–'
  : new Intl.NumberFormat(i18next.resolvedLanguage, { maximumFractionDigits: 0 }).format(quotaPercent.value))
const quotaButtonLabel = computed(() => {
  const label = i18next.t('simulator:sidebar.ai.account.quota')
  return quotaPercent.value === null ? label : `${label}: ${quotaPercentLabel.value}`
})
const usd = new Intl.NumberFormat(i18next.resolvedLanguage, {
  style: 'currency', currency: 'USD', maximumFractionDigits: 8
})
const rateMultiplier = new Intl.NumberFormat(i18next.resolvedLanguage, { maximumSignificantDigits: 3 })

const hasExpensiveModel = computed(() => {
  const total = allowance.value
  const inputPrice = selectedModel.value?.inputPrice
  if (total?.unit !== 'credits' || !(total.monthUsageAllowance > 0)
      || inputPrice == null || !(referenceInputPrice.value > 0)) return false
  return (inputPrice / referenceInputPrice.value) / total.monthUsageAllowance > 0.015
})

function modelOptionLabel(model) {
  if (model.inputPrice == null || !(referenceInputPrice.value > 0)) return model.name
  return `${model.name} · ${rateMultiplier.format(model.inputPrice / referenceInputPrice.value)}×`
}
const credits = new Intl.NumberFormat(i18next.resolvedLanguage, { maximumFractionDigits: 2 })
const allowanceLabel = computed(() => {
  const { remaining, monthUsageAllowance, unit } = allowance.value
  if (unit === 'credits') {
    return i18next.t('simulator:sidebar.ai.account.allowanceCredits', {
      remaining: credits.format(remaining), total: credits.format(monthUsageAllowance)
    })
  }
  return i18next.t('simulator:sidebar.ai.account.allowanceAmount', {
    remaining: usd.format(remaining / 100_000_000), total: usd.format(monthUsageAllowance / 100_000_000)
  })
})

function togglePanel(panel) {
  openPanel.value = openPanel.value === panel ? '' : panel
}

function closePanelOnEscape(event) {
  if (!openPanel.value) return
  event.preventDefault()
  const trigger = headerControls.value?.querySelector('[aria-expanded="true"]')
  openPanel.value = ''
  trigger?.focus()
}

function closePanelOnOutsidePress(event) {
  if (!openPanel.value || headerControls.value?.contains(event.target) || headerPopups.value?.contains(event.target)) return
  openPanel.value = ''
}

function dismissUsageNotice() {
  usageNoticeDismissed.value = true
  try {
    localStorage.setItem(usageNoticeKey, '1')
  } catch {
    // The notice stays dismissed in this tab if browser storage is unavailable.
  }
}

async function restoreAndEdit(index) {
  if (!window.confirm(i18next.t('simulator:sidebar.ai.chat.confirmRestore'))) return
  if (!editFrom(index)) return
  await nextTick()
  draftInput.value?.focus()
}

async function signOut() {
  signingOut.value = true
  error.value = ''
  try {
    await puter.signOut()
    openPanel.value = ''
  } catch (err) {
    error.value = err?.msg || err?.message || i18next.t('simulator:sidebar.ai.signOutError')
  } finally {
    signingOut.value = false
  }
}

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const composerDisabled = computed(() => !connected.value || busy.value)
const textOnly = computed(() => selectedModel.value?.acceptsImage === false)
const attachDisabled = computed(() => composerDisabled.value || textOnly.value)
const sendDisabled = computed(() => composerDisabled.value || !selectedModel.value || (!draft.value.trim() && !hasSceneErrors.value && !proposalRepair.value)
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

watch(displayTurns, messages => {
  const previous = sentImageUrls.value
  const current = new Map()
  for (const image of new Set(messages.flatMap(turn => turn.images))) {
    current.set(image, previous.get(image) ?? URL.createObjectURL(image))
  }
  for (const [image, url] of previous) {
    if (!current.has(image)) URL.revokeObjectURL(url)
  }
  sentImageUrls.value = current
})

function sendDraft() {
  if (!sendDisabled.value) return send(activeErrors.value)
}

async function cancelDraft() {
  if (!cancelSend()) return
  await nextTick()
  draftInput.value?.focus()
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
function onSceneChanged() {
  sceneRevision.value++
  updateStarters()
}

onMounted(async () => {
  try {
    usageNoticeDismissed.value = localStorage.getItem(usageNoticeKey) === '1'
  } catch {
    // Show the notice when browser storage is unavailable.
  }
  updateStarters()
  document.addEventListener('sceneChanged', onSceneChanged)
  document.addEventListener('sceneObjsChanged', onSceneChanged)
  document.addEventListener('pointerdown', closePanelOnOutsidePress, true)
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
  if (checkingConnection.value) {
    try {
      await puter.restoreConnection()
    } catch (err) {
      error.value = err.message
    } finally {
      checkingConnection.value = false
    }
  }
})

onUnmounted(() => {
  for (const url of sentImageUrls.value.values()) URL.revokeObjectURL(url)
  draftResizeObserver?.disconnect()
  document.removeEventListener('sceneChanged', onSceneChanged)
  document.removeEventListener('sceneObjsChanged', onSceneChanged)
  document.removeEventListener('pointerdown', closePanelOnOutsidePress, true)
})

async function connect(switchAccount = false) {
  connecting.value = true
  error.value = ''
  try {
    const signedIn = await puter.connect(switchAccount)
    if (!signedIn) {
      error.value = i18next.t('simulator:sidebar.ai.connect.continueSignIn')
    } else if (switchAccount) {
      newChat()
    }
  } catch (err) {
    const message = err?.msg || err?.message || (typeof err === 'string' ? err : '')
    if (err?.error !== 'auth_window_closed'
        && message !== 'Authentication window was closed by the user without completing the process.') {
      error.value = message || i18next.t('simulator:sidebar.ai.errors.connectPuter')
    }
  } finally {
    connecting.value = false
  }
}

watch([() => turns.value.length, pendingTurn], async () => {
  await nextTick()
  if (chat.value) chat.value.scrollTop = chat.value.scrollHeight
})
</script>

<style scoped>
.ai-tab {
  --ai-header-button-size: 32px;
  --ai-header-controls-height: calc(var(--ai-header-button-size) + 4px);
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  color: #eee;
}

.ai-header {
  display: flex;
  flex-direction: column;
  max-height: 52%;
  flex-shrink: 0;
  padding: 12px 12px 0;
}

.ai-header-with-controls {
  padding-top: calc(12px + var(--ai-header-controls-height));
}

.ai-header-floating {
  padding-top: 0;
}

.ai-header-controls,
.ai-panel-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.ai-header-controls {
  position: absolute;
  z-index: 1;
  inset: 12px 12px auto;
  justify-content: flex-end;
  padding: 2px;
  pointer-events: none;
}

.ai-header-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
}

.ai-header-bubble {
  display: grid;
  place-items: center;
  width: var(--ai-header-button-size);
  height: var(--ai-header-button-size);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(57, 62, 67, 0.82);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: inherit;
  font-size: 12px;
  pointer-events: auto;
}

.ai-header-bubble:hover:enabled,
.ai-header-bubble[aria-expanded="true"] {
  background: rgba(75, 81, 88, 0.9);
}

.ai-new-chat {
  margin-right: auto;
}

.ai-quota-bubble,
.ai-quota-summary {
  --quota-fill: #75ce89;
}

.ai-quota-bubble {
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.ai-quota-medium {
  --quota-fill: #e6c45d;
}

.ai-quota-low {
  --quota-fill: #f07878;
}

.ai-quota-bubble > * {
  grid-area: 1 / 1;
}

.ai-quota-bubble svg {
  width: 100%;
  height: 100%;
  stroke-width: 2;
}

.ai-quota-track {
  stroke: rgba(255, 255, 255, 0.2);
}

.ai-quota-fill {
  stroke: var(--quota-fill);
}

.ai-quota-low .ai-quota-track {
  stroke: rgba(240, 120, 120, 0.3);
}

.ai-header-popups {
  position: absolute;
  z-index: 2;
  top: calc(18px + var(--ai-header-controls-height));
  right: 12px;
  width: min(300px, calc(100% - 24px));
  max-height: calc(100% - 30px - var(--ai-header-controls-height));
  overflow-y: auto;
  overscroll-behavior-y: contain;
  border-radius: 6px;
}

.ai-header-panel {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 6px;
  background: rgba(42, 46, 51, 0.94);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.ai-header-panel h2 {
  margin: 0;
  font-size: 14px;
}

.ai-quota-summary,
.ai-panel-account {
  display: grid;
  gap: 6px;
  padding: 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
}

.ai-quota-values {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.ai-quota-summary progress {
  width: 100%;
  height: 6px;
  accent-color: var(--quota-fill);
  color-scheme: dark;
}

.ai-panel-account-label {
  display: grid;
  gap: 2px;
}

.ai-panel-note {
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
}

.ai-panel-button {
  padding: 2px 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(55, 60, 65, 0.22);
  color: inherit;
}

.ai-panel-button:hover:enabled {
  background: rgba(255, 255, 255, 0.12);
}

.ai-panel-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ai-usage-notice {
  position: relative;
  margin-top: 6px;
}

.ai-usage-notice h2 {
  padding-inline-end: 22px;
}

.ai-header-panel p {
  margin: 0;
}

.ai-dismiss-notice {
  position: absolute;
  top: 6px;
  inset-inline-end: 6px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
}

.ai-dismiss-notice:hover {
  background: rgba(255, 255, 255, 0.12);
}

.ai-chat {
  isolation: isolate;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  padding: 12px;
}

.ai-chat-under-controls {
  padding-top: calc(12px + var(--ai-header-controls-height));
}

.ai-chat-empty {
  display: flex;
  flex-direction: column;
  container-type: size;
}

.ai-chat-empty > * {
  flex-shrink: 0;
}

.ai-chat-empty .ai-starter-group {
  margin-block: auto;
  padding-block: 12px;
}

.ai-chat-empty .ai-starters {
  gap: clamp(8px, calc(8cqh - 28px), 28px);
}

.ai-starter-heading {
  margin: 0 0 12px;
  font-size: 16px;
  color: rgba(255, 255, 255, 0.7);
}

.ai-chat-empty .ai-starter-heading {
  margin-bottom: clamp(12px, calc(5cqh - 12px), 20px);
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

.ai-connect-button {
  border-color: rgba(120, 210, 235, 0.45);
  background: rgba(86, 219, 240, 0.25);
  color: inherit;
}

.ai-connect-button:hover:enabled {
  background: rgba(86, 219, 240, 0.35);
  color: #fff;
}

.ai-bubble-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ai-bubble-note {
  margin: 0;
  color: rgba(255, 255, 255, 0.62);
  font-size: 11px;
}

.ai-options {
  display: grid;
  gap: 8px;
}

.ai-options label {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.ai-options select {
  appearance: auto;
  color-scheme: dark;
  color: inherit;
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.2);
  border-radius: 4px;
  font-size: inherit;
  padding-inline-end: 6px;
}

.ai-options select:focus {
  border-color: rgba(120, 198, 255, 0.6);
  box-shadow: none;
}

.ai-options select:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ai-turn {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.ai-turn:first-child {
  margin-top: 8px;
}

.ai-user-message {
  display: flex;
  align-self: flex-end;
  align-items: flex-start;
  gap: 4px;
  max-width: 87%;
}

.ai-chat-bubble {
  display: grid;
  gap: 5px;
  min-width: 0;
  padding: 7px 10px;
  border-radius: 14px;
  font-size: 13px;
}

.ai-user-bubble {
  border-top-right-radius: 6px;
  background: rgba(120, 198, 255, 0.18);
}

.ai-assistant-bubble {
  align-self: flex-start;
  max-width: 87%;
  border-top-left-radius: 6px;
  background: rgba(255, 255, 255, 0.09);
}

.ai-sent-images {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.ai-sent-images img {
  display: block;
  width: 72px;
  height: 72px;
  max-width: 100%;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.15);
  object-fit: contain;
}

.ai-restore-button {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-top: 3px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
}

.ai-restore-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ai-restore-button:hover:enabled {
  background: rgba(255, 255, 255, 0.12);
}

@media (hover: hover) {
  .ai-user-message:not(:hover) .ai-restore-button:not(:focus-visible) {
    opacity: 0;
  }
}

.ai-thinking {
  display: flex;
  align-items: center;
  gap: 5px;
}

.ai-thinking-dots {
  display: inline-flex;
  gap: 3px;
}

.ai-thinking-dots span {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}

@media (prefers-reduced-motion: no-preference) {
  .ai-thinking-dots span {
    animation: ai-thinking-pulse 1.2s ease-in-out infinite;
  }

  .ai-thinking-dots span:nth-child(2) {
    animation-delay: 0.15s;
  }

  .ai-thinking-dots span:nth-child(3) {
    animation-delay: 0.3s;
  }
}

@keyframes ai-thinking-pulse {
  0%, 60%, 100% {
    opacity: 0.35;
  }

  30% {
    opacity: 1;
  }
}

.ai-form,
.ai-starter {
  border-radius: 6px;
}

.ai-form {
  background: rgba(255, 255, 255, 0.06);
}

.ai-starter-group {
  margin: 11px;
}

.ai-starters {
  display: grid;
  gap: 8px;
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
  max-height: 40%;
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

.ai-repair-hint,
.ai-warning-hint {
  margin: 0;
  font-size: 11px;
}

.ai-repair-hint {
  color: #ffa2a2;
}

.ai-warning-hint {
  color: #e6c45d;
}

.ai-send-reminder {
  margin: 8px 0 0;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.62);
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

.ai-chat-signed-out .ai-starter-heading,
.ai-chat-signed-out .ai-turn,
.ai-chat-signed-out .ai-send-reminder,
.ai-draft:disabled,
.ai-starter:disabled,
.ai-icon-button:disabled {
  opacity: 0.6;
}
</style>
