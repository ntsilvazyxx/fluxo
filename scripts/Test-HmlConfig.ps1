[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$hmlArgs = @('validate')

& node (Join-Path $PSScriptRoot 'hml-services.mjs') @hmlArgs
if ($LASTEXITCODE -ne 0) { throw "Operação HML falhou (código $LASTEXITCODE)." }
