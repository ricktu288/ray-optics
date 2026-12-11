import i18next from 'i18next'
import { computed, ref } from 'vue'
import { usePreferencesStore } from '../../../store/preferences'

const fallbackModels = [
  { id: 'openai/gpt-6-luna', name: 'GPT‑6 Luna' },
  { id: 'openai/gpt-6.2-sol', name: 'GPT‑6.2 Sol' },
  { id: 'openai/gpt-6.2-astra', name: 'GPT‑6.2 Astra' },
  { id: 'google/gemini-4-carbon', name: 'Gemini 4 Carbon' }
]
const modelVariantSuffix = /:(free|flex|priority)$/
const savedConnectionKey = 'ray-optics.ai.puter-connected'
const connected = ref(false)
const checkingAccount = ref(false)
const username = ref('')
const allowance = ref(null)
const models = ref([])
const modelId = ref('')
const referenceInputPrice = ref(null)
const defaultModelId = ref('')
const catalogUnavailable = ref(false)
const selectedModel = computed(() => models.value.find(model => model.id === modelId.value))
let accountRequest = 0
let sdkLoad

export function hasSavedConnection() {
  try {
    return localStorage.getItem(savedConnectionKey) === '1'
  } catch {
    return false
  }
}

function saveConnection(isConnected) {
  try {
    if (isConnected) localStorage.setItem(savedConnectionKey, '1')
    else localStorage.removeItem(savedConnectionKey)
  } catch {
    // The connection still works for this page when browser storage is unavailable.
  }
}

function readInputPrice(entry) {
  const { costs, cost } = entry
  const currency = costs ? entry.costs_currency : cost?.currency
  const tokens = costs?.tokens ?? cost?.tokens
  const input = costs ? costs[entry.input_cost_key] : cost?.input
  if (currency !== 'usd-cents' || !Number.isFinite(tokens) || tokens <= 0
      || !Number.isFinite(input) || input < 0) return null
  return input / tokens
}


async function refreshAccount() {
  const request = ++accountRequest
  checkingAccount.value = true
  const { auth } = window.puter
  const [user, usage] = await Promise.allSettled([auth.getUser(), auth.getMonthlyUsage()])
  if (request !== accountRequest) return
  if (user.status === 'fulfilled') username.value = user.value?.username ?? ''
  const info = usage.status === 'fulfilled' ? usage.value?.allowanceInfo : null
  allowance.value = Number.isFinite(info?.remaining) && Number.isFinite(info?.monthUsageAllowance)
    ? info : null
  checkingAccount.value = false
}

async function refreshModels() {
  try {
    const catalog = await window.puter.ai.listModels()
    const available = new Map()
    let defaultId
    for (const entry of catalog) {
      const id = entry.puterId || entry.id
      if (!id) continue
      const modelNames = [id, entry.id, ...(Array.isArray(entry.aliases) ? entry.aliases : [])]
        .filter(name => typeof name === 'string')
        .map(name => name.replace(modelVariantSuffix, '').split(':').at(-1))
      const known = fallbackModels.find(model => modelNames.includes(model.id)
        || modelNames.includes(model.id.split('/')[1]))
      const variant = id.match(modelVariantSuffix)?.[1]
      const name = entry.name || known?.name
      available.set(id, {
        id,
        name: name && variant ? `${name} (${variant})` : name || id,
        inputPrice: readInputPrice(entry),
        acceptsImage: (entry.input_modalities ?? entry.architecture?.input_modalities)?.includes('image')
      })
      if (known === fallbackModels[0] && !variant) defaultId ??= id
    }
    if (!available.size) {
      catalogUnavailable.value = true
      return
    }
    const preferredId = usePreferencesStore().aiModel.value
    defaultModelId.value = defaultId ?? ''
    referenceInputPrice.value = available.get(defaultModelId.value)?.inputPrice ?? null
    modelId.value = preferredId ? (available.has(preferredId) ? preferredId : '') : defaultModelId.value
    models.value = [...available.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    catalogUnavailable.value = false
  } catch {
    catalogUnavailable.value = true
  }
}

function selectModel(id) {
  const preference = usePreferencesStore().aiModel
  modelId.value = id || defaultModelId.value
  preference.value = id
}

function sdkReady() {
  connected.value = window.puter.auth.isSignedIn()
  saveConnection(connected.value)
  if (connected.value) {
    void refreshModels()
    void refreshAccount()
  }
}

function loadSdk() {
  if (!sdkLoad) {
    sdkLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://js.puter.com/v2/'
      script.onload = resolve
      script.onerror = () => {
        script.remove()
        reject(new Error(i18next.t('simulator:sidebar.ai.errors.loadPuter')))
      }
      document.head.append(script)
    }).finally(() => {
      sdkLoad = undefined
    })
  }
  return sdkLoad
}

