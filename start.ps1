#Requires -Version 5.1
<#
.SYNOPSIS
  Starts the local Godu development environment.

.DESCRIPTION
  1. Starts the Azure Cosmos DB Emulator if it is not already running
  2. Starts the Angular UI on http://localhost:4300
  3. Starts the .NET API on http://localhost:5300 (HTTP only — required for cloudflared)

.EXAMPLE
  .\start.ps1
#>

[CmdletBinding()]
param(
    [string]$CosmosEmulatorPath = "",
    [int]$CosmosPort = 8081,
    [int]$UiPort = 4300,
    [int]$ApiPort = 5300,
    [int]$CosmosReadyTimeoutSeconds = 180
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$uiPath = Join-Path $repoRoot "src\frontend\godu-app"
$apiProject = Join-Path $repoRoot "src\backend\Godu.Api\Godu.Api.csproj"

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Test-PortListening {
    param(
        [string]$HostName = "localhost",
        [int]$Port
    )

    try {
        $client = [System.Net.Sockets.TcpClient]::new()
        $async = $client.BeginConnect($HostName, $Port, $null, $null)
        $waited = $async.AsyncWaitHandle.WaitOne(500)
        if (-not $waited) {
            $client.Close()
            return $false
        }

        $client.EndConnect($async)
        $client.Close()
        return $true
    }
    catch {
        return $false
    }
}

function Get-CosmosEmulatorProcess {
    Get-Process -Name "Microsoft.Azure.Cosmos.Emulator", "CosmosDB.Emulator" -ErrorAction SilentlyContinue
}

function Resolve-CosmosEmulatorPath {
    if ($CosmosEmulatorPath -and (Test-Path -LiteralPath $CosmosEmulatorPath)) {
        return $CosmosEmulatorPath
    }

    $candidates = @(
        "${env:ProgramFiles}\Azure Cosmos DB Emulator\Microsoft.Azure.Cosmos.Emulator.exe",
        "${env:ProgramFiles}\Azure Cosmos DB Emulator\CosmosDB.Emulator.exe"
    )

    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    return $null
}

function Start-CosmosEmulatorIfNeeded {
    Write-Step "Cosmos DB Emulator"

    if (Test-PortListening -Port $CosmosPort) {
        Write-Host "Already listening on port $CosmosPort." -ForegroundColor Green
        return
    }

    $existing = Get-CosmosEmulatorProcess
    if ($existing) {
        Write-Host "Emulator process is running; waiting for port $CosmosPort..." -ForegroundColor Yellow
    }
    else {
        $emulator = Resolve-CosmosEmulatorPath
        if (-not $emulator) {
            throw "Cosmos DB Emulator not found. Install it or pass -CosmosEmulatorPath."
        }

        Write-Host "Starting emulator: $emulator"
        Start-Process -FilePath $emulator | Out-Null
    }

    $deadline = (Get-Date).AddSeconds($CosmosReadyTimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $CosmosPort) {
            Write-Host "Cosmos emulator is ready on port $CosmosPort." -ForegroundColor Green
            return
        }

        Start-Sleep -Seconds 2
    }

    throw "Timed out after $CosmosReadyTimeoutSeconds seconds waiting for Cosmos emulator on port $CosmosPort."
}

function Start-GoduUi {
    Write-Step "Angular UI (http://localhost:$UiPort)"

    if (-not (Test-Path -LiteralPath $uiPath)) {
        throw "UI path not found: $uiPath"
    }

    if (Test-PortListening -Port $UiPort) {
        Write-Host "Port $UiPort is already in use — assuming UI is running." -ForegroundColor Yellow
        return
    }

    $uiCommand = @"
Set-Location -LiteralPath '$uiPath'
Write-Host 'Starting Godu UI on http://localhost:$UiPort...' -ForegroundColor Cyan
npm start -- --port $UiPort --ssl false
"@

    Start-Process -FilePath "powershell.exe" -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command", $uiCommand
    ) | Out-Null

    Write-Host "UI starting in a new window." -ForegroundColor Green
}

function Start-GoduApi {
    Write-Step ".NET API (http://localhost:$ApiPort, no SSL)"

    if (-not (Test-Path -LiteralPath $apiProject)) {
        throw "API project not found: $apiProject"
    }

    if (Test-PortListening -Port $ApiPort) {
        Write-Host "Port $ApiPort is already in use — assuming API is running." -ForegroundColor Yellow
        return
    }

    $apiCommand = @"
Set-Location -LiteralPath '$(Split-Path -Parent $apiProject)'
Write-Host 'Starting Godu API...' -ForegroundColor Cyan
dotnet run --project '$apiProject' --launch-profile http
"@

    Start-Process -FilePath "powershell.exe" -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command", $apiCommand
    ) | Out-Null

    Write-Host "API starting in a new window." -ForegroundColor Green
}

Write-Host "Godu local environment" -ForegroundColor White
Write-Host "Repo: $repoRoot"

Start-CosmosEmulatorIfNeeded
Start-GoduUi
Start-GoduApi

Write-Step "Done"
Write-Host "UI:    http://localhost:$UiPort"
Write-Host "API:   http://localhost:$ApiPort"
Write-Host "Cosmos: https://localhost:$CosmosPort"
Write-Host ""
Write-Host "Leave the UI and API windows open while you work."
