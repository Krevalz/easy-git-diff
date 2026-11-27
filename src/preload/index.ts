import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { EVENT_CHANNELS, INVOKE_CHANNELS, type IpcResult, type RendererApi } from '../shared/ipc'

const invokeChannels: ReadonlySet<string> = new Set(INVOKE_CHANNELS)
const eventChannels: ReadonlySet<string> = new Set(EVENT_CHANNELS)

const api: RendererApi = {
  async invoke(channel, ...args) {
    if (!invokeChannels.has(channel)) throw new Error(`Unknown channel: ${channel}`)
    const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<never>
    if (!result.ok) throw new Error(result.error)
    return result.value
  },
  on(channel, listener) {
    if (!eventChannels.has(channel)) throw new Error(`Unknown channel: ${channel}`)
    const wrapped = (_event: IpcRendererEvent, ...args: unknown[]): void => (listener as (...a: unknown[]) => void)(...args)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  },
  pathForFile(file) {
    return webUtils.getPathForFile(file)
  },
}

contextBridge.exposeInMainWorld('api', api)