export async function restoreConnection() {
  if (!hasSavedConnection() || connected.value) return
  if (!window.puter?.ai) await loadSdk()
  sdkReady()
}

export async function connect(switchAccount) {
  if (!window.puter?.ai) {
    await loadSdk()
    if (navigator.userActivation?.isActive === false) return false
  }
  await window.puter.auth.signIn({ request_auth: switchAccount })
  if (switchAccount) {
    username.value = ''
    allowance.value = null
  }
  sdkReady()
  return connected.value
}

export async function signOut() {
  await window.puter.auth.signOut()
  ++accountRequest
  checkingAccount.value = false
  username.value = ''
  allowance.value = null
  sdkReady()
}

function imageDataUrl(image) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error(i18next.t('simulator:sidebar.ai.errors.readImage')))
    reader.readAsDataURL(image)
  })
}

export async function complete({ messages, tool, images, signal }) {
  try {
    const model = selectedModel.value
    if (!model) throw new Error(i18next.t('simulator:sidebar.ai.errors.modelUnavailable'))
    if (images.length) {
      if (model.acceptsImage === false) throw new Error(i18next.t('simulator:sidebar.ai.errors.imageUnsupported'))
      const imageParts = await Promise.all(images.map(async image => ({
        type: 'image_url',
        image_url: { url: await imageDataUrl(image) }
      })))
      const last = messages.at(-1)
      messages = [...messages.slice(0, -1), {
        ...last,
        content: [
          { type: 'text', text: last.content },
          ...imageParts
        ]
      }]
    }
    signal?.throwIfAborted()
    const response = await window.puter.ai.chat(messages, {
      model: model.id,
      tools: [{ type: 'function', function: tool }],
      normalize: true,
      signal
    })
    void refreshAccount()

    const { content } = response.message
    const calls = response.message.tool_calls ?? []
    if (!calls.length) return { text: content }
    if (calls.length !== 1 || calls[0].function.name !== tool.name) {
      throw new Error(i18next.t('simulator:sidebar.ai.errors.unexpectedEdit'))
    }
    const rawArguments = calls[0].function.arguments
    let args
    try {
      args = JSON.parse(rawArguments)
    } catch (err) {
      console.error('Could not parse AI tool arguments:', rawArguments)
      throw err
    }
    const { summary, sceneJson } = args
    if (typeof sceneJson !== 'string') throw new Error(i18next.t('simulator:sidebar.ai.errors.missingScene'))
    return { text: summary, sceneJson }
  } catch (err) {
    if (signal?.aborted) throw err
    if ((err?.code ?? err?.error?.code) === 'insufficient_funds') {
      void refreshAccount()
      throw new Error(i18next.t('simulator:sidebar.ai.errors.insufficientCredit'))
    }
    throw new Error(err?.error?.message || err?.msg || err?.message || i18next.t('simulator:sidebar.ai.errors.puterReply'))
  }
}

export {
  connected, checkingAccount, username, allowance, models, modelId, defaultModelId,
  catalogUnavailable, selectedModel, referenceInputPrice,
  refreshAccount, refreshModels, selectModel
}
