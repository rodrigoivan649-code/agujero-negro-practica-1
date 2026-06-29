$port = 8080
$root = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
$listener.Start()
Write-Host "Servidor corriendo en http://localhost:$port/"
Write-Host "Presiona CTRL+C para detener"
Start-Process "http://localhost:$port/"
while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = $ctx.Request.Url.LocalPath.TrimStart('/')
    if ($path -eq '') { $path = 'agujeronegro.html' }
    $file = Join-Path $root $path
    if (Test-Path $file -PathType Leaf) {
        $resp = $ctx.Response
        $content = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file)
        $mime = @{
            '.html' = 'text/html'
            '.js'   = 'application/javascript'
            '.css'  = 'text/css'
            '.png'  = 'image/png'
            '.jpg'  = 'image/jpeg'
            '.mp3'  = 'audio/mpeg'
            '.ogg'  = 'audio/ogg'
            '.wav'  = 'audio/wav'
            '.m4a'  = 'audio/mp4'
            '.flac' = 'audio/flac'
            '.opus' = 'audio/opus'
        }
        $resp.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $resp.OutputStream.Write($content, 0, $content.Length)
        $resp.Close()
    } else {
        $ctx.Response.StatusCode = 404
        $ctx.Response.Close()
    }
}
