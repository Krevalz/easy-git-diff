/**
 * Smooth, interruptible scrolling for keyboard navigation.
 *
 * The target is re-read every frame, because a virtualized list refines its
 * item positions as cards get measured mid-flight. Calling `scrollTo` while
 * already animating retargets from the current position, so holding a key
 * glides instead of stuttering. Any manual scroll input cancels.
 */

const MIN_DURATION = 160
const MAX_DURATION = 380
/** Jumps longer than this many viewports snap most of the way first. */
const MAX_ANIMATED_VIEWPORTS = 1.5

export const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3

/** Longer distances take a little longer, within a tight range. */
export function scrollDuration(distance: number): number {
  return Math.min(MAX_DURATION, MIN_DURATION + Math.abs(distance) * 0.12)
}

/**
 * Where to start animating from. Far jumps start one-and-a-half viewports
 * short of the target, so the motion stays brief and the list doesn't have to
 * render everything in between.
 */
export function animationStart(from: number, to: number, viewport: number): number {
  const limit = viewport * MAX_ANIMATED_VIEWPORTS
  if (Math.abs(to - from) <= limit) return from
  return to - Math.sign(to - from) * limit
}

export interface ScrollAnimator {
  /** Animates to the offset returned by `target` (re-evaluated each frame). */
  scrollTo(target: () => number, onDone?: () => void): void
  /** Where the current animation will end, or `null` when idle. */
  readonly destination: number | null
  readonly animating: boolean
  dispose(): void
}

export function createScrollAnimator(element: HTMLElement): ScrollAnimator {
  let frame: number | null = null
  let target: (() => number) | null = null
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  const stop = (): void => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    target = null
  }

  // User input wins over an in-flight animation.
  const cancelEvents = ['wheel', 'touchstart', 'pointerdown'] as const
  cancelEvents.forEach((type) => element.addEventListener(type, stop, { passive: true }))

  return {
    get destination() {
      return target ? clamp(target(), element) : null
    },
    get animating() {
      return frame !== null
    },
    scrollTo(getTarget, onDone) {
      stop()
      if (reducedMotion.matches) {
        element.scrollTop = clamp(getTarget(), element)
        onDone?.()
        return
      }

      target = getTarget
      const initial = clamp(getTarget(), element)
      element.scrollTop = animationStart(element.scrollTop, initial, element.clientHeight)
      const from = element.scrollTop
      const duration = scrollDuration(initial - from)
      const startedAt = performance.now()

      const step = (now: number): void => {
        const to = clamp(getTarget(), element)
        const t = Math.min(1, (now - startedAt) / duration)
        element.scrollTop = from + (to - from) * easeOutCubic(t)
        if (t < 1) {
          frame = requestAnimationFrame(step)
          return
        }
        frame = null
        target = null
        element.scrollTop = to
        onDone?.()
      }
      frame = requestAnimationFrame(step)
    },
    dispose() {
      stop()
      cancelEvents.forEach((type) => element.removeEventListener(type, stop))
    },
  }
}

function clamp(offset: number, element: HTMLElement): number {
  return Math.max(0, Math.min(offset, element.scrollHeight - element.clientHeight))
}

/**
 * Plays a one-shot "you are here" highlight. Uses a data attribute rather
 * than a class so React re-renders don't wipe it mid-animation.
 */
export function flashArrival(element: Element | null): void {
  if (!(element instanceof HTMLElement)) return
  delete element.dataset['arrived']
  void element.offsetWidth // restart the CSS animation
  element.dataset['arrived'] = ''
  element.addEventListener('animationend', () => delete element.dataset['arrived'], { once: true })
}
