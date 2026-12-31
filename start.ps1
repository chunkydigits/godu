#Requires -Version 5.1
<#
.SYNOPSIS
  Starts the local Godu development environment.

.DESCRIPTION
  1. Starts the Azure Cosmos DB Emulator if it is not already running
  2. Starts Azurite blob storage if it is not already running
  3. Starts the Angular UI on http://localhost:4300
  4. Starts the .NET API on http://localhost:5300 (HTTP only — required for cloudflared)

.EXAMPLE
  .\start.ps1
#>

[CmdletBinding()]
param(
    [string]$CosmosEmulatorPath = "",
    [int]$CosmosPort = 8081,
    [int]$AzuriteBlobPort = 10000,
    [int]$UiPort = 4300,
    [int]$ApiPort = 5300,
    [int]$CosmosReadyTimeoutSeconds = 180,
    [int]$AzuriteReadyTimeoutSeconds = 30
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

function Start-TitledPowerShell {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Title,
        [Parameter(Mandatory = $true)]
        [string]$Command
    )

    $safeTitle = $Title.Replace("'", "''")

    # npm and dotnet replace the console title for as long as they run.
    $prefix = @"
`$title = '$safeTitle'
`$Host.UI.RawUI.WindowTitle = `$title
`$runspace = [runspacefactory]::CreateRunspace()
`$runspace.Open()
`$keeper = [powershell]::Create()
`$keeper.Runspace = `$runspace
`$keeper.AddScript({
    param(`$windowTitle)
    while (`$true) {
        try { [Console]::Title = `$windowTitle } catch {}
        Start-Sleep -Milliseconds 500
    }
}).AddArgument(`$title) | Out-Null
`$script:goduTitleKeeper = `$keeper
`$script:goduTitleKeeperHandle = `$keeper.BeginInvoke()
"@

    Start-Process -FilePath "powershell.exe" -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command", ($prefix + [Environment]::NewLine + $Command)
    ) | Out-Null
}

function Set-GoduProcessWindowTitle {
    param(
        [Parameter(Mandatory = $true)]
        [string[]]$ProcessName,
        [Parameter(Mandatory = $true)]
        [string]$Title
    )

    try {
        if (-not ("GoduNative.WindowTitle" -as [type])) {
            Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace GoduNative {
    public static class WindowTitle {
        public static string Title = "";
        public static readonly HashSet<uint> ProcessIds = new HashSet<uint>();

        public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern bool SetWindowText(IntPtr hWnd, string text);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumProc callback, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        public static bool OnWindow(IntPtr hWnd, IntPtr lParam) {
            uint processId;
            GetWindowThreadProcessId(hWnd, out processId);
            if (ProcessIds.Contains(processId) && IsWindowVisible(hWnd)) {
                SetWindowText(hWnd, Title);
            }
            return true;
        }
    }
}
"@
        }

        [GoduNative.WindowTitle]::Title = $Title
        [GoduNative.WindowTitle]::ProcessIds.Clear()

        foreach ($name in $ProcessName) {
            Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
                [void][GoduNative.WindowTitle]::ProcessIds.Add([uint32]$_.Id)
            }
        }

        if ([GoduNative.WindowTitle]::ProcessIds.Count -eq 0) {
            return
        }

        $callback = [Delegate]::CreateDelegate(
            [GoduNative.WindowTitle+EnumProc],
            [GoduNative.WindowTitle].GetMethod("OnWindow")
        )
        [void][GoduNative.WindowTitle]::EnumWindows($callback, [IntPtr]::Zero)
    }
    catch {
        if (-not (Test-Path -Path "variable:script:goduWindowTitleWarned")) {
            $script:goduWindowTitleWarned = $true
            Write-Host "Could not set window title '$Title': $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

function Start-CosmosEmulatorIfNeeded {
    Write-Step "Cosmos DB Emulator"

    $cosmosWindowTitle = "GODU: Cosmos"
    $cosmosProcessNames = @("Microsoft.Azure.Cosmos.Emulator", "CosmosDB.Emulator")

    if (Test-PortListening -Port $CosmosPort) {
        Set-GoduProcessWindowTitle -ProcessName $cosmosProcessNames -Title $cosmosWindowTitle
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
        Set-GoduProcessWindowTitle -ProcessName $cosmosProcessNames -Title $cosmosWindowTitle
        if (Test-PortListening -Port $CosmosPort) {
            Write-Host "Cosmos emulator is ready on port $CosmosPort." -ForegroundColor Green
            return
        }

        Start-Sleep -Seconds 2
    }

    throw "Timed out after $CosmosReadyTimeoutSeconds seconds waiting for Cosmos emulator on port $CosmosPort."
}

function Resolve-AzuritePath {
    $command = Get-Command azurite -ErrorAction SilentlyContinue
    if ($command -and $command.Source) {
        return $command.Source
    }

    $vsRoot = Join-Path ${env:ProgramFiles} "Microsoft Visual Studio"
    if (Test-Path -LiteralPath $vsRoot) {
        $found = Get-ChildItem -LiteralPath $vsRoot -Filter "azurite.exe" -Recurse -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($found) {
            return $found.FullName
        }
    }

    return $null
}

function Start-AzuriteIfNeeded {
    Write-Step "Azurite blob storage"

    $azuriteWindowTitle = "GODU: Azurite"
    $azuriteData = Join-Path $repoRoot "azurite"

    if (Test-PortListening -Port $AzuriteBlobPort) {
        Set-GoduProcessWindowTitle -ProcessName @("azurite", "node") -Title $azuriteWindowTitle
        Write-Host "Already listening on port $AzuriteBlobPort." -ForegroundColor Green
        return
    }

    $azurite = Resolve-AzuritePath
    if (-not $azurite) {
        throw "Azurite not found. Install the Visual Studio Azure storage emulator tools, or put azurite on PATH."
    }

    if (-not (Test-Path -LiteralPath $azuriteData)) {
        New-Item -ItemType Directory -Path $azuriteData | Out-Null
    }

    Write-Host "Starting Azurite: $azurite"
    $azuriteCommand = @"
`$Host.UI.RawUI.WindowTitle = 'GODU: Azurite'
Write-Host 'Starting Azurite on http://127.0.0.1:$AzuriteBlobPort...' -ForegroundColor Cyan
& '$azurite' --silent --location '$azuriteData' --blobHost 127.0.0.1 --blobPort $AzuriteBlobPort --queueHost 127.0.0.1 --queuePort 10001 --tableHost 127.0.0.1 --tablePort 10002 --skipApiVersionCheck
"@
    Start-TitledPowerShell -Title $azuriteWindowTitle -Command $azuriteCommand

    $deadline = (Get-Date).AddSeconds($AzuriteReadyTimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $AzuriteBlobPort) {
            Write-Host "Azurite is ready on port $AzuriteBlobPort." -ForegroundColor Green
            return
        }

        Start-Sleep -Seconds 1
    }

    throw "Timed out after $AzuriteReadyTimeoutSeconds seconds waiting for Azurite on port $AzuriteBlobPort."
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

    Start-TitledPowerShell -Title "GODU: UI" -Command $uiCommand

    Write-Host "UI starting in a new window: GODU: UI" -ForegroundColor Green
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

    Start-TitledPowerShell -Title "GODU: API" -Command $apiCommand

    Write-Host "API starting in a new window: GODU: API" -ForegroundColor Green
}

Write-Host "Godu local environment" -ForegroundColor White
Write-Host "Repo: $repoRoot"

Start-CosmosEmulatorIfNeeded
Start-AzuriteIfNeeded
Start-GoduUi
Start-GoduApi

Write-Step "Done"
Write-Host "UI:     http://localhost:$UiPort"
Write-Host "API:    http://localhost:$ApiPort"
Write-Host "Cosmos: https://localhost:$CosmosPort"
Write-Host "Azurite: http://127.0.0.1:$AzuriteBlobPort"
Write-Host ""
Write-Host "Leave the UI and API windows open while you work."
