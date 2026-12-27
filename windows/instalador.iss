; Instalador por usuario: no pide permisos de administrador.
[Setup]
AppId={{6E0F2C1B-5B0E-4C7E-9B0C-BEA0DE100001}
AppName=BeAModel
AppVersion={#Version}
AppPublisher=BeAModel
DefaultDirName={localappdata}\Programs\BeAModel
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=salida
OutputBaseFilename=BeAModel-Instalador
SetupIconFile=BeAModel.ico
UninstallDisplayIcon={app}\BeAModel.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "inicio"; Description: "Arrancar el servidor de BeAModel al iniciar Windows"; Flags: unchecked

[Files]
Source: "paquete\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[InstallDelete]
Type: filesandordirs; Name: "{app}\app"

[Icons]
Name: "{autoprograms}\BeAModel\BeAModel"; Filename: "{app}\BeAModel.exe"
Name: "{autoprograms}\BeAModel\Claves de IA"; Filename: "{app}\BeAModel.exe"; Parameters: "--claves"
Name: "{autoprograms}\BeAModel\Detener BeAModel"; Filename: "{app}\BeAModel.exe"; Parameters: "--salir"
Name: "{autodesktop}\BeAModel"; Filename: "{app}\BeAModel.exe"
Name: "{userstartup}\BeAModel"; Filename: "{app}\BeAModel.exe"; Parameters: "--fondo"; Tasks: inicio

[Run]
Filename: "{app}\BeAModel.exe"; Description: "Abrir BeAModel"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\BeAModel.exe"; Parameters: "--salir"; Flags: waituntilterminated; RunOnceId: "Salir"

[Code]
// Al actualizar hay que parar el servidor antes de cambiar sus archivos
function PrepareToInstall(var NeedsRestart: Boolean): String;
var R: Integer;
begin
  if FileExists(ExpandConstant('{app}\BeAModel.exe')) then Exec(ExpandConstant('{app}\BeAModel.exe'), '--salir', '', SW_HIDE, ewWaitUntilTerminated, R);
  Result := '';
end;
