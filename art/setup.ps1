# Richtet Blender für Kick Arena ein: offizielles ZIP, Prüfsumme und Signatur werden kontrolliert, keine Administratorrechte, nichts systemweit.
# Aufruf: .\art\setup.ps1        Vorhandenes wird nicht erneut geladen.
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$version = '5.3.1'; $sha = '7545c1e6e505297e8ba63d2cd6939daeba6c90c91946a8f6b7ef741e334b8005'
$dir = Join-Path $env:USERPROFILE 'Tools\Blender'; $exe = Join-Path $dir "blender-$version-windows-x64\blender.exe"; $extra = Join-Path $dir 'python-zusatz'
if (-not (Test-Path $exe)) {
  New-Item -ItemType Directory -Force $dir | Out-Null; $zip = Join-Path $dir "blender-$version-windows-x64.zip"
  Invoke-WebRequest "https://download.blender.org/release/Blender5.3/blender-$version-windows-x64.zip" -OutFile $zip -UseBasicParsing
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha) { Remove-Item $zip; throw 'Prüfsumme stimmt nicht, Download verworfen.' }
  Expand-Archive $zip $dir; Remove-Item $zip
}
if ((Get-AuthenticodeSignature $exe).Status -ne 'Valid') { throw 'Blender ist nicht gültig signiert.' }
if (-not (Test-Path (Join-Path $extra 'PIL'))) {
  $py = Get-ChildItem (Split-Path $exe) -Recurse -Filter python.exe | Select-Object -First 1
  & $py.FullName -m pip install --only-binary=:all: --target $extra 'pillow==13.0.0'
}
Write-Output "Bereit: $exe"
