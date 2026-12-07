import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import QuickTrainingProgress from './QuickTrainingProgress'

const history = [
  {
    id: 'older',
    date: '2026-11-10',
    name: 'Push day',
    sets: [{ exercise: 'Bench Press', weight: 135, reps: 8 }],
  },
  {
    id: 'newer',
    date: '2026-11-17',
    name: 'Push day',
    sets: [{ exercise: 'Bench Press', weight: 155, reps: 6 }],
  },
]

describe('QuickTrainingProgress', () => {
  it('lets an athlete search a lift, compare numbers and open the full trend', () => {
    const onSelectExercise = vi.fn()
    const onShowLiftDetails = vi.fn()
    const { rerender } = render(
      <QuickTrainingProgress
        history={history}
        exercises={['Bench Press', 'Back Squat']}
        onSelectExercise={onSelectExercise}
        onShowLiftDetails={onShowLiftDetails}
      />,
    )

    const quick = screen.getByRole('region', { name: 'Quick training progress' })
    fireEvent.change(within(quick).getByRole('searchbox', { name: 'Find exercise' }), {
      target: { value: 'bench' },
    })
    expect(within(quick).queryByRole('button', { name: 'Back Squat' })).not.toBeInTheDocument()
    fireEvent.click(within(quick).getByRole('button', { name: 'Bench Press' }))
    expect(onSelectExercise).toHaveBeenCalledWith('Bench Press')

    rerender(
      <QuickTrainingProgress
        history={history}
        exercises={['Bench Press', 'Back Squat']}
        selectedExercise="Bench Press"
        onSelectExercise={onSelectExercise}
        onShowLiftDetails={onShowLiftDetails}
      />,
    )
    expect(within(quick).getByText('155 × 6')).toBeInTheDocument()
    expect(within(quick).getByText('+20 lb vs previous')).toBeInTheDocument()
    fireEvent.click(within(quick).getByRole('button', { name: /Full lift history/i }))
    expect(onShowLiftDetails).toHaveBeenCalledTimes(1)
  })

  it('opens the exact saved workout in workout comparison mode', () => {
    const onOpenWorkout = vi.fn()
    render(<QuickTrainingProgress history={history} onOpenWorkout={onOpenWorkout} />)
    fireEvent.click(screen.getByRole('button', { name: 'Workouts' }))
    const rows = screen.getAllByRole('button', { name: /Push day/i })
    expect(rows).toHaveLength(2)
    fireEvent.click(rows[0])
    expect(onOpenWorkout).toHaveBeenCalledWith(history[1])
  })

  it('shows clear empty states without invented progress', () => {
    render(<QuickTrainingProgress history={[]} exercises={['Bench Press']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bench Press' }))
    expect(screen.getByText(/Choose an exercise/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Workouts' }))
    expect(screen.getByText(/Finish a workout/i)).toBeInTheDocument()
  })
})
