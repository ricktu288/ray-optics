<!--
  Copyright 2025 The Ray Optics Simulation authors and contributors

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
-->

<template>
  <ToggleControl
    :label="$t('simulator:settings.showRayArrows.title')"
    v-model="showRayArrows"
    :layout="layout"
  />

  <ToggleControl
    :label="$t('simulator:settings.correctBrightness.title')"
    :popoverContent="$t('simulator:settings.correctBrightness.description')"
    v-model="correctBrightness"
    :layout="layout"
    :verticalOffset="25"
  />

  <ToggleControl
    :label="$t('main:simulateColors.title')"
    :popoverContent="$t('main:simulateColors.description') + '<br>' + $t('main:simulateColors.instruction') + '<br>' + $t('main:simulateColors.warning')"
    v-model="simulateColors"
    :layout="layout"
    :verticalOffset="50"
  />

  <NumberControl
    :label="$t('simulator:settings.gridSize.title')"
    :popover-content="(showGrid || snapToGrid) ? $t('simulator:sceneObjs.common.lengthUnitInfo') : ''"
    v-model="gridSize"
    :min="1"
    :default-value="20"
    :layout="layout"
    :disabled="!showGrid && !snapToGrid"
  />

  <NumberControl
    :label="$t('simulator:settings.observerSize.title')"
    v-model="observerSize"
    :min="1"
    :default-value="40"
    :layout="layout"
    :popover-content="(mode === 'observer') ? $t('simulator:sceneObjs.common.lengthUnitInfo') : ''"
    :disabled="mode !== 'observer'"
  />

  <NumberControl
    :label="$t('simulator:settings.lengthScale.title')"
    :popover-content="$t('simulator:settings.lengthScale.description')"
    v-model="lengthScale"
    :min="0.1"
    :max="10"
    :default-value="1"
    :layout="layout"
  />

  <ZoomControl
    :label="$t('simulator:settings.zoom.title')"
    v-model="zoom"
    :layout="layout"
  />

  <span 
    v-if="!shouldShowAdvancedSettings && !shouldShowAdvancedByDefault"
    id="showAdvancedSettings" 
    class="show-advanced-settings-toggle d-flex align-items-center gap-1"
    @click="handleShowAdvancedSettings"
  >
    <span class="show-advanced-settings-label">{{ $t('simulator:settings.showAdvancedSettings.title') }}</span>
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="currentColor" class="bi bi-chevron-down show-advanced-settings-chevron flex-shrink-0" viewBox="0 0 16 16" aria-hidden="true">
      <path fill-rule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708"/>
    </svg>
  </span>

  <Transition name="advanced-settings">
    <div v-if="shouldShowAdvancedSettings || shouldShowAdvancedByDefault" class="advanced-settings-container">
      <PopupSelectControl
        :label="$t('simulator:settings.theme.title')"
        :value="themeStore.isDefaultTheme.value ? 'default' : 'custom'"
        :display-fn="value => value === 'default' ? $t('simulator:common.defaultOption') : $t('simulator:common.customOption')"
        popup-target="themeModal"
        :layout="layout"
      />

      <PopupSelectControl
        :label="$t('simulator:settings.colorMode.title')"
        :value="colorMode"
        :display-fn="value => value === 'default' ? $t('simulator:common.defaultOption') : $t(`simulator:colorModeModal.${value}.title`)"
        :disabled="colorMode === 'default'"
        popup-target="colorModeModal"
        :popover-content="$t('simulator:settings.colorMode.description')"
        :layout="layout"
      />

      <NumberControl
        :label="$t('simulator:settings.redWavelength.title') + ' (nm)'"
        :popover-content="$t('simulator:settings.redWavelength.description')"
        v-model="redWavelength"
        :min="violetWavelength + 1"
        :max="Infinity"
        :default-value="620"
        :layout="layout"
        :disabled="!simulateColors"
      />

      <NumberControl
        :label="$t('simulator:settings.violetWavelength.title') + ' (nm)'"
        :popover-content="$t('simulator:settings.violetWavelength.description')"
        v-model="violetWavelength"
        :min="0"
        :max="redWavelength - 1"
        :default-value="420"
        :layout="layout"
        :disabled="!simulateColors"
      />

      <ToggleControl
        :label="$t('simulator:settings.keepNonVisibleLight.title') + '<sup style=\'color: #0006;\'>Beta</sup>'"
        :popover-content="$t('simulator:settings.keepNonVisibleLight.description')"
        v-model="keepNonVisibleLight"
        :layout="layout"
        :disabled="!simulateColors"
      />

      <NumberControl
        :label="$t('simulator:settings.rayPowerCutoff.title') + '<sup style=\'color: #0006;\'>Beta</sup>'"
        :popover-content="$t('simulator:settings.rayPowerCutoff.description')"
        v-model="rayPowerCutoff"
        :min="0"
        :default-value="0.000001"
        :layout="layout"
        :disabled="!correctBrightness"
      />

      <ToggleControl
        :label="$t('simulator:settings.rayPowerSampling.title') + '<sup style=\'color: #0006;\'>Beta</sup>'"
        :popover-content="$t('simulator:settings.rayPowerSampling.description')"
        v-model="rayPowerSampling"
        :layout="layout"
        :disabled="!correctBrightness"
      />

      <NumberControl
        :label="$t('simulator:settings.maxRayDepth.title')"
        :popover-content="$t('simulator:settings.maxRayDepth.description')"
        v-model="maxRayDepth"
        :min="0"
        :max="Infinity"
        :default-value="Infinity"
        :layout="layout"
      />
    </div>
  </Transition>

  <hr class="dropdown-divider">

  <PopupSelectControl
    :label="$t('simulator:settings.simulationEngine.title')"
    :value="simulationEngine"
    :display-fn="value => $t(`simulator:simulationEngineModal.${value}.shortTitle`) + (value === 'default' ? '' : '<sup style=\'color: #0006;\'>Beta</sup>')"
    display-html
    popup-target="simulationEngineModal"
    :popover-content="$t('simulator:settings.simulationEngine.description')"
    :layout="layout"
  />

  <SettingsWarning
    v-show="showEngineWarning"
    :layout="layout"
  >
    <span v-html="engineWarningText"></span>
  </SettingsWarning>

  <PopupSelectControl
    :label="$t('simulator:settings.language.title')"
    :value="lang"
    :display-fn="value => localeData[value]?.name || value"
    popup-target="languageModal"
    :layout="layout"
  />

  <SettingsWarning
    v-show="showLanguageWarning"
    :layout="layout"
  >
    <span v-html="warningText"></span>
  </SettingsWarning>
              
  <ToggleControl
    :label="$t('simulator:settings.autoSyncUrl.title')"
    :popoverContent="$t('simulator:settings.autoSyncUrl.description')"
    v-model="autoSyncUrl"
    :layout="layout"
  />

  <ToggleControl
    :label="$t('simulator:settings.showSidebar.title')"
    :popoverContent="$t('simulator:settings.showSidebar.description')"
    v-model="showSidebar"
    :layout="layout"
  />

  <ToggleControl
    :label="$t('simulator:settings.showStatusBox.title')"
    :popoverContent="$t('simulator:settings.showStatusBox.description')"
    v-model="showStatus"
    :layout="layout"
  />

  <ToggleControl
    :label="$t('simulator:settings.showSimulatorControls.title')"
    :popoverContent="$t('simulator:settings.showSimulatorControls.description')"
    v-model="showSimulatorControls"
    :layout="layout"
  />

  <ToggleControl
    v-if="layout === 'desktop'"
    id="show_help_popups"
    :label="$t('simulator:settings.showHelpPopups.title')"
    :popoverContent="$t('simulator:settings.showHelpPopups.description')"
    v-model="help"
    :layout="layout"
  />

  <div v-if="layout === 'desktop'" class="advanced-help" v-html="$t('simulator:settings.advancedHelp')"></div>

