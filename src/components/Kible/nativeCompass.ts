import type { PluginListenerHandle } from "@capacitor/core";

export interface NativeCompassReading {
  heading: number | null;
  status: "ready" | "calibrating" | "tilted";
  sessionId: string;
}

interface NativeCompassPlugin {
  start(options: { sessionId: string }): Promise<void>;
  stop(options: { sessionId: string }): Promise<void>;
  addListener(
    event: "heading",
    listener: (reading: NativeCompassReading) => void
  ): Promise<PluginListenerHandle>;
}

let plugin: NativeCompassPlugin | undefined;

export async function getNativeCompass(): Promise<NativeCompassPlugin> {
  if (!plugin) {
    // Lazy registration keeps the browser/iOS path independent of the Android bridge.
    const { registerPlugin } = await import("@capacitor/core");
    const native = registerPlugin<NativeCompassPlugin>("QiblaCompass");
    // Capacitor's proxy creates a method for every property, including `then`.
    // Resolving it from an async function makes Promise adoption call a native
    // `then()` method that does not exist, leaving initialization pending.
    plugin = {
      start: (options) => native.start(options),
      stop: (options) => native.stop(options),
      addListener: (event, listener) => native.addListener(event, listener),
    };
  }
  return plugin;
}
