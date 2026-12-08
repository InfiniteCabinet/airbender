; Airbender installer - v1.0.0 - 2026-12-07
; Installs Airbender.exe, registers the virtual camera "Airbender" (Unity Capture filter, MIT,
; registered under that name) and adds Start menu / desktop shortcuts. No OBS needed.
; Build: app\build.ps1 (passes /DAppVersion=x.y.z)

#ifndef AppVersion
  #define AppVersion "1.1.0"
#endif
#define AppName "Airbender"
#define CamName "Airbender"

[Setup]
AppId={{6E0B8A52-3C1F-4D7B-9B7E-A1B2C3D4E5F6}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=InfiniteCabinet
AppPublisherURL=https://airbender-camera.netlify.app
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Output
OutputBaseFilename=Airbender-Setup-{#AppVersion}
SetupIconFile=..\app\assets\airbender.ico
UninstallDisplayIcon={app}\Airbender.exe
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
VersionInfoVersion={#AppVersion}
VersionInfoDescription=Airbender virtual camera

[Tasks]
Name: "desktopicon"; Description: "Put an Airbender shortcut on the desktop"; GroupDescription: "Shortcuts:"
Name: "startup"; Description: "Start Airbender when I sign in (the camera is ready in Zoom without opening anything)"; GroupDescription: "Start:"; Flags: unchecked

[Files]
Source: "..\app\dist\Airbender\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "camera\UnityCaptureFilter64.dll"; DestDir: "{app}\camera"; Flags: ignoreversion restartreplace uninsrestartdelete; Check: FilterNeedsCopy('UnityCaptureFilter64.dll')
Source: "camera\UnityCaptureFilter32.dll"; DestDir: "{app}\camera"; Flags: ignoreversion restartreplace uninsrestartdelete; Check: FilterNeedsCopy('UnityCaptureFilter32.dll')
Source: "camera\LICENSE-UnityCapture.txt"; DestDir: "{app}\camera"; Flags: ignoreversion

[Icons]
Name: "{group}\Airbender"; Filename: "{app}\Airbender.exe"; Comment: "Start Airbender and open its controller"
Name: "{group}\Airbender Controller"; Filename: "{app}\Airbender.exe"; Parameters: "--controller"; Comment: "Open the Airbender controller"
Name: "{group}\Airbender Preview"; Filename: "{app}\Airbender.exe"; Parameters: "--preview"; Comment: "See what Zoom sees from the Airbender camera"
Name: "{group}\Quit Airbender"; Filename: "{app}\Airbender.exe"; Parameters: "--quit"; Comment: "Stop Airbender and its camera"
Name: "{group}\Uninstall Airbender"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Airbender"; Filename: "{app}\Airbender.exe"; Comment: "Start Airbender and open its controller"; Tasks: desktopicon
Name: "{userstartup}\Airbender"; Filename: "{app}\Airbender.exe"; Parameters: "--background"; Tasks: startup

[Registry]
; airbender:// links: the controller's "Start Airbender" button works even after Airbender was stopped.
Root: HKCR; Subkey: "airbender"; ValueType: string; ValueName: ""; ValueData: "URL:Airbender"; Flags: uninsdeletekey
Root: HKCR; Subkey: "airbender"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCR; Subkey: "airbender\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\Airbender.exe,0"
Root: HKCR; Subkey: "airbender\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Airbender.exe"" ""%1"""

[Run]
; The camera: register both filters under the name "Airbender" (64-bit and 32-bit apps).
Filename: "{sys}\regsvr32.exe"; Parameters: "/s /i:UnityCaptureName={#CamName} ""{app}\camera\UnityCaptureFilter64.dll"""; StatusMsg: "Adding the Airbender camera..."; Flags: runhidden waituntilterminated
Filename: "{syswow64}\regsvr32.exe"; Parameters: "/s /i:UnityCaptureName={#CamName} ""{app}\camera\UnityCaptureFilter32.dll"""; StatusMsg: "Adding the Airbender camera..."; Flags: runhidden waituntilterminated
Filename: "{app}\Airbender.exe"; Description: "Start Airbender now"; Flags: postinstall nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{app}\Airbender.exe"; Parameters: "--quit"; Flags: runhidden waituntilterminated; RunOnceId: "QuitApp"
Filename: "{sys}\regsvr32.exe"; Parameters: "/s /u ""{app}\camera\UnityCaptureFilter64.dll"""; Flags: runhidden waituntilterminated; RunOnceId: "UnregCam64"
Filename: "{syswow64}\regsvr32.exe"; Parameters: "/s /u ""{app}\camera\UnityCaptureFilter32.dll"""; Flags: runhidden waituntilterminated; RunOnceId: "UnregCam32"

[Code]
// Browsers and call apps load the camera filter as soon as they list cameras,
// so on an upgrade the DLL is often in use. The filter is a pinned third-party
// build: skip it when the same-size file is already there; otherwise the
// restartreplace flag swaps it at the next reboot instead of failing.
function FilterNeedsCopy(Name: String): Boolean;
var Dest: String; Have, Ours: Int64;
begin
  Dest := ExpandConstant('{app}\camera\') + Name;
  Result := True;
  if FileExists(Dest) and FileSize64(Dest, Have) then begin
    ExtractTemporaryFile(Name);
    if FileSize64(ExpandConstant('{tmp}\') + Name, Ours) then
      Result := Have <> Ours;
  end;
end;

// Stop a running Airbender before files are replaced (upgrade).
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  if FileExists(ExpandConstant('{app}\Airbender.exe')) then
    Exec(ExpandConstant('{app}\Airbender.exe'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Sleep(1500);
  Result := '';
end;
