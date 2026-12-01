<#
.SYNOPSIS
    Tareas comunes del proyecto (reemplaza al Makefile en Windows).
.EXAMPLE
    .\tasks.ps1 setup
    .\tasks.ps1 check
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('help', 'setup', 'hooks', 'run', 'check', 'test', 'test-int', 'eval', 'image', 'db-up', 'db-down', 'db-reset', 'db-test', 'web-setup', 'web', 'web-check', 'e2e', 'mobile-setup', 'mobile', 'mobile-check', 'mobile-e2e')]
    [string]$Task = 'help'
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Bot = Join-Path $Root 'bot'
$Web = Join-Path $Root 'web'
$Mobile = Join-Path $Root 'mobile'

# Ejecuta un comando en una carpeta y corta la tarea si devuelve un codigo distinto de 0.
function Invoke-Step {
    param([string]$Dir, [string]$Exe, [string[]]$Arguments = @())
    Write-Host "> $Exe $($Arguments -join ' ')" -ForegroundColor Cyan
    Push-Location $Dir
    try {
        # PowerShell 5.1 trata la salida de stderr como error; solo cuenta el codigo de salida.
        $ErrorActionPreference = 'Continue'
        & $Exe @Arguments
        if ($LASTEXITCODE -ne 0) { throw "Error en: $Exe $($Arguments -join ' ')" }
    }
    finally {
        Pop-Location
    }
}

