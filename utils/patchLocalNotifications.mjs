import { readFileSync, writeFileSync } from "node:fs";

const plugin = new URL("../node_modules/@capacitor/local-notifications/", import.meta.url);
const android = "android/src/main/java/com/capacitorjs/plugins/localnotifications/";

// Capacitor 5 does not expose legacy Android priority or iOS presentation options in JavaScript.
replace(android + "LocalNotificationManager.java",
  ".setPriority(NotificationCompat.PRIORITY_DEFAULT)",
  ".setPriority(NotificationCompat.PRIORITY_HIGH)");

replace(android + "LocalNotification.java",
  "    public String getSound(Context context, int defaultSound) {",
  `    public String getSound(Context context, int defaultSound) {
        if ("default".equals(sound)) return null;`);

replace("ios/Plugin/LocalNotificationsHandler.swift",
  `        return [
            .badge,
            .sound,
            .alert
        ]`,
  `        if #available(iOS 14.0, *) {
            return [.banner, .list, .sound, .badge]
        }
        return [.alert, .sound, .badge]`);

replace("ios/Plugin/LocalNotificationsPlugin.swift",
  "            content.sound = UNNotificationSound(named: UNNotificationSoundName(sound))",
  `            content.sound = sound == "default"
                ? UNNotificationSound.default
                : UNNotificationSound(named: UNNotificationSoundName(sound))`);

function replace(path, before, after) {
  const file = new URL(path, plugin);
  const source = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  if (source.includes(after)) return;
  if (source.split(before).length !== 2) {
    throw new Error(`The Capacitor notification presentation change could not be applied to ${path}.`);
  }
  writeFileSync(file, source.replace(before, after));
}
