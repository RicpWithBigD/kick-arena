# Baut Spieler, Bewegungen, Stadion und Zuschauer mit Blender ohne Fenster und legt sie in client/assets ab.
# Aufruf: .\art\build.ps1            alles (ca. 5 min)
#         .\art\build.ps1 moves      nur Bewegungen (ca. 20 s)
#         .\art\build.ps1 players    nur Körper, Kleidung und Schuhe
#         .\art\build.ps1 heads      nur Gesichter, Frisuren und Stirnband (nach players)
#         .\art\build.ps1 gear       nur Ausrüstung aus dem Shop: Brille, Maske, Schal, Bandagen, Armling, weitere Schuhe und Frisuren (nach players)
#         .\art\build.ps1 stadium    nur Tribünen, Tore, Bänke und Geräte (ca. 25 s)
#         .\art\build.ps1 training   nur Trainingsgelände und Übungsgeräte (ca. 15 s)
#         .\art\build.ps1 street     nur Straßenplatz (ca. 30 s)
#         .\art\build.ps1 crowd      nur Zuschauer und Personal (ca. 50 s)
param([ValidateSet('all', 'moves', 'players', 'heads', 'gear', 'stadium', 'training', 'street', 'crowd')][string]$part = 'all')
$blender = if ($env:BLENDER) { $env:BLENDER } else { Join-Path $env:USERPROFILE 'Tools\Blender\blender-5.3.1-windows-x64\blender.exe' }
if (-not (Test-Path $blender)) { Write-Error "Blender fehlt ($blender). Erst .\art\setup.ps1 ausführen."; exit 1 }
$jobs = [ordered]@{ moves = 'moves.py'; players = 'build_player.py'; heads = 'build_heads.py'; gear = 'build_gear.py'; stadium = 'stadium.py'; training = 'training.py'; street = 'street.py'; crowd = 'crowd.py' }
$scripts = if ($part -eq 'all') { $jobs.Values } else { $jobs[$part] }
foreach ($s in $scripts) {
  & $blender --background --factory-startup --python-exit-code 3 --python (Join-Path $PSScriptRoot "pipeline\$s") | Where-Object { $_ -match '^\[|Error|Traceback|File "|line \d' }
  if ($LASTEXITCODE) { Write-Error "$s ist fehlgeschlagen."; exit 1 }
}
Write-Output 'Fertig. Jetzt ASSET_V in client/figure.js erhöhen und npm test ausführen.'
