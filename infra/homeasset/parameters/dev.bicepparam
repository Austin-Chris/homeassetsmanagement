using '../containerapp.bicep'

param location = 'centralindia'
param environment = 'dev'

param containerAppsEnvironmentName = 'cae-agentic-rag-dev'
param containerAppsEnvironmentResourceGroup = 'rg-agentic-rag-dev'
param containerRegistryName = 'acragenticragdev8472'
param containerRegistryResourceGroup = 'rg-agentic-rag-dev'
param containerImage = ''
param entraTenantId = ''
param entraClientId = ''
param entraClientSecret = 'OVERRIDE_FROM_PROTECTED_SECRET'
param ownerObjectId = ''

param monthlyBudgetAmount = 1000
param budgetAlertEmail = ''
