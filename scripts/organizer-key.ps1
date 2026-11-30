# Local Windows setup only. No key is printed, passed as a command argument,
# or saved in the repository. DPAPI encryption is tied to this Windows login.
param([switch]$ClearClipboard)
$ErrorActionPreference = 'Stop'
if ($ClearClipboard) { Set-Clipboard -Value ''; Write-Output 'Clipboard cleared.'; exit }
$keyDirectory = Join-Path $env:LOCALAPPDATA 'GuildBase'
$keyFile = Join-Path $keyDirectory 'organizer-key.xml'
if (Test-Path -LiteralPath $keyFile) {
    $secureKey = Import-Clixml -LiteralPath $keyFile
    if ($secureKey -isnot [Security.SecureString]) { throw 'Invalid encrypted key file.' }
} else {
    New-Item -ItemType Directory -Path $keyDirectory -Force | Out-Null
    $randomBytes = New-Object byte[] 32
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($randomBytes) } finally { $generator.Dispose() }
    $plainKey = [BitConverter]::ToString($randomBytes).Replace('-', '').ToLowerInvariant()
    $secureKey = ConvertTo-SecureString -String $plainKey -AsPlainText -Force
    $secureKey | Export-Clixml -LiteralPath $keyFile
    $plainKey = $null
    [Array]::Clear($randomBytes, 0, $randomBytes.Length)
}
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try { Set-Clipboard -Value ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer) }
Write-Output 'GuildBase organizer key copied to the clipboard. Paste it only into Wrangler or the organizer page.'
Write-Output "Encrypted copy: $keyFile"
Write-Output 'The encrypted copy requires this Windows account on this computer. It is not a portable backup.'