# Recorrido de punta a punta de la app con Maestro en Expo Go, contra Supabase LOCAL:
# siembra un usuario (mobile\e2e\datos.mjs), levanta Metro en el 8082 apuntando a la base
# local, corre .maestro\recorrido.yaml, comprueba la base y borra el usuario.
# Requiere db-up, un emulador o telefono con Expo Go (MAESTRO_DEVICE elige cual) y Maestro.
function Invoke-MobileE2E {
    $maestro = (Get-Command maestro -ErrorAction SilentlyContinue).Source
    if (-not $maestro) {
        $maestro = Join-Path $env:USERPROFILE '.maestro\maestro\bin\maestro.bat'
        if (-not (Test-Path $maestro)) { throw 'Falta Maestro: https://docs.maestro.dev (carpeta %USERPROFILE%\.maestro)' }
    }
    $ErrorActionPreference = 'Continue'
    $status = (& supabase status -o json 2>$null | Out-String) | ConvertFrom-Json
    $ErrorActionPreference = 'Stop'
    if (-not $status.SECRET_KEY) { throw 'Supabase local no responde: corre .\tasks.ps1 db-up' }
    $apiPort = ([Uri]$status.API_URL).Port

    # adb no suele estar en el PATH: se usa el del SDK de Android Studio.
    $adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
    if (-not $adb) { $adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe' }
    if (-not (Test-Path $adb)) { throw 'Falta adb (Android SDK platform-tools)' }

    $device = $env:MAESTRO_DEVICE
    if (-not $device) {
        $device = (& $adb devices | Select-String '^(\S+)\s+device$' | Select-Object -First 1).Matches.Groups[1].Value
    }
    if (-not $device) { throw 'No hay emulador ni telefono conectado (adb devices)' }
    Write-Host "> dispositivo $device" -ForegroundColor Cyan
    # El telefono llega a Metro y a Supabase local por 127.0.0.1.
    & $adb -s $device reverse tcp:8082 tcp:8082 | Out-Null
    & $adb -s $device reverse "tcp:$apiPort" "tcp:$apiPort" | Out-Null

    # Sin la analitica anonima ni los avisos de Maestro.
    $env:MAESTRO_CLI_NO_ANALYTICS = '1'
    $env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = 'true'
    $env:SUPABASE_URL = "http://127.0.0.1:$apiPort"
    $env:SUPABASE_SECRET_KEY = $status.SECRET_KEY
    $metro = $null
    try {
        Invoke-Step $Mobile 'node' @('e2e/datos.mjs', 'crear')
        $user = Get-Content (Join-Path $Mobile 'e2e\.usuario.json') -Raw | ConvertFrom-Json

        # Estas variables pisan las de mobile\.env.local (nube) solo para este Metro.
        $env:EXPO_PUBLIC_SUPABASE_URL = "http://127.0.0.1:$apiPort"
        $env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $status.PUBLISHABLE_KEY
        $env:CI = '1'
        $log = Join-Path $Mobile 'e2e\metro.log'
        $metro = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npx expo start --port 8082 > `"$log`" 2>&1" `
            -WorkingDirectory $Mobile -WindowStyle Hidden -PassThru
        $ready = $false
        foreach ($i in 1..60) {
            try {
                # En PowerShell 5.1, Content es byte[] si la respuesta no viene como texto.
                $content = (Invoke-WebRequest 'http://127.0.0.1:8082/status' -UseBasicParsing -TimeoutSec 2).Content
                if ($content -is [byte[]]) { $content = [Text.Encoding]::UTF8.GetString($content) }
                if ($content -match 'running') { $ready = $true; break }
            } catch {}
            Start-Sleep -Seconds 2
        }
        if (-not $ready) { throw "Metro no arranco; revisa $log" }

        Invoke-Step $Mobile $maestro @('--device', $device, 'test', '.maestro/recorrido.yaml',
            '-e', "EMAIL=$($user.email)", '-e', "PASSWORD=$($user.password)")
        Invoke-Step $Mobile 'node' @('e2e/datos.mjs', 'verificar')
    }
    finally {
        if ($metro) { & taskkill /PID $metro.Id /T /F 2>$null | Out-Null }
        Remove-Item Env:EXPO_PUBLIC_SUPABASE_URL, Env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, Env:CI -ErrorAction SilentlyContinue
        Invoke-Step $Mobile 'node' @('e2e/datos.mjs', 'borrar')
        Remove-Item Env:SUPABASE_URL, Env:SUPABASE_SECRET_KEY, Env:MAESTRO_CLI_NO_ANALYTICS,
            Env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED -ErrorAction SilentlyContinue
    }
}

function Invoke-BotChecks {
    Invoke-Step $Bot 'uv' @('run', 'ruff', 'check', '.')
    Invoke-Step $Bot 'uv' @('run', 'ruff', 'format', '--check', '.')
    # pyright y lint-imports se llaman por Python: Windows Application Control bloquea sus .exe.
    Invoke-Step $Bot 'uv' @('run', 'python', '-m', 'pyright')
    Invoke-Step $Bot 'uv' @('run', 'python', '-c', 'import sys; from importlinter.cli import lint_imports; sys.exit(lint_imports())')
    Invoke-Step $Bot 'uv' @('run', 'pytest', 'tests/unit', '-q')
}

switch ($Task) {
    'setup'    { Invoke-Step $Bot 'uv' @('sync') }
    'hooks'    {
        if (-not (Get-Command pre-commit -ErrorAction SilentlyContinue)) {
            Invoke-Step $Root 'uv' @('tool', 'install', 'pre-commit')
        }
        Invoke-Step $Root 'pre-commit' @('install')
    }
    'run'      { Invoke-Step $Bot 'uv' @('run', 'python', '-m', 'gastos.main') }
    'test'     { Invoke-Step $Bot 'uv' @('run', 'pytest', 'tests/unit', '-q') }
    'test-int' { Invoke-Step $Bot 'uv' @('run', 'pytest', 'tests/integration', '-q') }
    'eval'     { Invoke-Step $Bot 'uv' @('run', 'python', 'eval/run_eval.py') }
    'image'    { Invoke-Step $Bot 'docker' @('build', '-t', 'gastos-bot:local', '.') }
    'db-up'    { Invoke-Step $Root 'supabase' @('start') }
    'db-down'  { Invoke-Step $Root 'supabase' @('stop') }
    'db-reset' { Invoke-Step $Root 'supabase' @('db', 'reset') }
    'db-test'  { Invoke-Step $Root 'supabase' @('test', 'db') }
    'web-setup' { Invoke-Step $Web 'npm' @('install') }
    'web'      { Invoke-Step $Web 'npm' @('run', 'dev') }
    'web-check' {
        Invoke-Step $Web 'npm' @('run', 'lint')
        Invoke-Step $Web 'npm' @('run', 'format:check')
        Invoke-Step $Web 'npx' @('next', 'typegen')
        Invoke-Step $Web 'npm' @('run', 'typecheck')
        Invoke-Step $Web 'npm' @('run', 'build')
    }
    'e2e'      {
        # La prueba crea el usuario del bot con la llave de servicio de Supabase local.
        # PowerShell 5.1 trata el stderr de la CLI como error; solo interesa el JSON de stdout.
        $ErrorActionPreference = 'Continue'
        $status = (& supabase status -o json 2>$null | Out-String) | ConvertFrom-Json
        $ErrorActionPreference = 'Stop'
        if (-not $status.SECRET_KEY) { throw 'Supabase local no responde: corre .\tasks.ps1 db-up' }
        $env:SUPABASE_SECRET_KEY = $status.SECRET_KEY
        Invoke-Step $Web 'npm' @('run', 'build')
        Invoke-Step $Web 'npm' @('run', 'e2e')
    }
    'mobile-setup' { Invoke-Step $Mobile 'npm' @('install') }
    'mobile'   { Invoke-Step $Mobile 'npx' @('expo', 'start') }
    'mobile-check' {
        Invoke-Step $Mobile 'npm' @('run', 'lint')
        Invoke-Step $Mobile 'npm' @('run', 'format:check')
        Invoke-Step $Mobile 'npm' @('run', 'typecheck')
        Invoke-Step $Mobile 'npm' @('test')
    }
    'mobile-e2e' { Invoke-MobileE2E }
    'check'    {
        Invoke-BotChecks
        Invoke-Step $Bot 'uv' @('run', 'pytest', 'tests/integration', '-q')
        Invoke-Step $Root 'supabase' @('test', 'db')
    }
    'help'     {
        Write-Host 'Uso: .\tasks.ps1 <tarea>'
        Write-Host '  setup     instala las dependencias del bot (uv sync)'
        Write-Host '  run       arranca el bot en modo polling (requiere bot\.env y db-up)'
        Write-Host '  hooks     instala pre-commit (ruff + gitleaks)'
        Write-Host '  check     lint, formato, tipos, capas, pruebas (unit + integracion) y pgTAP'
        Write-Host '  test      solo las pruebas unitarias del bot'
        Write-Host '  test-int  pruebas de integracion contra Supabase local'
        Write-Host '  eval      mide la extraccion con Gemini real (bot\eval, consume cuota)'
        Write-Host '  image     construye la imagen Docker de produccion (bot\Dockerfile)'
        Write-Host '  db-up     levanta Supabase local (requiere Docker Desktop)'
        Write-Host '  db-down   detiene Supabase local'
        Write-Host '  db-reset  reaplica migraciones y seed'
        Write-Host '  db-test   corre las pruebas pgTAP'
        Write-Host '  web-setup instala las dependencias de la web (npm install)'
        Write-Host '  web       arranca la web en modo desarrollo (requiere web\.env.local y db-up)'
        Write-Host '  web-check lint, formato, tipos y build de la web'
        Write-Host '  e2e       pruebas de Playwright de la web contra Supabase local'
        Write-Host '  mobile-setup instala las dependencias de la app movil (npm install)'
        Write-Host '  mobile    arranca Expo (requiere mobile\.env.local); abre la app con Expo Go o un dev build'
        Write-Host '  mobile-check lint, formato, tipos y pruebas de la app movil'
        Write-Host '  mobile-e2e   recorrido de punta a punta con Maestro (requiere db-up, emulador con Expo Go y Maestro)'
    }
}