</template>

<script>
/**
 * @module SettingsList
 * @description The Vue component for the list of settings in the SettingsBar component.
 * @vue-prop {String} layout - The layout of the toolbar. Can be 'mobile' or 'desktop'.
 */
import { vTooltipPopover } from '../../directives/tooltip-popover'
import { useSceneStore } from '../../store/scene'
import { usePreferencesStore } from '../../store/preferences'
import ToggleControl from './controls/ToggleControl.vue'
import NumberControl from './controls/NumberControl.vue'
import ZoomControl from './controls/ZoomControl.vue'
import PopupSelectControl from './controls/PopupSelectControl.vue'
import RayDensityBar from './RayDensityBar.vue'
import LayoutAidsBar from './LayoutAidsBar.vue'
import SettingsWarning from './controls/SettingsWarning.vue'
import { computed, toRef, ref } from 'vue'
import i18next from 'i18next'
import { parseLinks } from '../../utils/links.js'
import { app } from '../../services/app.js'
import { useThemeStore } from '../../store/theme.js'
import { useStatus } from '../../composables/useStatus.js'
import { useSimulationEngineState } from '../../composables/useSimulationEngineState.js'

export default {
  name: 'SettingsList',
  components: {
    NumberControl,
    ToggleControl,
    ZoomControl,
    PopupSelectControl,
    RayDensityBar,
    SettingsWarning,
    LayoutAidsBar
  },
  directives: {
    'tooltip-popover': vTooltipPopover
  },
  props: {
    layout: String
  },
  setup() {
    const scene = useSceneStore()
    const preferences = usePreferencesStore()
    const themeStore = useThemeStore()
    const status = useStatus()
    const { activeEngineKind } = useSimulationEngineState()
    const colorMode = toRef(scene, 'colorMode')
    const lang = ref(window.lang)
    const localeData = ref(window.localeData)
    
    // State for advanced settings visibility
    const shouldShowAdvancedSettings = ref(false)
    
    const correctBrightness = computed({
      get: () => colorMode.value !== 'default',
      set: (value) => {
        // Only change to linear if currently in default mode
        // This preserves other color modes when toggling off
        if (value && colorMode.value === 'default') {
          colorMode.value = 'linear'
        } else if (!value) {
          colorMode.value = 'default'
        }
        app.editor.selectObj(app.editor.selectedObjIndex)
      }
    })

    // Determine if advanced settings should be shown by default based on their values
    const shouldShowAdvancedByDefault = computed(() => {
      // For color mode: show if value is neither 'default' nor 'linear'
      const colorModeNotDefault = colorMode.value !== 'default' && colorMode.value !== 'linear'
      
      // For theme: show if theme is not default
      const themeNotDefault = !themeStore.isDefaultTheme.value

      const rayPowerOptionsNotDefault =
        scene.rayPowerCutoff.value !== 1e-6 ||
        scene.rayPowerSampling.value !== false

      // For spectrum remapping: show if non-default
      const spectrumNotDefault =
        scene.redWavelength.value !== 620 ||
        scene.violetWavelength.value !== 420 ||
        scene.keepNonVisibleLight.value !== false

      // For max depth: show if non-default (i.e. not Infinity)
      const maxRayDepthNotDefault = scene.maxRayDepth.value !== Infinity

      // Add more conditions here as more advanced options are added
      return colorModeNotDefault ||
        themeNotDefault ||
        rayPowerOptionsNotDefault ||
        spectrumNotDefault ||
        maxRayDepthNotDefault
    })

    const rayPowerCutoff = computed({
      get: () => correctBrightness.value
        ? scene.rayPowerCutoff.value
        : 0.01,
      set: value => {
        scene.rayPowerCutoff.value = value
      }
    })

    const rayPowerSampling = computed({
      get: () => correctBrightness.value
        ? scene.rayPowerSampling.value
        : true,
      set: value => {
        scene.rayPowerSampling.value = value
      }
    })

    const rayDensity = computed(() =>
      scene.mode.value === 'rays' || scene.mode.value === 'extended'
        ? scene.rayModeDensity.value
        : scene.imageModeDensity.value
    )

    const showLanguageWarning = computed(() => {
      const TRANSLATION_THRESHOLD = 70
      const completeness = Math.round(localeData.value[lang.value].numStrings / localeData.value.en.numStrings * 100)
      return completeness < TRANSLATION_THRESHOLD
    })

    const warningText = computed(() => {
      const completeness = Math.round(localeData.value[lang.value].numStrings / localeData.value.en.numStrings * 100)
      return parseLinks(i18next.t('simulator:settings.language.lowFraction', { fraction: completeness + '%' }))
    })

    const showEngineWarning = computed(() => {
      const selectedEngine = preferences.simulationEngine.value
      if (selectedEngine === 'webgpu' || selectedEngine === 'automatic') return true

      return activeEngineKind.value === 'default' &&
        rayDensity.value > 0.2 &&
        status.simulatorStatus.value.timeElapsed > 250
    })

    const engineWarningText = computed(() => {
      const selectedEngine = preferences.simulationEngine.value
      if (selectedEngine === 'webgpu' || selectedEngine === 'automatic') {
        return parseLinks(i18next.t('simulator:settings.simulationEngine.performanceWarning'))
      }

      return parseLinks(i18next.t('simulator:settings.simulationEngine.legacyWarning'))
    })

    const handleShowAdvancedSettings = () => {
      shouldShowAdvancedSettings.value = true
    }

    return {
      colorMode: scene.colorMode,
      mode: scene.mode,
      showRayArrows: scene.showRayArrows,
      showGrid: scene.showGrid,
      gridSize: scene.gridSize,
      snapToGrid: scene.snapToGrid,
      observerSize: scene.observerSize,
      lengthScale: scene.lengthScale,
      zoom: scene.zoom,
      simulateColors: scene.simulateColors,
      redWavelength: scene.redWavelength,
      violetWavelength: scene.violetWavelength,
      keepNonVisibleLight: scene.keepNonVisibleLight,
      maxRayDepth: scene.maxRayDepth,
      rayPowerCutoff,
      rayPowerSampling,
      correctBrightness,
      autoSyncUrl: preferences.autoSyncUrl,
      showSidebar: preferences.showSidebar,
      showStatus: preferences.showStatus,
      showSimulatorControls: preferences.showSimulatorControls,
      help: preferences.help,
      simulationEngine: preferences.simulationEngine,
      lang,
      localeData,
      showLanguageWarning,
      warningText,
      showEngineWarning,
      engineWarningText,
      shouldShowAdvancedSettings,
      shouldShowAdvancedByDefault,
      handleShowAdvancedSettings,
      themeStore
    }
  }
}
</script>

<style scoped>
.advanced-help {
  font-size: 9pt;
  max-width: 280px;
}

#showAdvancedSettings {
  cursor: pointer;
  font-size: 14px;
  padding-top: 3px;
}

#showAdvancedSettings .show-advanced-settings-label,
#showAdvancedSettings .show-advanced-settings-chevron {
  color: var(--bs-secondary-color, #6c757d);
}

#showAdvancedSettings .show-advanced-settings-label {
  font-style: normal;
}

#showAdvancedSettings:hover .show-advanced-settings-label,
#showAdvancedSettings:hover .show-advanced-settings-chevron {
  color: #5c636a;
}

.advanced-settings-container {
  overflow: hidden;
}

/* Advanced settings transition animations */
.advanced-settings-enter-active {
  transition: max-height 0.3s ease-out;
}

.advanced-settings-leave-active {
  transition: max-height 0.3s ease-in;
}

.advanced-settings-enter-from {
  max-height: 0;
}

.advanced-settings-enter-to {
  max-height: 200px;
}

.advanced-settings-leave-from {
  max-height: 200px;
}

.advanced-settings-leave-to {
  max-height: 0;
}
</style>
