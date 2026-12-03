import { expect } from 'chai'
import { CourseInfo } from '@signalk/server-api'
import { startServer } from './ts-servertestutilities'

describe('Course API settings persistence', () => {
  for (const external of [true, false]) {
    for (const writeFails of [true, false]) {
      it(`${writeFails ? 'preserves' : external ? 'clears' : 'preserves'} the ${external ? 'external' : 'API'} course when saving apiOnly ${writeFails ? 'fails' : 'succeeds'}`, async () => {
        const {
          server,
          sendDelta,
          sendADelta,
          selfPut,
          selfGetJson,
          post,
          stop
        } = await startServer({ courseApi: { apiOnly: false } })
        const updateSettings = server.app.updateSettings
        const destination = { latitude: 43.03, longitude: 7.94 }
        try {
          await sendDelta('navigation.position', {
            latitude: 43.02,
            longitude: 7.84
          })
          if (external) {
            await sendADelta({
              updates: [
                {
                  source: {
                    type: 'NMEA0183',
                    label: 'external',
                    talker: 'GP',
                    sentence: 'RMB'
                  },
                  values: [
                    {
                      path: 'navigation.courseRhumbline.nextPoint.position',
                      value: destination
                    }
                  ]
                }
              ]
            })
          } else {
            const response = await selfPut('navigation/course/destination', {
              position: destination
            })
            expect(response.status).to.equal(200)
          }

          let before: CourseInfo = await selfGetJson('navigation/course')
          const deadline = Date.now() + 5000
          while (!before.nextPoint && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 20))
            before = await selfGetJson('navigation/course')
          }
          expect(before.nextPoint?.position).to.deep.equal(destination)

          if (writeFails) {
            server.app.updateSettings = async () => {
              throw new Error('Disk full')
            }
          }
          const response = await post(
            '/vessels/self/navigation/course/_config/apiOnly',
            {}
          )
          expect(response.status).to.equal(writeFails ? 400 : 200)
          const after: CourseInfo = await selfGetJson('navigation/course')
          if (writeFails || !external) {
            expect(after).to.deep.equal(before)
          } else {
            expect(after.nextPoint).to.equal(null)
            expect(after.activeRoute).to.equal(null)
          }
          const config = await selfGetJson('navigation/course/_config')
          expect(config.apiOnly).to.equal(!writeFails)
        } finally {
          server.app.updateSettings = updateSettings
          await stop()
        }
      })
    }
  }
})
