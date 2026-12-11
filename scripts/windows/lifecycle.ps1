param([Parameter(Mandatory)][ValidateSet('start', 'start-local', 'stop')][string]$Action)

$ErrorActionPreference = 'Stop'
$server = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$runtime = Join-Path (Split-Path -Parent $server) '.fluxo-runtime'
$statePath = Join-Path $runtime 'process.json'
$logPath = Join-Path $runtime 'fluxo.err.log'
$lock = $null

function Get-ReleaseProcess($State) {
    if (-not $State) { return }
    $process = Get-Process -Id ([int]$State.pid) -ErrorAction SilentlyContinue
    if ($process -and -not $process.HasExited -and $process.ProcessName -eq 'node' -and
        [string]$process.StartTime.ToFileTimeUtc() -eq $State.started) {
        return $process
    }
}

function Stop-ReleaseProcess($Process, [string]$Pipe) {
    $client = [IO.Pipes.NamedPipeClientStream]::new('.', $Pipe, [IO.Pipes.PipeDirection]::Out)
    try {
        $client.Connect(1000)
        $client.WriteByte(1)
    } catch [TimeoutException], [IO.IOException] {
        # If the application stopped responding, use the verified process handle.
    } finally {
        $client.Dispose()
    }
    if (-not $Process.WaitForExit(15000)) {
        $Process.Kill()
        if (-not $Process.WaitForExit(5000)) { throw 'O processo da release ainda esta em execucao.' }
    }
}

try {
    [IO.Directory]::CreateDirectory($runtime) | Out-Null
    try {
        $lock = [IO.File]::Open((Join-Path $runtime 'lifecycle.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    } catch [IO.IOException] {
        throw 'A release ja esta iniciando ou parando. Aguarde e tente novamente.'
    }

    $state = $null
    if ([IO.File]::Exists($statePath)) {
        $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    }
    $running = Get-ReleaseProcess $state
    if ($Action -eq 'stop') {
        if ($running) {
            Stop-ReleaseProcess $running $state.pipe
            Write-Host 'Fluxo encerrado.'
        } else {
            Write-Host 'Fluxo ja esta parado.'
        }
        [IO.File]::Delete($statePath)
        exit 0
    }

    if ($running) { throw 'Fluxo ja esta em execucao. Use stop.bat antes de reiniciar.' }
    [IO.File]::Delete($statePath)
    if (-not [IO.File]::Exists((Join-Path $server '.env'))) {
        throw 'Configure server\.env a partir de server\.env.vm.example.'
    }
    if (-not [IO.Directory]::Exists((Join-Path $server 'node_modules'))) {
        throw 'Em server, execute npm ci --include=dev e npm run prisma:generate.'
    }

    $nodeExe = (Get-Command node.exe -CommandType Application).Source
    $pipe = 'fluxo-release-' + [Guid]::NewGuid().ToString('N')
    $ready = Join-Path $runtime ($pipe + '.ready')
    $env:FLUXO_RELEASE_PIPE = $pipe
    $env:FLUXO_RELEASE_READY = $ready
    $process = $null
    try {
        $nodeArgs = @('scripts/windows/serve.mjs')
        if ($Action -eq 'start-local') { $nodeArgs += '--local' }
        $process = Start-Process -FilePath $nodeExe -ArgumentList $nodeArgs `
            -WorkingDirectory $server -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $runtime 'fluxo.out.log') -RedirectStandardError $logPath
        [ordered]@{
            pid = $process.Id
            started = [string]$process.StartTime.ToFileTimeUtc()
            pipe = $pipe
        } | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding Ascii

        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        while (-not $process.HasExited -and [DateTime]::UtcNow -lt $deadline) {
            if ([IO.File]::Exists($ready)) {
                $url = Get-Content -LiteralPath $ready -Raw
                Write-Host ("Fluxo em execucao em " + $url)
                exit 0
            }
            Start-Sleep -Milliseconds 200
        }
        throw 'O Fluxo nao iniciou. Confirme as configuracoes e consulte o log.'
    } catch {
        if ($process -and -not $process.HasExited) { Stop-ReleaseProcess $process $pipe }
        [IO.File]::Delete($statePath)
        throw
    } finally {
        [IO.File]::Delete($ready)
        [IO.File]::Delete($ready + '.tmp')
    }
} catch {
    Write-Host ('Erro: ' + $_.Exception.Message)
    Write-Host ('Log da aplicacao: ' + $logPath)
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
