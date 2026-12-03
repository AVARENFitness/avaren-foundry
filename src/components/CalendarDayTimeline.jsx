import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { buildCalendarDayTimeline } from '../lib/calendarTimelineLayout'
import { formatTime12Hour } from '../lib/appointmentScheduling'

const minuteLabel = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

const hourLabel = (hour) => formatTime12Hour(minuteLabel(hour * 60 % 1440))

/**
 * An accessible, proportional time axis for Coach and Athlete calendars.
 * The consumer owns all actions and record access rules; this component only
 * presents the shared calendar geometry.
 */
export default function CalendarDayTimeline({
  items = [],
  getTitle,
  getSubtitle,
  getKind,
  getTestId,
  onOpenItem,
  onSelectOpenTime,
  selectedDayKey,
  isLoading = false,
  availabilityVerified = true,
}) {
  const layout = useMemo(() => buildCalendarDayTimeline(items), [items])
  const pixelsPerMinute = 1.15
  const height = layout.minutes * pixelsPerMinute
  const bookable = Boolean(onSelectOpenTime && availabilityVerified && !isLoading)

  return (
    <section className="avaren-day-timeline" aria-label="Daily time schedule" data-testid="avaren-day-timeline">
      <div className="avaren-day-timeline-caption">
        <span>{hourLabel(layout.startHour)} – {hourLabel(layout.endHour % 24)}</span>
        <span>{items.length} event{items.length === 1 ? '' : 's'}</span>
      </div>
      <div className="avaren-day-timeline-scroll">
        <div className="avaren-day-timeline-stage" style={{ height: `${height}px` }}>
          {layout.hours.map((hour) => (
            <div
              key={hour}
              className="avaren-day-timeline-hour"
              style={{ top: `${(hour - layout.startHour) * 60 * pixelsPerMinute}px` }}
              aria-hidden="true"
            >
              <span>{hour === 24 ? '12 AM' : hourLabel(hour)}</span>
            </div>
          ))}

          <div className="avaren-day-timeline-canvas">
            {layout.slots.map(({ minute, occupied }) => (
              <button
                type="button"
                key={minute}
                className="avaren-day-timeline-slot"
                style={{
                  top: `${(minute - layout.startHour * 60) * pixelsPerMinute}px`,
                  height: `${30 * pixelsPerMinute}px`,
                }}
                disabled={!bookable || occupied}
                aria-label={`Add event at ${formatTime12Hour(minuteLabel(minute))} on ${selectedDayKey}`}
                onClick={() => onSelectOpenTime?.(minuteLabel(minute))}
              >
                <Plus size={12} aria-hidden="true" />
              </button>
            ))}

            {layout.events.map(({ item, column, columns, topPercent, heightPercent, start, end }, index) => {
              const kind = getKind?.(item) ?? 'training'
              const title = getTitle?.(item) ?? item.title ?? 'Appointment'
              const subtitle = getSubtitle?.(item) ?? ''
              const startLabel = formatTime12Hour(minuteLabel(start))
              const endLabel = formatTime12Hour(minuteLabel(end % 1440))
              const interactive = Boolean(onOpenItem && kind !== 'readonly')
              const Element = interactive ? 'button' : 'div'
              return (
                <Element
                  key={`${kind}:${item.id ?? index}`}
                  type={interactive ? 'button' : undefined}
                  data-testid={getTestId?.(item)}
                  className={`avaren-day-timeline-event avaren-day-timeline-event--${kind}${(end - start) <= 35 ? ' is-short' : ''}`}
                  style={{
                    top: `calc(${topPercent}% + 2px)`,
                    height: `calc(${heightPercent}% - 4px)`,
                    left: `calc(${column} * (100% / ${columns}) + 3px)`,
                    width: `calc(100% / ${columns} - 6px)`,
                  }}
                  onClick={interactive ? () => onOpenItem(item) : undefined}
                  aria-label={`${title}, ${startLabel} to ${endLabel}${subtitle ? `, ${subtitle}` : ''}`}
                >
                  <span className="avaren-day-timeline-event-time">{startLabel} – {endLabel}</span>
                  <strong>{title}</strong>
                  {subtitle ? <small>{subtitle}</small> : null}
                </Element>
              )
            })}
          </div>
        </div>
      </div>
      {!availabilityVerified ? (
        <p className="avaren-day-timeline-warning" role="status">
          Some calendar sources have not loaded. Free time cannot be verified.
        </p>
      ) : (
        <p className="avaren-day-timeline-note">
          Open spaces reflect events saved in AVAREN, not external calendars or working hours.
        </p>
      )}
    </section>
  )
}
