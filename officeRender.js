import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const maxPdfBytes = 1_125_000;

function cjkFonts(cache) {
  const escape = (path) =>
    path
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>/System/Library/Fonts</dir>
  <dir>/Library/Fonts</dir>
  <dir>/System/Library/AssetsV2/com_apple_MobileAsset_Font7</dir>
  <dir>${escape(join(homedir(), "Library/Fonts"))}</dir>
  <cachedir>${escape(cache)}</cachedir>
  <alias><family>Yu Mincho</family><prefer><family>YuMincho</family><family>Hiragino Mincho ProN</family></prefer></alias>
  <alias><family>ＭＳ 明朝</family><prefer><family>Hiragino Mincho ProN</family></prefer></alias>
  <alias><family>等线</family><prefer><family>Hiragino Sans</family></prefer></alias>
  <alias><family>serif</family><prefer><family>Times New Roman</family><family>Hiragino Mincho ProN</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>Arial</family><family>Hiragino Sans</family></prefer></alias>
</fontconfig>`;
}

// Only pass DOCX bytes already validated by the caller.
export async function renderWordPdf(bytes, profile) {
  if (profile !== "cjk" && profile !== "latin")
    throw new TypeError("Invalid font profile");
  const binary =
    process.env.OFFERFLOW_SOFFICE ||
    join(
      homedir(),
      ".cache/codex-runtimes/codex-primary-runtime/dependencies/bin/override/soffice",
    );
  const work = await mkdtemp(join(tmpdir(), "office-preview-"));
  try {
    const user = join(work, "profile");
    const input = join(work, "input.docx");
    const output = join(work, "input.pdf");
    const env = {
      PATH: process.env.PATH,
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      HOME: user,
      TMPDIR: work,
      TMP: work,
      TEMP: work,
      XDG_CONFIG_HOME: join(user, "config"),
      XDG_CACHE_HOME: join(user, "cache"),
    };
    await mkdir(env.XDG_CONFIG_HOME, { recursive: true });
    await mkdir(env.XDG_CACHE_HOME, { recursive: true });
    // The Latin template uses bundled Liberation Serif. Only share the macOS font cache.
    if (profile === "cjk" && process.platform === "darwin") {
      const cache = join(tmpdir(), "offerflow-fonts-" + process.getuid());
      await mkdir(cache, { recursive: true, mode: 0o700 });
      env.FONTCONFIG_PATH = work;
      env.FONTCONFIG_FILE = join(work, "fonts.conf");
      await writeFile(env.FONTCONFIG_FILE, cjkFonts(cache));
    }
    await writeFile(input, bytes, { mode: 0o600 });
    await run(
      binary,
      [
        "-env:UserInstallation=" + pathToFileURL(user).href,
        "--invisible",
        "--headless",
        "--norestore",
        "--convert-to",
        "pdf",
        "--outdir",
        work,
        input,
      ],
      {
        cwd: work,
        env,
        timeout: 30_000,
        killSignal: "SIGKILL",
        maxBuffer: 128 * 1024,
      },
    );
    const { size } = await stat(output);
    if (size < 5 || size > maxPdfBytes) throw new Error("Invalid PDF size");
    const pdf = await readFile(output);
    if (pdf.length !== size || pdf.toString("ascii", 0, 5) !== "%PDF-")
      throw new Error("Invalid PDF output");
    return pdf;
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
