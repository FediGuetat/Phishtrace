// everything the api needs on azure, the website itself is on github pages
param location string = resourceGroup().location
param image string
param websiteOrigin string

@secure()
param modelBase64 string

@secure()
param geminiKey string

resource environment 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: 'phishtrace-env'
  location: location
  properties: {
    // without this azure picks express, which has no secret files
    environmentMode: 'WorkloadProfiles'
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
  }
}

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'phishtrace-api'
  location: location
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      ingress: {
        external: true
        targetPort: 8000
        allowInsecure: false
      }
      secrets: [
        { name: 'model', value: modelBase64 }
        { name: 'gemini-key', value: geminiKey }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: image
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'FRONTEND_ORIGIN', value: websiteOrigin }
            { name: 'CLIENT_ADDRESS_HEADER', value: 'X-Forwarded-For' }
            { name: 'MODEL_BASE64_FILE', value: '/secrets/model' }
            { name: 'GEMINI_API_KEY', secretRef: 'gemini-key' }
          ]
          volumeMounts: [{ volumeName: 'secrets', mountPath: '/secrets' }]
        }
      ]
      volumes: [
        {
          name: 'secrets'
          storageType: 'Secret'
          secrets: [{ secretRef: 'model', path: 'model' }]
        }
      ]
      // sleeps when nobody visits and never grows, so it stays inside the free amount
      scale: { minReplicas: 0, maxReplicas: 1 }
    }
  }
}

// github may only update this one app and needs no password for it
resource github 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'phishtrace-github'
  location: location

  resource trust 'federatedIdentityCredentials' = {
    name: 'main-branch'
    properties: {
      issuer: 'https://token.actions.githubusercontent.com'
      subject: 'repo:FediGuetat@53785925/Phishtrace@1436302958:ref:refs/heads/main'
      audiences: ['api://AzureADTokenExchange']
    }
  }
}

var contributor = 'b24988ac-6180-42a0-ab88-20f7382dd24c'

resource access 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(app.id, github.id, contributor)
  scope: app
  properties: {
    principalId: github.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      contributor
    )
  }
}

output apiUrl string = 'https://${app.properties.configuration.ingress.fqdn}'
output githubClientId string = github.properties.clientId
