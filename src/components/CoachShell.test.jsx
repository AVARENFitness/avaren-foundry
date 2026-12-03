import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import CoachShell from '../components/CoachShell'

describe('CoachShell mobile layout', () => {
  it('locks body scroll, exposes Build, and keeps athlete mode switch reachable', () => {
    const { unmount } = render(
      <CoachShell
        screen="today"
        setScreen={vi.fn()}
        coachName="Coach Jake"
        onExit={vi.fn()}
      >
        <div>Coach hub content</div>
      </CoachShell>,
    )

    expect(document.body.classList.contains('coach-mode-active')).toBe(true)
    expect(screen.getByRole('button', { name: /^Build$/i })).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Coach primary navigation' })
    expect(navigation).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Today$/i })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: /^Clients$/i })).not.toHaveAttribute('aria-current')

    expect(screen.getByRole('button', { name: /Athlete App/i })).toBeVisible()

    unmount()

    expect(document.body.classList.contains('coach-mode-active')).toBe(false)
  })
})
