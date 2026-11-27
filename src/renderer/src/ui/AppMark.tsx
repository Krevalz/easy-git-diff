import iconUrl from '../assets/icon.svg'

/** The app icon, same artwork as the Dock icon. */
export function AppMark({ size }: { size: number }) {
  return <img className="app-mark" src={iconUrl} width={size} height={size} alt="" draggable={false} />
}
