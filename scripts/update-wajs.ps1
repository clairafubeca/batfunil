# Atualiza a biblioteca WA-JS (nightly) usada pela extensão (Windows / PowerShell).
# Depois, recarregue a extensão em chrome://extensions e dê F5 no WhatsApp Web.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$url  = "https://github.com/wppconnect-team/wa-js/releases/download/nightly/wppconnect-wa.js"
Invoke-WebRequest -Uri $url -OutFile (Join-Path $root "lib\wppconnect-wa.js.new")
Move-Item -Force (Join-Path $root "lib\wppconnect-wa.js.new") (Join-Path $root "lib\wppconnect-wa.js")
Write-Host "Pronto. Recarregue a extensão em chrome://extensions e dê F5 no WhatsApp Web."
