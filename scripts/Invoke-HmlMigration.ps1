[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Planejar','Diagnostico','Executar','Verificar')][string]$Modo,
    [Parameter(Mandatory)][ValidateSet('seaf_gestao_hml','seaf_gestao_hml_test')][string]$Banco,
    [string]$Aprovacao,
    [switch]$Online,
    [ValidateSet('A','B-1.1.0')][string]$Versao = 'A'
)
$ErrorActionPreference = 'Stop'
if ($Versao -eq 'B-1.1.0') {
    if ($Aprovacao) { throw 'A alternativa B-1.1.0 usa o aceite protegido no diretório local aprovado.' }
    if ($Modo -ne 'Planejar' -and -not $Online) { throw 'A operação conectada exige -Online.' }
    $localMode = @{ Planejar='Planejar'; Diagnostico='Diagnosticar'; Executar='Aplicar'; Verificar='Verificar' }[$Modo]
    $entry = Join-Path $PSScriptRoot 'hml-migration-incremental.mjs'
    if ($Modo -eq 'Planejar') {
        & node $entry --mode $localMode --database $Banco
    } else {
        $input | & node $entry --mode $localMode --database $Banco
    }
    if ($LASTEXITCODE -ne 0) { throw "Executor HML recusou a operação (código $LASTEXITCODE)." }
    return
}
$migrationArgs = @('--mode', $Modo, '--database', $Banco)
if ($Aprovacao) { $migrationArgs += @('--approval', $Aprovacao) }
if ($Online) { $migrationArgs += '--online' }
$entry = Join-Path $PSScriptRoot 'hml-migration.mjs'
if ($Online -or $Modo -in @('Executar','Verificar')) {
    $input | & node $entry @migrationArgs
} else {
    & node $entry @migrationArgs
}
if ($LASTEXITCODE -ne 0) { throw "Executor HML recusou a operação (código $LASTEXITCODE)." }
