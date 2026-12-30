targetScope = 'resourceGroup'

@description('Azure region for the Static Web App. Must be supported by the selected subscription.')
param location string = 'eastasia'

@description('Environment name used in resource tags.')
@allowed([
  'dev'
  'prod'
])
param environment string = 'dev'

var suffix = uniqueString(subscription().id, resourceGroup().id, environment)
var staticSiteName = 'swa-homeasset-${suffix}'

resource staticSite 'Microsoft.Web/staticSites@2025-03-01' = {
  name: staticSiteName
  location: location
  sku: {
    name: 'Free'
    tier: 'Free'
  }
  properties: {
    allowConfigFileUpdates: true
    publicNetworkAccess: 'Enabled'
    stagingEnvironmentPolicy: 'Disabled'
  }
  tags: {
    application: 'homeasset'
    environment: environment
  }
}

output staticWebAppName string = staticSite.name
output staticWebAppHostname string = staticSite.properties.defaultHostname
