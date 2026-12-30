targetScope = 'resourceGroup'

@description('Azure region for HomeAsset storage, identity, and Container App.')
param location string = resourceGroup().location

@description('Environment name used in the Container App and resource tags.')
@allowed([
  'dev'
  'prod'
])
param environment string = 'dev'

@description('Existing Container Apps Environment name.')
param containerAppsEnvironmentName string

@description('Resource group containing the existing Container Apps Environment.')
param containerAppsEnvironmentResourceGroup string

@description('Existing Azure Container Registry name.')
param containerRegistryName string

@description('Resource group containing the existing Azure Container Registry.')
param containerRegistryResourceGroup string

@description('Immutable ACR image reference to deploy.')
param containerImage string

@description('Microsoft Entra tenant ID for Container Apps Easy Auth.')
param entraTenantId string

@description('Microsoft Entra app registration client ID for Easy Auth.')
param entraClientId string

@description('Microsoft Entra client secret. Supply from a protected deployment secret, never source control.')
@secure()
param entraClientSecret string

@description('Microsoft Entra object ID of the single authorized HomeAsset owner.')
param ownerObjectId string

@description('Monthly budget in the subscription billing currency. This is an alert threshold, not a spending cap.')
@minValue(1)
param monthlyBudgetAmount int = 1000

@description('Email for Azure Cost Management budget alerts. Leave empty to skip budget creation.')
param budgetAlertEmail string = ''

var suffix = uniqueString(subscription().id, resourceGroup().id, environment)
var storageName = take('sthomeasset${suffix}', 24)
var appName = 'ca-homeasset-${environment}'
var dataIdentityName = 'id-homeasset-data-${suffix}'
var blobDataContributorRoleId = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
var tableDataContributorRoleId = '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

resource containerAppsEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' existing = {
  name: containerAppsEnvironmentName
  scope: resourceGroup(containerAppsEnvironmentResourceGroup)
}

resource containerRegistry 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: containerRegistryName
  scope: resourceGroup(containerRegistryResourceGroup)
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    publicNetworkAccess: 'Enabled'
    supportsHttpsTrafficOnly: true
  }
  tags: {
    application: 'homeasset'
    environment: environment
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    deleteRetentionPolicy: {
      enabled: true
      days: 7
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: 7
    }
  }
}

resource fileContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'homeasset-files'
  properties: {
    publicAccess: 'None'
  }
}

resource tableService 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource recordsTable 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'HomeAssetRecords'
}

resource apiDataIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: dataIdentityName
  location: location
  tags: {
    application: 'homeasset'
    environment: environment
  }
}

resource apiBlobContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, apiDataIdentity.id, blobDataContributorRoleId)
  scope: storage
  properties: {
    principalId: apiDataIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobDataContributorRoleId)
  }
}

resource apiTableContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, apiDataIdentity.id, tableDataContributorRoleId)
  scope: storage
  properties: {
    principalId: apiDataIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', tableDataContributorRoleId)
  }
}

module registryPull './acr-pull-role.bicep' = {
  name: 'homeasset-acr-pull-role'
  scope: resourceGroup(containerRegistryResourceGroup)
  params: {
    containerRegistryName: containerRegistryName
    principalId: apiDataIdentity.properties.principalId
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
  }
}

resource containerApp 'Microsoft.App/containerApps@2026-07-01' = {
  name: appName
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${apiDataIdentity.id}': {}
    }
  }
  properties: {
    managedEnvironmentId: containerAppsEnvironment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8000
        transport: 'auto'
        allowInsecure: false
      }
      registries: [
        {
          server: containerRegistry.properties.loginServer
          identity: apiDataIdentity.id
        }
      ]
      secrets: [
        {
          name: 'entra-client-secret'
          value: entraClientSecret
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'homeasset'
          image: containerImage
          env: [
            {
              name: 'AZURE_CLIENT_ID'
              value: apiDataIdentity.properties.clientId
            }
            {
              name: 'TABLE_ENDPOINT'
              value: storage.properties.primaryEndpoints.table
            }
            {
              name: 'BLOB_ENDPOINT'
              value: storage.properties.primaryEndpoints.blob
            }
            {
              name: 'DATA_TABLE_NAME'
              value: recordsTable.name
            }
            {
              name: 'BLOB_CONTAINER_NAME'
              value: fileContainer.name
            }
            {
              name: 'OWNER_OBJECT_ID'
              value: ownerObjectId
            }
          ]
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          probes: [
            {
              type: 'Readiness'
              httpGet: {
                path: '/health'
                port: 8000
                scheme: 'HTTP'
              }
              initialDelaySeconds: 5
              periodSeconds: 10
              timeoutSeconds: 3
            }
            {
              type: 'Liveness'
              httpGet: {
                path: '/health'
                port: 8000
                scheme: 'HTTP'
              }
              initialDelaySeconds: 15
              periodSeconds: 20
              timeoutSeconds: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 3
      }
    }
  }
  tags: {
    application: 'homeasset'
    environment: environment
  }
  dependsOn: [
    apiBlobContributor
    apiTableContributor
    registryPull
  ]
}

resource authConfig 'Microsoft.App/containerApps/authConfigs@2026-07-01' = {
  parent: containerApp
  name: 'current'
  properties: {
    platform: {
      enabled: true
      runtimeVersion: '~1'
    }
    globalValidation: {
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureActiveDirectory'
      excludedPaths: [
        '/health'
      ]
    }
    httpSettings: {
      requireHttps: true
    }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        registration: {
          clientId: entraClientId
          clientSecretSettingName: 'entra-client-secret'
          openIdIssuer: '${az.environment().authentication.loginEndpoint}${entraTenantId}/v2.0'
        }
        validation: {
          allowedAudiences: [
            entraClientId
          ]
          defaultAuthorizationPolicy: {
            allowedPrincipals: {
              identities: [
                ownerObjectId
              ]
            }
          }
        }
      }
    }
    login: {
      tokenStore: {
        enabled: false
      }
    }
  }
}

module costBudget './budget.bicep' = if (length(budgetAlertEmail) > 0) {
  name: 'homeasset-cost-budget'
  scope: subscription()
  params: {
    budgetName: '${resourceGroup().name}-homeasset-monthly'
    budgetAmount: monthlyBudgetAmount
    budgetAlertEmail: budgetAlertEmail
    monitoredResourceGroup: resourceGroup().name
  }
}

output containerAppName string = containerApp.name
output containerAppFqdn string = containerApp.properties.configuration.ingress.fqdn
output storageAccountName string = storage.name
output dataIdentityClientId string = apiDataIdentity.properties.clientId
