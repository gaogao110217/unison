param(
    [string]$SourceDir = "",
    [string]$OutputExe = ""
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $OutputExe) {
    $OutputExe = Join-Path $Root "dist\Unison-Setup.exe"
}

if (-not $SourceDir) {
    $candidates = @(
        (Join-Path $Root "unison"),
        (Join-Path $HOME ".codex\skills\ai-team"),
        (Join-Path $HOME ".gemini\config\skills\ai-team"),
        (Join-Path $HOME ".dsh\skills\ai-team")
    )
    foreach ($c in $candidates) {
        if (Test-Path (Join-Path $c "scripts\panel.pyw")) {
            $SourceDir = $c
            break
        }
    }
}

if (-not $SourceDir -or -not (Test-Path $SourceDir)) {
    throw "未找到 Unison 源目录，请通过 -SourceDir 指定 ai-team 目录路径。"
}

$csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) {
    throw "未找到 .NET Framework 4.x 编译器 (csc.exe)。"
}

$buildDir = Join-Path $Root "build"
$stageDir = Join-Path $buildDir "stage"
$payloadZip = Join-Path $buildDir "payload.zip"
$distDir = Split-Path -Parent $OutputExe

if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
New-Item -ItemType Directory -Force -Path $distDir | Out-Null

# Files to exclude from runtime distribution
$excludeNames = @(
    "Discussion.exe",
    "team.ico",
    "AGENTS.md",
    "CLAUDE.md",
    "design-rules.md",
    "install-manifest.json",
    "Uninstall-Unison.exe"
)

Write-Host "收集 Unison 运行文件: $SourceDir"
$srcFull = (Resolve-Path $SourceDir).Path.TrimEnd('\')
$copied = 0
Get-ChildItem -Path $srcFull -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($srcFull.Length).TrimStart('\')
    if ($rel -match '(^|\\)__pycache__(\\|$)' -or $_.Extension -eq '.pyc') {
        return
    }
    if ($excludeNames -contains $_.Name) {
        return
    }
    $dest = Join-Path $stageDir $rel
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
    Copy-Item -Path $_.FullName -Destination $dest -Force
    $copied++
}
Write-Host "已收集 $copied 个运行文件。"

Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path $payloadZip) { Remove-Item -Force $payloadZip }
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDir, $payloadZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
$zipSizeKB = [math]::Round((Get-Item $payloadZip).Length / 1KB, 1)
Write-Host "已打包 payload.zip ($zipSizeKB KB)"

$iconPath = Join-Path $stageDir "scripts\ui\Unison.ico"
$installerCs = Join-Path $Root "Installer.cs"

$cscArgs = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/utf8output",
    "/out:$OutputExe",
    "/resource:$payloadZip,payload.zip",
    "/reference:System.Windows.Forms.dll",
    "/reference:System.Drawing.dll",
    "/reference:System.IO.Compression.dll",
    "/reference:System.IO.Compression.FileSystem.dll"
)
if (Test-Path $iconPath) {
    $cscArgs += "/win32icon:$iconPath"
}
$cscArgs += $installerCs

Write-Host "正在编译 $OutputExe ..."
& $csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "csc.exe 编译失败（退出码 $LASTEXITCODE）。"
}

$exeSizeKB = [math]::Round((Get-Item $OutputExe).Length / 1KB, 1)
Write-Host "构建成功: $OutputExe ($exeSizeKB KB)"
