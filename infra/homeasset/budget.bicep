targetScope = 'subscription'

@description('Unique name for the subscription budget.')
param budgetName string

@description('Budget in the subscription billing currency. Alerts do not cap spending.')
@minValue(1)
param budgetAmount int

@description('Email address for actual and forecast budget alerts.')
param budgetAlertEmail string

@description('Resource group whose HomeAsset resources are monitored.')
param monitoredResourceGroup string

param startDate string = utcNow('yyyy-MM-01T00:00:00Z')

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: budgetName
  properties: {
    amount: budgetAmount
    category: 'Cost'
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: startDate
    }
    filter: {
      dimensions: {
        name: 'ResourceGroupName'
        operator: 'In'
        values: [
          monitoredResourceGroup
        ]
      }
    }
    notifications: {
      actual80: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 80
        thresholdType: 'Actual'
        contactEmails: [
          budgetAlertEmail
        ]
      }
      forecast100: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [
          budgetAlertEmail
        ]
      }
    }
  }
}
