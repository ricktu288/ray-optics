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
  <div v-if="layout === 'desktop'" class="col-auto">
    <div class="row">
      <div class="btn-group" role="group">
        <div class="dropdown">
          <button class="btn shadow-none btn-secondary dropdown-toggle" type="button" id="optionsDropdown" data-bs-toggle="dropdown" aria-expanded="false">
            <SettingsIcon />
          </button>
          <div class="dropdown-menu" id="more-options-dropdown" aria-labelledby="optionsDropdown">
            <div class="container">
              <RayDensityBar layout="tablet" />
              <LayoutAidsBar layout="tablet" />
              <SettingsList layout="desktop" />
            </div>
          </div>
        </div>
      </div>
    </div>
    <div v-html="$t('simulator:settings.title')" class="row justify-content-center title d-none d-xxl-flex"></div>
    <div class="row justify-content-center title d-flex d-xxl-none" v-html="$t('simulator:settings.more')"></div>
  </div>

  <div v-if="layout === 'mobile'" class="col p-1">
    <button type="button" class="btn shadow-none btn-secondary w-100" data-bs-toggle="dropdown" data-bs-display="static">
      <SettingsIcon />
      <span class="d-none d-md-inline">{{ ' ' + $t('simulator:settings.more') }}</span>
    </button>
    <div class="dropdown-menu mobile-dropdown-menu">
      <div id="mobile-dropdown-options" class="mobile-dropdown">
        <div class="container" style="padding-bottom: 15px;">
          <RayDensityBar layout="mobile" />
          <LayoutAidsBar layout="mobile" />
          <SettingsList layout="mobile" />
        </div>
      </div>
    </div>
  </div>
</template>

<script>
/**
 * @module SettingsBar
 * @description The vue component for the 'Settings' (or 'More') section of the toolbar.
 * @vue-prop {String} layout - The layout of the toolbar. Can be 'mobile' or 'desktop'.
 */
import { vTooltipPopover } from '../../directives/tooltip-popover'
import RayDensityBar from './RayDensityBar.vue'
import LayoutAidsBar from './LayoutAidsBar.vue'
import SettingsList from './SettingsList.vue'
import SettingsIcon from '../SettingsIcon.vue'

export default {
  name: 'SettingsBar',
  components: {
    SettingsIcon,
    RayDensityBar,
    LayoutAidsBar,
    SettingsList
  },
  directives: {
    'tooltip-popover': vTooltipPopover
  },
  props: {
    layout: String
  },
}
</script>