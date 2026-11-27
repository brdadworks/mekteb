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
    plugin = registerPlugin<NativeCompassPlugin>("QiblaCompass");
  }
  return plugin;
}
