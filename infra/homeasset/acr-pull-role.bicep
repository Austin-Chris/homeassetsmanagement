targetScope = 'resourceGroup'

@description('Existing ACR that the Container App must pull from.')
param containerRegistryName string

@description('Principal ID of the Container App managed identity.')
param principalId string

@description('Subscription-scoped role definition resource ID.')
param roleDefinitionId string

resource containerRegistry 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: containerRegistryName
}

resource registryPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(containerRegistry.id, principalId, roleDefinitionId)
  scope: containerRegistry
  properties: {
    principalId: principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: roleDefinitionId
  }
}
