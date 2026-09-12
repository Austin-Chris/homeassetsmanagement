targetScope = 'resourceGroup'

@description('Azure region where resources will be deployed.')
param location string = resourceGroup().location

@description('Environment name.')
param environment string = 'dev'

@description('Container Registry name. Must be globally unique.')
param containerRegistryName string

@description('Log Analytics workspace name.')
param logAnalyticsName string

@description('Container Apps Environment name.')
param containerAppsEnvironmentName string


// ---------------------------------------------------------
// Log Analytics
// ---------------------------------------------------------

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsName
  location: location

  properties: {
    retentionInDays: 30
    sku: {
      name: 'PerGB2018'
    }
  }

  tags: {
    environment: environment
    application: 'agentic-rag'
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-agentic-rag-${environment}'
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
  }
}


// ---------------------------------------------------------
// Azure Container Registry
// ---------------------------------------------------------

resource containerRegistry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: containerRegistryName
  location: location

  sku: {
    name: 'Basic'
  }

  properties: {
    adminUserEnabled: false
  }

  tags: {
    environment: environment
    application: 'agentic-rag'
  }
}


// ---------------------------------------------------------
// Container Apps Environment
// ---------------------------------------------------------

resource containerAppsEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: containerAppsEnvironmentName
  location: location

  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'

      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
  }

  tags: {
    environment: environment
    application: 'agentic-rag'
  }
}

output appInsightsName string = appInsights.name

output appInsightsConnectionString string = appInsights.properties.ConnectionString
