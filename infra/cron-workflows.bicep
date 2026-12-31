@description('Deployed Xcel360 origin, without a trailing slash.')
param appBaseUrl string

@secure()
@description('Must match the CRON_SECRET environment variable in Azure Container Apps.')
param cronSecret string

param location string = 'francecentral'

@description('Auto-discovery spends AI and search API credit on every run, so it is off unless asked for.')
param enableAutoDiscover bool = false

// Daily: deadline reminders, weekly digest batch (100 emails/day), email
// campaign batches, closing expired listings, draft lifecycle.
var dailyJob = {
  name: 'xcel360-daily'
  path: '/api/cron/daily'
  frequency: 'Day'
  interval: 1
  hour: 6
  minute: 17
}

var autoDiscoverJob = {
  name: 'xcel360-auto-discover'
  path: '/api/cron/auto-discover'
  frequency: 'Day'
  interval: 1
  hour: 5
  minute: 43
}

var jobs = enableAutoDiscover ? [dailyJob, autoDiscoverJob] : [dailyJob]

resource cronWorkflows 'Microsoft.Logic/workflows@2019-05-01' = [for job in jobs: {
  name: job.name
  location: location
  properties: {
    state: 'Enabled'
    definition: {
      '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#'
      contentVersion: '1.0.0.0'
      parameters: {}
      triggers: {
        schedule: {
          type: 'Recurrence'
          recurrence: {
            frequency: job.frequency
            interval: job.interval
            timeZone: 'UTC'
            schedule: {
              hours: [job.hour]
              minutes: [job.minute]
            }
          }
        }
      }
      actions: {
        call_xcel360: {
          type: 'Http'
          inputs: {
            method: 'GET'
            uri: '${appBaseUrl}${job.path}'
            headers: {
              Authorization: 'Bearer ${cronSecret}'
            }
            // No retries: the jobs keep working after the Logic App stops waiting
            // (~2 minutes), and the site starts anything unfinished again by itself
            // (src/lib/jobs/ticker.ts).
            retryPolicy: {
              type: 'none'
            }
          }
          runAfter: {}
          runtimeConfiguration: {
            secureData: {
              properties: [
                'inputs'
                'outputs'
              ]
            }
          }
        }
      }
      outputs: {}
    }
    parameters: {}
  }
}]

output workflowNames array = [for (job, i) in jobs: cronWorkflows[i].name]
