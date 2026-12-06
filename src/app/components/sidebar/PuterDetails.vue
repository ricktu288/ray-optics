<template>
  <details class="ai-puter-details">
    <summary>{{ $t('simulator:sidebar.ai.connect.details') }}</summary>
    <p>{{ $t('simulator:sidebar.ai.connect.dataSharing') }}</p>
    <p>{{ $t('simulator:sidebar.ai.connect.session') }}</p>
    <p>{{ $t('simulator:sidebar.ai.connect.billing') }}</p>
    <a class="ai-connect-link" href="https://puter.com/dashboard" target="_blank"
      rel="noopener noreferrer">{{ $t('simulator:sidebar.ai.connect.manageBilling') }}</a>
  </details>
</template>

<style scoped>
summary {
  cursor: pointer;
}

p {
  margin: 6px 0;
}
</style>
