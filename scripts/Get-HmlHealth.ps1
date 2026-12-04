[CmdletBinding()]
param([switch]$FrontendOnly, [switch]$DatabaseOnly)
$ErrorActionPreference = 'Stop'
$hmlArgs = @('health')
if ($FrontendOnly) { $hmlArgs += '--frontend-only' }
if ($DatabaseOnly) { $hmlArgs += '--database-only' }
& node (Join-Path $PSScriptRoot 'hml-services.mjs') @hmlArgs
if ($LASTEXITCODE -ne 0) { throw "Operação HML falhou (código $LASTEXITCODE)." }
