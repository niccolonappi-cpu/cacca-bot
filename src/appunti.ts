import { spawnSync } from "node:child_process";
import path from "node:path";

/** Copies the message to the clipboard, ready to paste into WhatsApp. Returns false where it can't (no error). */
export function copyToClipboard(text: string, savedFile: string): boolean {
  try {
    if (process.platform === "win32") {
      // clip.exe garbles emoji: PowerShell reads the UTF-8 file we already saved.
      const file = path.resolve(savedFile).replace(/'/g, "''");
      const r = spawnSync(
        "powershell",
        ["-NoProfile", "-NonInteractive", "-Command", `Get-Content -Raw -Encoding UTF8 -LiteralPath '${file}' | Set-Clipboard`],
        { stdio: "ignore", timeout: 15_000 },
      );
      return r.status === 0;
    }
    if (process.platform === "darwin") {
      const r = spawnSync("pbcopy", { input: text, env: { ...process.env, LANG: "en_US.UTF-8" }, timeout: 15_000 });
      return r.status === 0;
    }
    for (const [cmd, args] of [["wl-copy", []], ["xclip", ["-selection", "clipboard"]]] as const) {
      const r = spawnSync(cmd, [...args], { input: text, timeout: 15_000 });
      if (r.status === 0) return true;
    }
  } catch {
    // no clipboard: the message is still printed and saved to file
  }
  return false;
}
