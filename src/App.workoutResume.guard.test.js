import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const app = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8')
const gym = readFileSync(resolve(process.cwd(), 'src/screens/GymScreen.jsx'), 'utf8')

describe('active workout remains primary through mobile restore', () => {
  it('waits for account hydration before restoring coach mode', () => {
    const section = app.slice(
      app.indexOf('if (modeRestoreRef.current) return') - 260,
      app.indexOf('if (modeRestoreRef.current) return') + 900,
    )
    expect(section).toContain('!cloudReady')
    expect(section).toContain('hasActiveWorkout: Boolean(state.activeWorkout)')
  })

  it('retains workout-first restoration after the state is hydrated', () => {
    expect(app).toContain("sessionBridgeRef.current.setScreen?.('gym')")
    expect(app).toContain("if (screen === 'gym' || screen === 'complete')")
    expect(app).toContain("document.addEventListener('visibilitychange', resumeActiveWorkout)")
  })

  it('reconciles elapsed and rest time when the phone unlocks or app regains focus', () => {
    expect(gym).toContain("document.addEventListener('visibilitychange', tickWhenVisible)")
    expect(gym).toContain("window.addEventListener('pageshow', tick)")
    expect(gym).toContain("window.addEventListener('focus', tick)")
    expect(gym).toContain('isExpiredRunningRestTimer(persistedRestTimer, now)')
  })
})
