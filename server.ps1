param(
    [int]$Port = 8765,
    [string]$RootDir = ""
)

$ErrorActionPreference = "Stop"

# Resolve game root directory: explicit -RootDir > script folder > USB subfolder (Kotoba Realm)
if (-not [string]::IsNullOrWhiteSpace($RootDir)) {
    $ResolvedRoot = $RootDir
} elseif (Test-Path -LiteralPath (Join-Path $PSScriptRoot "index.html")) {
    $ResolvedRoot = $PSScriptRoot
} else {
    $SubFolderName = ([char]0x8A00) + ([char]0x9748) + ([char]0x4E4B) + ([char]0x5883)
    $SubFolder = Join-Path $PSScriptRoot $SubFolderName
    if (Test-Path -LiteralPath (Join-Path $SubFolder "index.html")) {
        $ResolvedRoot = $SubFolder
    } else {
        $ResolvedRoot = $PSScriptRoot
    }
}

$RootFull = [System.IO.Path]::GetFullPath($ResolvedRoot)
$Sep = [System.IO.Path]::DirectorySeparatorChar
$RootPrefix = if ($RootFull.EndsWith($Sep)) { $RootFull } else { $RootFull + $Sep }

$MimeTypes = @{
    ".js"   = "text/javascript; charset=utf-8"
    ".mjs"  = "text/javascript; charset=utf-8"
    ".wasm" = "application/wasm"
    ".json" = "application/json; charset=utf-8"
    ".gguf" = "application/octet-stream"
    ".html" = "text/html; charset=utf-8"
    ".htm"  = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".png"  = "image/png"
    ".svg"  = "image/svg+xml"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".ico"  = "image/x-icon"
    ".ogg"  = "audio/ogg"
    ".mp3"  = "audio/mpeg"
    ".wav"  = "audio/wav"
    ".txt"  = "text/plain; charset=utf-8"
    ".md"   = "text/markdown; charset=utf-8"
}

function Send-StatusResponse {
    param(
        [System.Net.HttpListenerResponse]$Response,
        [int]$StatusCode,
        [string]$Message
    )
    $Response.StatusCode = $StatusCode
    $Response.ContentType = "text/plain; charset=utf-8"
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Message)
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Stream-FileRange {
    param(
        [System.IO.FileStream]$FileStream,
        [System.IO.Stream]$OutStream,
        [long]$StartOffset,
        [long]$ByteCount
    )
    $FileStream.Position = $StartOffset
    $buffer = New-Object byte[] 65536
    $remaining = $ByteCount
    while ($remaining -gt 0) {
        $toRead = [int][Math]::Min($buffer.Length, $remaining)
        $read = $FileStream.Read($buffer, 0, $toRead)
        if ($read -le 0) { break }
        $OutStream.Write($buffer, 0, $read)
        $remaining -= $read
    }
}

$Prefix = "http://localhost:$Port/"
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)

