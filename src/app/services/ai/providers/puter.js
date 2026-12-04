import { computed, ref } from 'vue'

const openAiEfforts = ['low', 'medium', 'high', 'xhigh', 'max']
const fallbackModels = [
  { id: 'openai/gpt-6-luna', name: 'GPT‑6 Luna' },
  { id: 'openai/gpt-6.2-sol', name: 'GPT‑6.2 Sol', efforts: openAiEfforts },
  { id: 'openai/gpt-6.2-astra', name: 'GPT‑6.2 Astra', efforts: openAiEfforts },
  { id: 'google/gemini-4-carbon', name: 'Gemini 4 Carbon', efforts: ['low', 'medium', 'high'] }
]
const ready = ref(false)
const connected = ref(false)
const checkingAccount = ref(false)
const username = ref('')
const allowance = ref(null)
const lastCost = ref(null)
const models = ref(fallbackModels)
const modelId = ref(fallbackModels[0].id)
const catalogUnavailable = ref(false)
const thinking = ref('')
const selectedModel = computed(() => models.value.find(model => model.id === modelId.value))
let accountRequest = 0

const usd = new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'USD', maximumFractionDigits: 8
})
const modelPrice = computed(() => {
  const cost = selectedModel.value.cost
  if (cost?.currency !== 'usd-cents' || !Number.isFinite(cost.tokens) || cost.tokens <= 0
      || !Number.isFinite(cost.input) || !Number.isFinite(cost.output)) return ''
  const perMillion = 1_000_000 / cost.tokens / 100
  return `${usd.format(cost.input * perMillion)} input / ${usd.format(cost.output * perMillion)} output per 1M tokens`
})

function formatCredit(microcents) {
  return usd.format(microcents / 100_000_000)
}

const credits = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

function formatAllowance({ remaining, monthUsageAllowance, unit }) {
  if (unit === 'credits') {
    return `${credits.format(remaining)} of ${credits.format(monthUsageAllowance)} Puter credits`
  }
  return `${formatCredit(remaining)} of ${formatCredit(monthUsageAllowance)}`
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
      const known = fallbackModels.find(model => id === model.id || id.endsWith(`:${model.id}`)
        || entry.id === model.id.split('/')[1])
      const variant = id.match(/:(free|flex|priority)$/)?.[1]
      const name = entry.name || known?.name
      available.set(id, {
        id,
        name: name && variant ? `${name} (${variant})` : name || id,
        efforts: known?.efforts,
        cost: entry.cost,
        acceptsImage: (entry.input_modalities ?? entry.architecture?.input_modalities)?.includes('image')
      })
      if (known === fallbackModels[0] && !variant) defaultId ??= id
    }
    if (!available.size) {
      catalogUnavailable.value = true
      return
    }
    if (!available.has(modelId.value)) {
      modelId.value = defaultId || available.keys().next().value
      thinking.value = ''
    }
    models.value = [...available.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    catalogUnavailable.value = false
  } catch {
    catalogUnavailable.value = true
  }
}

function sdkReady() {
  ready.value = Boolean(window.puter?.ai)
  connected.value = ready.value && window.puter.auth.isSignedIn()
  if (connected.value) {
    void refreshModels()
    void refreshAccount()
  }
}

export async function initialize() {
  if (!window.puter?.ai) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://js.puter.com/v2/'
      script.onload = resolve
      script.onerror = () => reject(new Error('Could not load Puter. Reload the page to retry.'))
      document.head.append(script)
    })
  }
  sdkReady()
}

export async function connect(switchAccount) {
  await window.puter.auth.signIn({ request_auth: switchAccount })
  if (switchAccount) {
    username.value = ''
    allowance.value = null
    lastCost.value = null
  }
  sdkReady()
}

export async function signOut() {
  await window.puter.auth.signOut()
  ++accountRequest
  checkingAccount.value = false
  username.value = ''
  allowance.value = null
  lastCost.value = null
  sdkReady()
}

function imageDataUrl(image) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read the attached image.'))
    reader.readAsDataURL(image)
  })
}

export async function complete({ messages, tool, images }) {
  try {
    const model = selectedModel.value
    const effort = thinking.value
    if (images.length) {
      if (model.acceptsImage === false) throw new Error('Select a model that accepts images, or remove the attachment.')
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
    const response = await window.puter.ai.chat(messages, {
      model: model.id,
      tools: [{ type: 'function', function: tool }],
      normalize: true,
      ...(effort && { reasoning_effort: effort })
    })
    lastCost.value = Number.isFinite(response.usage?.cost) ? response.usage.cost : null
    void refreshAccount()

    const { content } = response.message
    const calls = response.message.tool_calls ?? []
    if (!calls.length) return { text: content }
    if (calls.length !== 1 || calls[0].function.name !== tool.name) {
      throw new Error('The model returned an unexpected edit request. Try asking for one edit.')
    }
    const { summary, sceneJson } = JSON.parse(calls[0].function.arguments)
    if (typeof sceneJson !== 'string') throw new Error('The model did not return scene JSON.')
    return { text: summary, sceneJson }
  } catch (err) {
    if ((err?.code ?? err?.error?.code) === 'insufficient_funds') {
      void refreshAccount()
      throw new Error('This request exceeds your available Puter credit. Try a cheaper model or manage billing on Puter.')
    }
    throw new Error(err?.error?.message || err?.msg || err?.message || 'Puter could not answer. Try again.')
  }
}

export {
  ready, connected, checkingAccount, username, allowance, lastCost, models, modelId,
  catalogUnavailable, thinking, selectedModel, modelPrice, formatCredit, formatAllowance,
  refreshAccount, refreshModels
}
