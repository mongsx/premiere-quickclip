# QuickClip for Premiere Pro (unofficial)

QuickClip is a small Adobe Premiere Pro extension for Windows. Select clips on the timeline, hold **Alt** and
right-click, and pick an action from the QuickClip menu:

- **Export each selected clip** as its own file (through Adobe Media Encoder)
- **Capture the current frame** at the playhead as a PNG
- **Capture the first frame** of each selected clip as a PNG
- **Open QuickClip settings**

The same actions are in the panel at **Window > Extensions > QuickClip — 선택 클립 출력**.

> **The user interface is Korean only.** A Korean section is at the end of this file ([한국어](#한국어)).

> **Unofficial; not affiliated with or endorsed by Adobe.** Adobe, Premiere Pro and Adobe Media Encoder are trademarks
> of Adobe. This repository does not contain or redistribute any Adobe files.

## Support

QuickClip is provided as-is under the [MIT License](LICENSE), without warranty and without guaranteed support.
Issues and pull requests are welcome but may not get a response.

## Requirements

| | |
|---|---|
| OS | Windows 10 or 11 (there is no macOS version) |
| Premiere Pro | 2025 or 2026 (manifest host range `PPRO [25.0, 26.9]`), CEP 12 |
| Adobe Media Encoder | Same generation as Premiere Pro, for video exports. PNG captures do not use it. |
| .NET Framework 4.x | Included with Windows 10/11. Its `csc.exe` compiles the Alt+right-click helper during installation. |

No administrator rights, no Node.js and no internet connection are needed to install or run QuickClip.

## Install

1. Download this repository (**Code > Download ZIP**, or `git clone`) to a local folder.
2. Save your work and close Premiere Pro and Media Encoder.
3. Double-click **`install.cmd`**.
4. Wait for `QuickClip 0.9.0 installed and verified.`, then start Premiere Pro.

`install.cmd` runs `install.ps1` with Windows PowerShell 5.1. For the current Windows user only, it:

- compiles `helper-src\QuickClipMenu.cs` with the .NET Framework compiler and runs the helper's built-in self-test;
- copies the extension to `%APPDATA%\Adobe\CEP\extensions\io.github.mongsx.quickclip` and verifies every file
  (SHA-256, against `package-files.json`);
- backs up any files it replaces to `%LOCALAPPDATA%\QuickClip\install-backups`;
- creates the default output folder `Documents\QuickClip Exports`;
- sets **`PlayerDebugMode`** (see below) if it is not already set.

It does not download or run anything from the internet, does not need admin rights, does not register a service or
startup entry, and does not close Adobe applications for you. `install.cmd -VerifyOnly` only checks the package and the
compiler and changes nothing.

### About PlayerDebugMode (please read)

Adobe CEP loads only signed extensions unless "debug mode" is on. QuickClip is not signed, so the installer sets the
string value `PlayerDebugMode = "1"` under `HKCU\Software\Adobe\CSXS.12` (current Windows user, CEP 12 only).

What this means: **Premiere Pro (and other CEP 12 apps) will load any unsigned CEP extension installed for your user**,
not just QuickClip. Only install extensions you trust. Your organization's policy may not allow this.

To turn it off again, either run `uninstall.cmd -ResetPlayerDebugMode` (restores the value from before QuickClip first
changed it), or run:

```bat
reg delete "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /f
```

Turning it off stops Premiere from loading QuickClip (and other unsigned extensions).

### Antivirus, EDR and SmartScreen warnings

The installer compiles `helper-src\QuickClipMenu.cs` on your PC with the Windows `csc.exe`, started from PowerShell.
The result is an **unsigned** `QuickClipMenu.exe` in `%APPDATA%` that sets a global low-level mouse hook while
Premiere Pro runs. Microsoft Defender, company EDR tools or SmartScreen may warn about this or block it. The complete
source is in `helper-src`; you can review it and build it yourself (see
[Building the helper yourself](#building-the-helper-yourself)).
On a company PC, check your IT policy before installing.

## Update

Download the new version and run **`update.cmd`** (same as `install.cmd`). Only changed files are replaced, a backup is
kept, and your saved settings stay. The helper is rebuilt only when its source changed.

## Uninstall

Close Premiere Pro and Media Encoder, then run:

| Command | Removes |
|---|---|
| `uninstall.cmd` | The extension folder `%APPDATA%\Adobe\CEP\extensions\io.github.mongsx.quickclip` |
| `uninstall.cmd -RemoveData` | Also QuickClip's logs and helper exchange folders in `%APPDATA%\QuickClip` and its backups in `%LOCALAPPDATA%\QuickClip` |
| `uninstall.cmd -ResetPlayerDebugMode` | Also restores `PlayerDebugMode` to its value before QuickClip's first install |

Options can be combined. Your exported files and `Documents\QuickClip Exports` are never removed. Settings saved by
the panel live in Premiere's CEP storage and are no longer used once the extension is removed.

## Using it

- **Alt + right-click** in Premiere Pro (release Alt) opens the QuickClip menu. A normal right-click still opens
  Premiere's own menu. Click outside, press Esc or switch apps to close it.
- **Export each selected clip**: every selected video clip becomes its own file. Selected linked audio is included;
  selected unlinked audio is exported separately. Trim, speed, effects and position are kept; other clips and caption
  tracks are left out. Encoding, queue, progress and errors are shown in Adobe Media Encoder (other jobs already waiting
  in its queue may start too). Keep Premiere and the project open until encoding finishes.
- **Current frame (PNG)**: the composite image at the playhead. No selection needed. File suffix `_frame`.
- **First frame (PNG)**: the first visible frame of each selected video clip on the timeline (its trimmed start, not
  the start of the source file). File suffix `_first`. PNGs are written by Premiere directly
  (`Sequence.exportAsMediaDirect`), without Media Encoder.
- Existing files are never overwritten; a number is added instead.

### Settings and presets

Open **QuickClip settings** (from the menu or the panel) > **출력 설정**:

| Video preset | What is used |
|---|---|
| 가로형 (landscape) 1920 × 1080 | Bundled H.264 30 fps template `presets/9-16_30fps.epr`, frame size set per job |
| 세로형 (portrait) 1080 × 1920 — default | Same template |
| 사용자 지정 크기 (custom size) | Same template, your even width 16–16384 and height 16–8192 |
| 소스 일치 · 적응형 높은 비트레이트 (match source) | Adobe's H.264 **"Match Source - Adaptive High Bitrate"** system preset, read from your Adobe installation |
| 별도 EPR 파일 (your own .epr) | Any export preset file you pick |

- **Adobe presets are not bundled.** For "match source" QuickClip looks, at export time, for
  `MediaIO\systempresets\4E49434B_48323634\01 - Match Source - High bitrate.epr` (checked by its preset ID) in
  `C:\Program Files\Adobe\Adobe Media Encoder <year>` or `Adobe Premiere Pro <year>`, where `<year>` matches the running
  Premiere (2025 or 2026). PNG captures use Adobe's `3F3F3F3F_504E4720\PNG Sequence (Match Source).epr` from the same
  places, with the image-sequence option turned off on a private temporary copy. If your Adobe apps are installed
  elsewhere, use **별도 EPR 파일 불러오기…** for video; PNG capture then reports that the preset was not found.
- The bundled `9-16_30fps.epr` is an ordinary H.264 export preset saved from Premiere Pro (no personal data). QuickClip
  only changes the frame size and name in a temporary copy.
- Your own preset files and Adobe's files are never modified. Per-job copies are written to `%TEMP%` and deleted
  when the job ends.
- Default output folder: `Documents\QuickClip Exports` (follows a Documents folder moved to OneDrive).
- File names: `{clip}_{date}_{time}_{counter}` by default. Tokens: `{clip}`, `{sequence}`, `{date}`, `{time}`,
  `{counter}`.
- Press **설정 저장** (save). Exports from the menu always use the last saved settings.

## How it works

- `extension/CSXS/manifest.xml` declares two CEP extensions: a hidden background extension (`index.html`, `host.jsx`)
  that starts when Premiere is activated and owns settings, the helper and all exports, and the visible panel
  (`ui.html`) which only displays its state. Closing the panel does not stop QuickClip.
- `host.jsx` (ExtendScript) clones the active sequence into temporary `__QuickClip_…` sequences, disables everything
  except the clip being exported, sets a precise In/Out range and hands it to Media Encoder with
  `app.encoder.encodeSequence` (video) or renders a single frame with `exportAsMediaDirect` (PNG). Temporary
  sequences are deleted when the job finishes. Your original sequence, playhead and In/Out points are not changed.
- The **Alt+right-click helper** (`helper-src/QuickClipMenu.cs`, compiled to `QuickClipMenu.exe` during install) is
  started by the hidden extension when Premiere runs. Exactly what it does:
  - installs a Windows **low-level mouse hook** (`WH_MOUSE_LL`). All mouse events are passed through unchanged,
    except a right-button press/release made **while Alt is held and Premiere Pro is the foreground app**; that one
    click is consumed and the QuickClip menu is shown instead;
  - reads the state of the **Alt and Esc keys** with `GetAsyncKeyState`. There is **no keyboard hook** and nothing
    is recorded;
  - talks to the extension only through three small files in a per-session folder under `%APPDATA%\QuickClip`
    (`heartbeat.txt`, `helper-status.txt`, `request.json`). It accepts only four fixed commands;
  - has **no network access**, does not touch the registry and writes no other files;
  - **exits by itself** about 10 seconds after the extension's heartbeat stops (when Premiere closes). A single
    instance runs per session. It is not registered for Windows startup.
- The installer puts the helper in a content-addressed folder (`helper/<first 12 hex chars of its SHA-256>/`) and
  records it in `helper/current.json`, so a still-running older helper never blocks an update.

## Privacy

QuickClip makes **no network connections** (the panels' Content-Security-Policy sets `connect-src 'none'`, and the
helper has no network code). It reads your timeline, the selected preset files and Adobe's system presets. It writes:
exported files in your output folder; temporary presets in `%TEMP%`; diagnostic logs in `%APPDATA%\QuickClip\logs`
(JSON lines with event names, sequence and clip names, output paths and Media Encoder job IDs; they stay on your PC
and can be deleted any time); helper exchange files in `%APPDATA%\QuickClip\menu_*`; install backups in
`%LOCALAPPDATA%\QuickClip`; and the one registry value described above.

## Building the helper yourself

The installer builds it automatically. To build it for development or testing:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File helper-src\build.ps1
# -> build\QuickClipMenu.exe (ignored by git); prints its SHA-256
```

This runs `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe` with references to
`System.Drawing` and `System.Windows.Forms`, then the helper's `--self-test`.

## Development and tests

```powershell
npm test                      # Node unit tests (host.jsx, panels, menu bridge) with a mocked Premiere API
powershell -NoProfile -ExecutionPolicy Bypass -File helper-src\build.ps1
npm run test:helper           # starts the real helper briefly with a "busy" heartbeat (never acts on input)
powershell -NoProfile -ExecutionPolicy Bypass -File tests\installer.test.ps1 -PackageRoot .
powershell -NoProfile -ExecutionPolicy Bypass -File tests\update-locks.test.ps1 -PackageRoot .
```

The PowerShell tests install into temporary folders under `%TEMP%` only; they do not touch the registry, your real CEP
extensions folder or Premiere settings. Tests use invented example names and synthetic preset fixtures
(`tests/fixtures`), not Adobe files.

After changing anything in `extension/`, regenerate the file list the installer verifies:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update-package-files.ps1
```

Not covered by automated tests: the extension running inside a real Premiere Pro, actual Media Encoder renders and the
encoded output. Combinations such as HDR, captions, transitions, nested sequences and adjustment layers have not all
been checked.

## Troubleshooting

- No menu on Alt+right-click: make sure Premiere Pro is the active window, and fully restart it after installing. The
  panel shows the helper connection state, and **진단 로그 열기** opens the log folder.
- If Premiere stops responding during an export, QuickClip never submits the same export twice; check the output
  folder and Media Encoder.
- After a crash, temporary `__QuickClip_…` sequences may remain in the project. Do not delete one that Media Encoder is
  still rendering.

## References

- [Adobe CEP 12 HTML Extension Cookbook](https://github.com/Adobe-CEP/CEP-Resources/blob/master/CEP_12.x/Documentation/CEP%2012%20HTML%20Extension%20Cookbook.md) (extension folders, PlayerDebugMode, invisible extensions, events)
- [Adobe CEP `CSInterface.js` reference](https://github.com/Adobe-CEP/CEP-Resources/blob/master/CEP_12.x/CSInterface.js) (QuickClip does not bundle it; it uses the same `window.__adobe_cep__` API directly)
- [Adobe PProPanel sample](https://github.com/Adobe-CEP/Samples/blob/master/PProPanel/jsx/PPRO/Premiere.jsx) (Media Encoder handoff, callbacks, `startBatch`)
- [Premiere Pro ExtendScript declarations](https://github.com/Adobe-CEP/Samples/blob/master/PProPanel/jsx/PremierePro.23.0.d.ts) (`Sequence.exportAsMediaDirect`)
- [Premiere Pro export settings overview](https://helpx.adobe.com/premiere/desktop/render-and-export/export-files/overview-of-export-settings.html)
- [Microsoft: LowLevelMouseProc](https://learn.microsoft.com/en-us/windows/win32/winmsg/lowlevelmouseproc)
- [Microsoft: ContextMenuStrip](https://learn.microsoft.com/en-us/dotnet/api/system.windows.forms.contextmenustrip)
- [Microsoft: File.Replace](https://learn.microsoft.com/en-us/dotnet/api/system.io.file.replace?view=netframework-4.8)
- [Microsoft: pushd](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/pushd)
- [Chrome background timer throttling](https://developer.chrome.com/blog/background_tabs) (the hidden extension disables it)

## License

[MIT](LICENSE) © 2026 mongsx. Adobe, Premiere Pro and Adobe Media Encoder are trademarks of Adobe.

---

## 한국어

QuickClip은 Windows용 **비공식** Adobe Premiere Pro 확장 프로그램입니다. 타임라인에서 클립을 선택하고 **Alt를 누른 채
우클릭**한 뒤 Alt를 놓으면 다음 메뉴가 나옵니다.

- 선택 클립 각각 내보내기 (Adobe Media Encoder로 클립마다 별도 파일)
- 현재 장면 캡처 (PNG)
- 선택 클립 첫 프레임 캡처 (PNG)
- QuickClip 설정 열기

같은 기능은 **창 > 확장 프로그램 > QuickClip — 선택 클립 출력** 패널에도 있습니다. 화면은 한국어로만 제공됩니다.

> **비공식 프로그램이며 Adobe와 제휴하거나 Adobe의 승인을 받지 않았습니다.** Adobe, Premiere Pro, Adobe Media Encoder는
> Adobe의 상표입니다. 이 저장소에는 Adobe 파일이 포함되어 있지 않습니다.

**지원 안내:** MIT 라이선스로 있는 그대로 제공되며, 보증이나 지원을 약속하지 않습니다. 이슈와 PR은 환영하지만 답변하지
못할 수 있습니다.

### 필요한 환경

- Windows 10/11 (Mac 버전 없음)
- Premiere Pro 2025 또는 2026 (CEP 12)
- 영상 출력에는 같은 세대의 Adobe Media Encoder (PNG 캡처에는 필요 없음)
- Windows에 기본 포함된 .NET Framework 4.x (설치할 때 Alt+우클릭 보조 프로그램을 컴파일합니다)
- 관리자 권한, Node.js, 인터넷 연결은 필요 없습니다.

### 설치 / 업데이트 / 제거

1. 저장소를 내려받아(**Code > Download ZIP** 또는 `git clone`) 로컬 폴더에 둡니다.
2. 작업을 저장하고 Premiere Pro와 Media Encoder를 종료합니다.
3. **`install.cmd`** 를 실행합니다. 업데이트할 때는 새 버전에서 **`update.cmd`** 를 실행합니다(설정은 유지됩니다).
4. `QuickClip 0.9.0 installed and verified.`가 보이면 Premiere Pro를 실행합니다.

설치기는 현재 Windows 사용자에게만 다음을 합니다: `helper-src\QuickClipMenu.cs`를 컴파일하고 자체 검사 실행,
`%APPDATA%\Adobe\CEP\extensions\io.github.mongsx.quickclip`에 파일 복사 및 SHA-256 검증, 바뀌는 파일을
`%LOCALAPPDATA%\QuickClip\install-backups`에 백업, `문서\QuickClip Exports` 폴더 생성, 그리고 필요하면
`PlayerDebugMode` 설정. 인터넷에서 아무것도 내려받거나 실행하지 않습니다.

**PlayerDebugMode 안내:** QuickClip은 서명되지 않은 확장이라 설치기가 `HKCU\Software\Adobe\CSXS.12`에
`PlayerDebugMode = "1"`(문자열)을 설정합니다. 이 설정이 켜져 있으면 **현재 사용자에게 설치된 서명되지 않은 CEP 12 확장
프로그램을 모두** Premiere가 불러옵니다. 신뢰하는 확장만 설치하세요. 끄려면 `uninstall.cmd -ResetPlayerDebugMode`
(QuickClip이 처음 바꾸기 전 값으로 복원) 또는 `reg delete "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /f`를
실행합니다. 끄면 QuickClip도 더 이상 로드되지 않습니다.

**백신·EDR·SmartScreen 경고:** 설치기는 PowerShell에서 Windows의 `csc.exe`로 `helper-src\QuickClipMenu.cs`를 PC에서
직접 컴파일합니다. 그 결과물은 `%APPDATA%`에 놓이는 **서명되지 않은** `QuickClipMenu.exe`이며, Premiere Pro가 실행되는
동안 전역 저수준 마우스 후크를 설정합니다. 그래서 Microsoft Defender, 회사의 EDR 도구, SmartScreen이 경고하거나 차단할
수 있습니다. 전체 소스는 `helper-src`에 있으니 직접 검토하고 빌드할 수 있습니다. 회사 PC라면 설치 전에 IT 정책을 확인하세요.

**제거:** Premiere Pro와 Media Encoder를 종료한 뒤 `uninstall.cmd`(확장 폴더만 제거)를 실행합니다.
`-RemoveData`를 붙이면 로그·보조 프로그램 교환 폴더·설치 백업도 지우고, `-ResetPlayerDebugMode`를 붙이면 위 레지스트리
값을 복원합니다. 내보낸 파일과 `문서\QuickClip Exports` 폴더는 지우지 않습니다.

### 프리셋

- 가로형 1920 × 1080, 세로형 1080 × 1920(기본값), 사용자 지정 크기(짝수, 너비 16~16384, 높이 16~8192)는 동봉된 H.264
  30fps 템플릿 `presets/9-16_30fps.epr`의 임시 복사본에서 프레임 크기만 바꿔 사용합니다.
- **소스 일치 · 적응형 높은 비트레이트**와 **PNG 캡처**는 Adobe 프리셋을 동봉하지 않고, 실행 중인 Premiere와 같은 연도의
  `C:\Program Files\Adobe\Adobe Media Encoder <연도>` 또는 `Adobe Premiere Pro <연도>` 아래
  `MediaIO\systempresets`에 있는 Adobe 시스템 프리셋을 그때그때 읽어 임시 복사본으로 사용합니다. Adobe 앱을 다른
  위치에 설치했다면 영상은 **별도 EPR 파일 불러오기…** 로 프리셋을 직접 고르세요.
- 사용자 프리셋과 Adobe 파일은 수정하지 않습니다. 기본 파일명 규칙은 `{clip}_{date}_{time}_{counter}`이며 기존 파일을
  덮어쓰지 않습니다.

### Alt+우클릭 보조 프로그램이 하는 일

- Premiere가 실행 중일 때 숨은 확장이 실행하며, Premiere를 닫으면 약 10초 안에 스스로 종료합니다. 시작프로그램이나
  서비스로 등록하지 않습니다.
- Windows 저수준 마우스 후크를 사용합니다. 모든 마우스 입력은 그대로 전달하고, **Premiere가 활성 창이고 Alt를 누른 상태의
  우클릭 한 번만** 가로채 QuickClip 메뉴를 보여줍니다.
- Alt와 Esc 키의 눌림 상태만 확인합니다. **키보드 후크나 입력 기록은 없습니다.**
- 세션 폴더(`%APPDATA%\QuickClip\menu_*`)의 작은 파일 세 개로만 확장과 통신하며, 정해진 명령 네 가지만 받습니다.
  **네트워크 통신과 레지스트리 접근은 없습니다.**

### 개인정보

QuickClip은 외부 네트워크에 연결하지 않습니다. 진단 로그(`%APPDATA%\QuickClip\logs`)에는 시퀀스·클립 이름, 출력 경로,
Media Encoder 작업 ID가 기록되며 PC에만 저장됩니다. 언제든 지워도 됩니다.

### 개발 / 테스트

위 영어 섹션의 [Development and tests](#development-and-tests)를 참고하세요. 실제 Premiere Pro 안에서의 동작과 Media
Encoder 렌더 결과는 자동 테스트로 확인하지 않습니다.

### 라이선스

[MIT](LICENSE) © 2026 mongsx.