try {
    $Listener.Start()
} catch {
    Write-Host "Failed to start local server on $Prefix" -ForegroundColor Red
    Write-Host "Port $Port may already be in use. Close the other window or stop the existing server." -ForegroundColor Yellow
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " Kotoba Realm Local Server Running" -ForegroundColor Cyan
Write-Host " URL : $Prefix" -ForegroundColor Green
Write-Host " Root: $RootFull" -ForegroundColor Gray
Write-Host " Press Ctrl+C or close this window to stop." -ForegroundColor Yellow
Write-Host "==========================================" -ForegroundColor Cyan

try {
    Start-Process $Prefix
} catch {
    Write-Host "Please open your browser and visit: $Prefix" -ForegroundColor Yellow
}

try {
    $contextTask = $Listener.GetContextAsync()
    while ($Listener.IsListening) {
        if (-not $contextTask.Wait(200)) {
            continue
        }

        $context = $contextTask.Result
        $contextTask = $Listener.GetContextAsync()

        $request = $context.Request
        $response = $context.Response

        try {
            $method = $request.HttpMethod.ToUpperInvariant()
            if ($method -ne "GET" -and $method -ne "HEAD") {
                Send-StatusResponse -Response $response -StatusCode 405 -Message "405 Method Not Allowed"
                continue
            }

            $rawPath = $request.RawUrl
            $qIdx = $rawPath.IndexOf("?")
            if ($qIdx -ge 0) {
                $rawPath = $rawPath.Substring(0, $qIdx)
            }

            $decodedPath = [System.Uri]::UnescapeDataString($rawPath)

            # Block path traversal attempts ("..", backslashes, null bytes)
            if ($rawPath.Contains("..") -or $decodedPath.Contains("..") -or
                $decodedPath.Contains("\") -or $decodedPath.Contains([char]0)) {
                Send-StatusResponse -Response $response -StatusCode 403 -Message "403 Forbidden"
                continue
            }

            $relPath = $decodedPath.TrimStart("/")
            if ([string]::IsNullOrEmpty($relPath) -or $relPath.EndsWith("/")) {
                $relPath = $relPath + "index.html"
            }

            $osRelPath = $relPath.Replace("/", $Sep)
            $candidateFull = [System.IO.Path]::GetFullPath((Join-Path $RootFull $osRelPath))

            # Verify resolved path stays strictly inside RootFull
            if (-not $candidateFull.StartsWith($RootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                Send-StatusResponse -Response $response -StatusCode 403 -Message "403 Forbidden"
                continue
            }

            if (Test-Path -LiteralPath $candidateFull -PathType Container) {
                $candidateFull = [System.IO.Path]::GetFullPath((Join-Path $candidateFull "index.html"))
                if (-not $candidateFull.StartsWith($RootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                    Send-StatusResponse -Response $response -StatusCode 403 -Message "403 Forbidden"
                    continue
                }
            }

            if (-not (Test-Path -LiteralPath $candidateFull -PathType Leaf)) {
                Send-StatusResponse -Response $response -StatusCode 404 -Message "404 Not Found"
                continue
            }

            $fileInfo = Get-Item -LiteralPath $candidateFull
            $ext = $fileInfo.Extension.ToLowerInvariant()
            $contentType = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { "application/octet-stream" }

            $response.ContentType = $contentType
            $response.Headers["Cache-Control"] = "no-cache"
            $response.Headers["Accept-Ranges"] = "bytes"

            $totalLen = $fileInfo.Length

            if ($method -eq "HEAD") {
                $response.StatusCode = 200
                $response.ContentLength64 = $totalLen
                continue
            }

            $rangeHeader = $request.Headers["Range"]
            if ($rangeHeader -and $rangeHeader -match "^bytes=(\d*)-(\d*)$") {
                $startStr = $Matches[1]
                $endStr = $Matches[2]
                [long]$start = 0
                [long]$end = $totalLen - 1

                if ($startStr -eq "" -and $endStr -ne "") {
                    [long]$suffix = [long]$endStr
                    $start = [Math]::Max(0L, $totalLen - $suffix)
                } else {
                    if ($startStr -ne "") { $start = [long]$startStr }
                    if ($endStr -ne "") { $end = [Math]::Min($totalLen - 1, [long]$endStr) }
                }

                if ($totalLen -eq 0 -or $start -gt $end -or $start -ge $totalLen) {
                    $response.StatusCode = 416
                    $response.Headers["Content-Range"] = "bytes */$totalLen"
                    continue
                }

                $chunkLen = $end - $start + 1
                $response.StatusCode = 206
                $response.Headers["Content-Range"] = "bytes $start-$end/$totalLen"
                $response.ContentLength64 = $chunkLen

                $fs = [System.IO.File]::OpenRead($candidateFull)
                try {
                    Stream-FileRange -FileStream $fs -OutStream $response.OutputStream -StartOffset $start -ByteCount $chunkLen
                } finally {
                    $fs.Dispose()
                }
            } else {
                $response.StatusCode = 200
                $response.ContentLength64 = $totalLen
                if ($totalLen -gt 0) {
                    $fs = [System.IO.File]::OpenRead($candidateFull)
                    try {
                        Stream-FileRange -FileStream $fs -OutStream $response.OutputStream -StartOffset 0 -ByteCount $totalLen
                    } finally {
                        $fs.Dispose()
                    }
                }
            }
        } catch {
            # Ignore abrupt client disconnect errors (e.g. cancelled fetch or closed tab)
        } finally {
            try {
                $response.OutputStream.Close()
            } catch {
            }
            try {
                $response.Close()
            } catch {
            }
        }
    }
} finally {
    if ($Listener.IsListening) {
        $Listener.Stop()
    }
    $Listener.Close()
}
